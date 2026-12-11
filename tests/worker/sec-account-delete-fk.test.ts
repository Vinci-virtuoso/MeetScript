// Security regression: account deletion must remove every table that carries owner_id at users(id).
// The audit found five such tables missing from OWNED_TABLES, so the single DELETE batch raised
// SQLITE_CONSTRAINT_FOREIGNKEY and rolled back, keeping all user data and the live sessions. This
// test derives the required table list from the migrated D1 itself, then drives the real routes that
// create the rows (agent prefs, delivery settings and suppression, workspace deletion) through
// POST /auth/account/delete and proves a 204 with no row left behind.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { createSession, signAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  OWNED_TABLES,
  createAgent,
  createInvitationApproval,
  createWorkspace,
  deleteUserCascade,
  findOrCreateUser,
  type Workspace,
} from "../../src/db/index.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const CONSENT_VERSION = (env as unknown as { CONSENT_VERSION: string }).CONSENT_VERSION;

let counter = 0;
let ip = "203.0.113.1";

beforeEach(() => {
  counter += 1;
  ip = `198.51.${Math.floor(counter / 250)}.${counter % 250}`;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function call(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("Origin", ORIGIN);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", ip);
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, { ...init, method, headers }), env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const post = (path: string, body: unknown, token?: string) =>
  call(path, { method: "POST", body: JSON.stringify(body) }, token);

const patch = (path: string, body: unknown, token?: string) =>
  call(path, { method: "PATCH", body: JSON.stringify(body) }, token);

interface Actor {
  token: string;
  email: string;
  userId: string;
  workspace: Workspace;
}

/** One onboarded account: a live session, an agent and an owned workspace. */
async function onboarded(label: string): Promise<Actor> {
  counter += 1;
  const email = `${label}.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const session = await createSession(env.DB, { userId: user.id, userAgent: "Mozilla/5.0 (test)" });
  const token = await signAccessToken(env.JWT_SECRET!, user.id, session.sessionId);
  const workspace = await createWorkspace(env.DB, {
    ownerId: user.id,
    name: `Workspace ${counter}`,
    consentVersion: CONSENT_VERSION,
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: CONSENT_VERSION,
  });
  await createAgent(env.DB, {
    ownerId: user.id,
    userId: user.id,
    displayName: "MeetScript - recording",
    address: `agent.delete.${counter}.${Date.now()}@agent.meetscript.app`,
    status: "ready",
    defaultWorkspaceId: workspace.id,
    revision: 1,
  });
  return { token, email, userId: user.id, workspace };
}

/** loginbase stores the delete code under delete_code:<email> as JSON with its issue time. */
async function seedDeleteCode(actor: Actor, code = "246810"): Promise<void> {
  await env.AUTH_KV.put(
    `delete_code:${actor.email}`,
    JSON.stringify({ code, attempts: 0, issuedAt: Date.now() }),
    { expirationTtl: 600 },
  );
}

async function deleteAccount(actor: Actor, code = "246810"): Promise<Response> {
  await seedDeleteCode(actor, code);
  return post("/auth/account/delete", { code }, actor.token);
}

async function countRows(table: string, ownerId: string): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table} WHERE owner_id = ?`)
    .bind(ownerId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

async function sessionRows(actor: Actor): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?")
    .bind(actor.userId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

async function userRows(actor: Actor): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS total FROM users WHERE id = ?")
    .bind(actor.userId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

describe("account deletion covers every owner_id table", () => {
  it("lists every table with a foreign key owner_id -> users(id) in OWNED_TABLES", async () => {
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    ).all<{ name: string }>();
    const referenced: string[] = [];
    for (const { name } of tables.results) {
      // D1 refuses a bare PRAGMA statement; the table-valued form reads the same foreign key list.
      const keys = await env.DB.prepare(`SELECT * FROM pragma_foreign_key_list('${name}')`).all<{
        table: string;
        from: string;
      }>();
      if (keys.results.some((key) => key.table === "users" && key.from === "owner_id")) referenced.push(name);
    }

    expect(referenced.length).toBeGreaterThan(0);
    const missing = referenced.filter((table) => !(OWNED_TABLES as readonly string[]).includes(table));
    expect(missing).toEqual([]);
  });

  it("answers 204 and removes the user, workspace, sessions and agent_prefs after a prefs write", async () => {
    const actor = await onboarded("delete-prefs");
    const written = await patch("/api/agent/prefs", { recapFailureEmail: true }, actor.token);
    expect(written.status).toBe(200);
    expect(await countRows("agent_prefs", actor.userId)).toBe(1);

    const answer = await deleteAccount(actor);

    expect(answer.status).toBe(204);
    expect(await userRows(actor)).toBe(0);
    expect(await countRows("workspaces", actor.userId)).toBe(0);
    expect(await sessionRows(actor)).toBe(0);
    expect(await countRows("agent_prefs", actor.userId)).toBe(0);
  });

  it("answers 204 and removes the delivery settings and suppression rows after a delivery write", async () => {
    const actor = await onboarded("delete-delivery");
    const written = await patch(
      "/api/delivery",
      { senderPolicy: "approved", guestLinkAccess: false, suppressRecipient: "blocked@example.com" },
      actor.token,
    );
    expect(written.status).toBe(200);
    expect(await countRows("delivery_settings", actor.userId)).toBe(1);
    expect(await countRows("delivery_suppressions", actor.userId)).toBe(1);

    const answer = await deleteAccount(actor);

    expect(answer.status).toBe(204);
    expect(await countRows("delivery_settings", actor.userId)).toBe(0);
    expect(await countRows("delivery_suppressions", actor.userId)).toBe(0);
    expect(await userRows(actor)).toBe(0);
  });

  it("answers 204 and removes the deletion job and its steps after a workspace delete", async () => {
    const actor = await onboarded("delete-workspace");
    const requested = await post("/api/workspaces/delete", { workspaceName: actor.workspace.name }, actor.token);
    expect(requested.status).toBe(202);
    expect(await countRows("deletion_jobs", actor.userId)).toBe(1);
    expect(await countRows("deletion_job_steps", actor.userId)).toBeGreaterThan(0);

    const answer = await deleteAccount(actor);

    expect(answer.status).toBe(204);
    expect(await countRows("deletion_jobs", actor.userId)).toBe(0);
    expect(await countRows("deletion_job_steps", actor.userId)).toBe(0);
    expect(await userRows(actor)).toBe(0);
  });

  it("resolves and removes an invitation_approvals row", async () => {
    const actor = await onboarded("delete-approval");
    const agent = await env.DB.prepare("SELECT id FROM agents WHERE owner_id = ?")
      .bind(actor.userId)
      .first<{ id: string }>();
    await createInvitationApproval(env.DB, {
      ownerId: actor.userId,
      invitationId: `invitation-${counter}`,
      agentId: agent!.id,
      workspaceId: actor.workspace.id,
      organizerEmail: "organizer@example.com",
      eventRevision: 1,
      consentVersion: CONSENT_VERSION,
      recipientListRevision: 0,
      decision: "approved",
      decidedAt: Date.now(),
    });
    expect(await countRows("invitation_approvals", actor.userId)).toBe(1);

    await expect(deleteUserCascade(env.DB, actor.userId)).resolves.toBeUndefined();

    expect(await countRows("invitation_approvals", actor.userId)).toBe(0);
    expect(await userRows(actor)).toBe(0);
  });
});
