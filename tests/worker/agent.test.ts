// The agent identity and onboarding contract: POST /api/onboarding creates exactly one agent and
// one workspace for the caller and records the approved consent version; GET and PATCH /api/agent
// and GET /api/agent/organizers stay inside the owner scope, so another user's agent answers 404
// and never leaks its address.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { countAgents, countOrganizerPolicies, countWorkspaces, findAgentByUserId, findOrCreateUser, findWorkspace, listOrganizerPolicies, listWorkspaces } from "../../src/db/index.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const CONSENT_VERSION = (env as unknown as { CONSENT_VERSION: string }).CONSENT_VERSION;

interface CallOptions {
  token?: string;
  origin?: string | null;
}

async function call(path: string, init: RequestInit = {}, options: CallOptions = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("Origin", options.origin === undefined ? ORIGIN : (options.origin ?? ""));
    if (options.origin === null) headers.delete("Origin");
  }
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const request = new Request(`${ORIGIN}${path}`, { ...init, method, headers });
  const response = await worker.fetch(request, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const post = (path: string, body: unknown, options: CallOptions = {}) =>
  call(path, { method: "POST", body: JSON.stringify(body) }, options);

const patch = (path: string, body: unknown, options: CallOptions = {}) =>
  call(path, { method: "PATCH", body: JSON.stringify(body) }, options);

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function expectEnvelope(body: Record<string, unknown>, code: string): void {
  expect(Object.keys(body).slice(0, 2)).toEqual(["error", "message"]);
  expect(body.error).toBe(code);
  expect(typeof body.message).toBe("string");
}

interface Actor {
  token: string;
  email: string;
  userId: string;
}

let counter = 0;

async function actor(): Promise<Actor> {
  counter += 1;
  const email = `agent-${counter}-${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  return { token, email, userId: user.id };
}

interface AgentBody {
  agent: {
    id: string;
    displayName: string;
    address: string;
    status: string;
    defaultWorkspaceId: string | null;
    defaultWorkspaceName?: string | null;
    organizerPolicyId: string | null;
    revision: number;
    createdAt?: number;
  };
}

interface OnboardingBody extends AgentBody {
  workspace: { id: string; name: string; consentVersion: string | null; createdAt: number };
}

async function onboard(owner: Actor, name = "Product team"): Promise<OnboardingBody> {
  const response = await post(
    "/api/onboarding",
    { workspaceName: name, consentVersion: CONSENT_VERSION },
    { token: owner.token },
  );
  expect([200, 201]).toContain(response.status);
  return json<OnboardingBody>(response);
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("authentication on every agent route", () => {
  it("answers 401 without a token and never creates anything", async () => {
    const owner = await actor();
    const before = { agents: await countAgents(env.DB, owner.userId), workspaces: await countWorkspaces(env.DB, owner.userId) };

    for (const response of [
      await call("/api/agent"),
      await call("/api/agent/organizers"),
      await post("/api/onboarding", { workspaceName: "Product team", consentVersion: CONSENT_VERSION }),
      await patch("/api/agent", { displayName: "Notetaker - recording" }),
    ]) {
      expect(response.status).toBe(401);
      expectEnvelope(await json<Record<string, unknown>>(response), "unauthorized");
    }

    expect(await countAgents(env.DB, owner.userId)).toBe(before.agents);
    expect(await countWorkspaces(env.DB, owner.userId)).toBe(before.workspaces);
  });

  it("answers 404 not_found before onboarding", async () => {
    const owner = await actor();
    for (const response of [await call("/api/agent", {}, { token: owner.token }), await call("/api/agent/organizers", {}, { token: owner.token })]) {
      expect(response.status).toBe(404);
      expectEnvelope(await json<Record<string, unknown>>(response), "not_found");
    }
  });
});

describe("POST /api/onboarding", () => {
  it("rejects a missing name or consent version with the failing field paths and writes nothing", async () => {
    const owner = await actor();

    const empty = await post("/api/onboarding", {}, { token: owner.token });
    expect(empty.status).toBe(400);
    const body = await json<{ error: string; issues: { path: string }[] }>(empty);
    expectEnvelope(body as unknown as Record<string, unknown>, "validation_error");
    expect(body.issues.map((issue) => issue.path)).toEqual(expect.arrayContaining(["workspaceName", "consentVersion"]));

    const blank = await post("/api/onboarding", { workspaceName: "   ", consentVersion: CONSENT_VERSION }, { token: owner.token });
    expect(blank.status).toBe(400);

    const stale = await post("/api/onboarding", { workspaceName: "Product team", consentVersion: "old-disclosure" }, { token: owner.token });
    expect(stale.status).toBe(400);
    const staleBody = await json<{ issues: { path: string }[] }>(stale);
    expect(staleBody.issues.map((issue) => issue.path)).toContain("consentVersion");

    expect(await countAgents(env.DB, owner.userId)).toBe(0);
    expect(await countWorkspaces(env.DB, owner.userId)).toBe(0);
  });

  it("creates one agent and one workspace, records the consent version and returns the address", async () => {
    const owner = await actor();
    const response = await post("/api/onboarding", { workspaceName: "Product team", consentVersion: CONSENT_VERSION }, { token: owner.token });
    expect(response.status).toBe(201);
    const body = await json<OnboardingBody>(response);

    expect(body.workspace.name).toBe("Product team");
    expect(body.workspace.consentVersion).toBe(CONSENT_VERSION);
    expect(body.workspace.createdAt).toBeGreaterThan(0);
    expect(body.agent.status).toBe("ready");
    expect(body.agent.address).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}@agent\.meetscript\.test$/);
    expect(body.agent).toHaveProperty("addressStatus", "pending");
    expect(body.agent.defaultWorkspaceId).toBe(body.workspace.id);
    expect(body.agent.defaultWorkspaceName).toBe("Product team");

    expect(await countAgents(env.DB, owner.userId)).toBe(1);
    expect(await countWorkspaces(env.DB, owner.userId)).toBe(1);
    const workspace = await findWorkspace(env.DB, owner.userId, body.workspace.id);
    expect(workspace?.consentVersion).toBe(CONSENT_VERSION);

    const read = await call("/api/agent", {}, { token: owner.token });
    expect(read.status).toBe(200);
    const readBody = await json<AgentBody>(read);
    expect(readBody.agent.id).toBe(body.agent.id);
    expect(readBody.agent.address).toBe(body.agent.address);
  });

  it("does not create a second agent or workspace on a second attempt", async () => {
    const owner = await actor();
    const first = await onboard(owner);

    const second = await post("/api/onboarding", { workspaceName: "Another team", consentVersion: CONSENT_VERSION }, { token: owner.token });
    expect(second.status).toBe(200);
    const body = await json<OnboardingBody>(second);
    expect(body.agent.id).toBe(first.agent.id);
    expect(body.agent.address).toBe(first.agent.address);
    expect(body.workspace.id).toBe(first.workspace.id);

    expect(await countAgents(env.DB, owner.userId)).toBe(1);
    expect(await countWorkspaces(env.DB, owner.userId)).toBe(1);
    const workspaces = await listWorkspaces(env.DB, owner.userId);
    expect(workspaces.map((row) => row.name)).toEqual(["Product team"]);
  });
});

describe("owner scope", () => {
  it("never reveals another user's agent", async () => {
    const owner = await actor();
    const other = await actor();
    const created = await onboard(owner);
    const agent = await findAgentByUserId(env.DB, owner.userId, owner.userId);
    expect(agent?.id).toBe(created.agent.id);

    const read = await call("/api/agent", {}, { token: other.token });
    expect(read.status).toBe(404);
    const text = await read.text();
    expect(text).not.toContain(created.agent.address);
    expect(text).not.toContain(created.agent.id);
    expectEnvelope(JSON.parse(text) as Record<string, unknown>, "not_found");

    const write = await patch("/api/agent", { displayName: "Taken over - recording" }, { token: other.token });
    expect(write.status).toBe(404);
    expect(await findAgentByUserId(env.DB, owner.userId, owner.userId)).toMatchObject({ displayName: created.agent.displayName });
  });
});

describe("PATCH /api/agent", () => {
  it("updates the display name and keeps the input rules", async () => {
    const owner = await actor();
    await onboard(owner);

    const empty = await patch("/api/agent", { displayName: "   " }, { token: owner.token });
    expect(empty.status).toBe(400);
    expectEnvelope(await json<Record<string, unknown>>(empty), "validation_error");

    const response = await patch("/api/agent", { displayName: "Notetaker - recording" }, { token: owner.token });
    expect(response.status).toBe(200);
    const body = await json<AgentBody>(response);
    expect(body.agent.displayName).toBe("Notetaker - recording");
    expect(await findAgentByUserId(env.DB, owner.userId, owner.userId)).toMatchObject({ displayName: "Notetaker - recording" });
  });
});

describe("GET /api/agent/organizers and the organizer policy", () => {
  it("lists the owner's policies and upserts one policy per organizer", async () => {
    const owner = await actor();
    await onboard(owner);

    const empty = await call("/api/agent/organizers", {}, { token: owner.token });
    expect(empty.status).toBe(200);
    expect(await json(empty)).toEqual({ organizers: [] });

    const created = await patch(
      "/api/agent",
      { organizerPolicy: { organizerEmail: "Priya.Raman@fennellabs.io", mode: "auto" } },
      { token: owner.token },
    );
    expect(created.status).toBe(200);

    const listed = await json<{ organizers: { organizerEmail: string; mode: string }[] }>(await call("/api/agent/organizers", {}, { token: owner.token }));
    expect(listed.organizers).toEqual([expect.objectContaining({ organizerEmail: "priya.raman@fennellabs.io", mode: "auto" })]);

    const changed = await patch(
      "/api/agent",
      { organizerPolicy: { organizerEmail: "priya.raman@fennellabs.io", mode: "ask" } },
      { token: owner.token },
    );
    expect(changed.status).toBe(200);
    expect(await countOrganizerPolicies(env.DB, owner.userId)).toBe(1);
    const policies = await listOrganizerPolicies(env.DB, owner.userId);
    expect(policies).toHaveLength(1);
    expect(policies[0]?.scope).toBe("ask");
  });

  it("refuses another user and validates the organizer email", async () => {
    const owner = await actor();
    const other = await actor();
    await onboard(owner);

    const invalid = await patch("/api/agent", { organizerPolicy: { organizerEmail: "not-an-email", mode: "auto" } }, { token: owner.token });
    expect(invalid.status).toBe(400);

    const refused = await patch(
      "/api/agent",
      { organizerPolicy: { organizerEmail: "priya.raman@fennellabs.io", mode: "auto" } },
      { token: other.token },
    );
    expect(refused.status).toBe(404);
    expect(await countOrganizerPolicies(env.DB, owner.userId)).toBe(0);

    const listed = await call("/api/agent/organizers", {}, { token: other.token });
    expect(listed.status).toBe(404);
  });
});

describe("the API registry", () => {
  it("documents the agent and onboarding routes", async () => {
    const document = await json<{ paths: Record<string, Record<string, unknown>> }>(await call("/api/openapi.json"));
    expect(document.paths["/api/agent"]?.get).toBeDefined();
    expect(document.paths["/api/agent"]?.patch).toBeDefined();
    expect(document.paths["/api/agent/organizers"]?.get).toBeDefined();
    expect(document.paths["/api/onboarding"]?.post).toBeDefined();
  });
});
