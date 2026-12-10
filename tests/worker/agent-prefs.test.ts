// FR-12: the recap failure email opt-in. PATCH /api/agent/prefs stores one switch per account,
// off for a new account, behind requireUser() and can("agent.write"); GET /api/agent carries the
// current value so the Account page needs one read. A recap failure notifies the owner through the
// email seam only when the opt-in is on, never otherwise, and the notification reuses the
// delivery's stable key so a retry inside the provider window sends one email.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAgent,
  createMeeting,
  createMinutes,
  createRecipientList,
  createRecipientListEntry,
  createTranscript,
  createWorkspace,
  findAgentByUserId,
  findAgentPrefs,
  findOrCreateUser,
  hashAddress,
  listRecapDeliveriesForMeeting,
  type Meeting,
} from "../../src/db/index.js";
import type { EmailMessage, EmailProvider } from "../../src/email/provider.js";
import worker from "../../src/server/app.js";
import { retryDelivery, runRecapDelivery } from "../../src/server/workflows/recap.js";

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
  workspaceId: string;
  meeting: Meeting;
}

interface AgentBody {
  agent: {
    id: string;
    displayName: string;
    address: string;
    status: string;
    defaultWorkspaceName?: string | null;
    revision: number;
    recapFailureEmail?: boolean;
  };
}

let counter = 0;

/** One onboarded account: a token, a verified email, a workspace, an agent and a meeting. */
async function actor(title = "Product design review"): Promise<Actor> {
  counter += 1;
  const email = `prefs.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  const workspace = await createWorkspace(env.DB, {
    ownerId: user.id,
    name: "Product team",
    consentVersion: CONSENT_VERSION,
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: CONSENT_VERSION,
  });
  const agent = await createAgent(env.DB, {
    ownerId: user.id,
    userId: user.id,
    displayName: "MeetScript - recording",
    address: `agent.prefs.${counter}.${Date.now()}@agent.meetscript.app`,
    status: "ready",
    defaultWorkspaceId: workspace.id,
    revision: 1,
  });
  const meeting = await createMeeting(env.DB, {
    ownerId: user.id,
    workspaceId: workspace.id,
    agentId: agent.id,
    title,
    meetUrl: "https://meet.google.com/rbq-tyse-mvn",
    status: "ready",
    access: "private",
    durationMinutes: 45,
  });
  return { token, email, userId: user.id, workspaceId: workspace.id, meeting };
}

/** One processed meeting with a transcript, cited minutes and one approved recipient list. */
async function processed(owner: Actor, recipients: string[]): Promise<void> {
  await createTranscript(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspaceId,
    meetingId: owner.meeting.id,
    version: 1,
    language: "en",
    model: "whisper-large-v3",
  });
  await createMinutes(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspaceId,
    meetingId: owner.meeting.id,
    version: 1,
    transcriptVersion: 1,
    body: JSON.stringify({
      summary: "The team agreed to ship the recap with receipt stubs.",
      sections: [{ kind: "Decision", claims: [{ text: "Ship the recap with receipt stubs.", sources: [{ seconds: 668 }] }] }],
    }),
  });
  const list = await createRecipientList(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspaceId,
    meetingId: owner.meeting.id,
    revision: 2,
    fingerprint: hashAddress(recipients.join(",")),
  });
  for (const recipient of recipients) {
    await createRecipientListEntry(env.DB, {
      ownerId: owner.userId,
      listId: list.id,
      addressHash: hashAddress(recipient),
      email: recipient,
    });
  }
}

/** Refuses the address under test, so one recap fails and anything else still records. */
class FailingProvider implements EmailProvider {
  messages: EmailMessage[] = [];

  constructor(private readonly failing: string) {}

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
    if (message.to === this.failing) throw new Error("550 5.1.1 The mailbox is full");
  }

  to(address: string): EmailMessage[] {
    return this.messages.filter((message) => message.to === address);
  }
}

class RecordingProvider implements EmailProvider {
  messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
  }
}

const toggle = (owner: Actor, recapFailureEmail: unknown) =>
  patch("/api/agent/prefs", { recapFailureEmail }, { token: owner.token });

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("PATCH /api/agent/prefs", () => {
  it("is off for a new account, turns on, and reads back through GET /api/agent", async () => {
    const owner = await actor();

    const first = await call("/api/agent", {}, { token: owner.token });
    expect(first.status).toBe(200);
    expect((await json<AgentBody>(first)).agent.recapFailureEmail).toBe(false);
    expect(await findAgentPrefs(env.DB, owner.userId)).toBeNull();

    const stored = await toggle(owner, true);
    expect(stored.status).toBe(200);
    expect(await json<{ prefs: { recapFailureEmail: boolean } }>(stored)).toEqual({ prefs: { recapFailureEmail: true } });
    expect(await findAgentPrefs(env.DB, owner.userId)).toMatchObject({ recapFailureEmail: true });

    const after = await json<AgentBody>(await call("/api/agent", {}, { token: owner.token }));
    expect(after.agent.recapFailureEmail).toBe(true);

    const off = await toggle(owner, false);
    expect(off.status).toBe(200);
    expect(await json<{ prefs: { recapFailureEmail: boolean } }>(off)).toEqual({ prefs: { recapFailureEmail: false } });
    expect(await findAgentPrefs(env.DB, owner.userId)).toMatchObject({ recapFailureEmail: false });

    const agent = await findAgentByUserId(env.DB, owner.userId, owner.userId);
    expect(agent?.displayName).toBe("MeetScript - recording");
  });

  it("rejects a body that is not the prefs shape and writes nothing", async () => {
    const owner = await actor();

    for (const body of [{}, { recapFailureEmail: "yes" }, { recapFailureEmail: null }]) {
      const response = await patch("/api/agent/prefs", body, { token: owner.token });
      expect(response.status).toBe(400);
      const envelope = await json<{ error: string; issues: { path: string }[] }>(response);
      expectEnvelope(envelope as unknown as Record<string, unknown>, "validation_error");
      expect(envelope.issues.map((issue) => issue.path)).toContain("recapFailureEmail");
    }

    expect(await findAgentPrefs(env.DB, owner.userId)).toBeNull();
  });

  it("requires a session, the app origin and an agent", async () => {
    const signedOut = await patch("/api/agent/prefs", { recapFailureEmail: true });
    expect(signedOut.status).toBe(401);
    expectEnvelope(await json<Record<string, unknown>>(signedOut), "unauthorized");

    const owner = await actor();
    const foreign = await patch("/api/agent/prefs", { recapFailureEmail: true }, { token: owner.token, origin: "https://another-site.example" });
    expect(foreign.status).toBe(403);
    expectEnvelope(await json<Record<string, unknown>>(foreign), "forbidden_origin");

    const noAgent = await findOrCreateUser(env.DB, `prefs.noagent.${Date.now()}@example.com`);
    const token = await signAccessToken(env.JWT_SECRET!, noAgent.user.id, `session-${noAgent.user.id}`);
    const missing = await patch("/api/agent/prefs", { recapFailureEmail: true }, { token });
    expect(missing.status).toBe(404);
    expectEnvelope(await json<Record<string, unknown>>(missing), "not_found");
    expect(await findAgentPrefs(env.DB, noAgent.user.id)).toBeNull();

    expect(await findAgentPrefs(env.DB, owner.userId)).toBeNull();
  });

  it("keeps one account's switch out of another account's read", async () => {
    const owner = await actor();
    const other = await actor("Engineering weekly sync");

    expect((await toggle(owner, true)).status).toBe(200);

    const mine = await json<AgentBody>(await call("/api/agent", {}, { token: owner.token }));
    const theirs = await json<AgentBody>(await call("/api/agent", {}, { token: other.token }));
    expect(mine.agent.recapFailureEmail).toBe(true);
    expect(theirs.agent.recapFailureEmail).toBe(false);
    expect(await findAgentPrefs(env.DB, other.userId)).toBeNull();
  });
});

describe("the recap failure notification", () => {
  const RECIPIENT = "priya.raman@fennellabs.io";

  it("sends nothing to the owner while the opt-in is off", async () => {
    const owner = await actor();
    await processed(owner, [RECIPIENT]);

    const provider = new FailingProvider(RECIPIENT);
    const result = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      provider,
    });

    expect(result.failed).toBe(1);
    expect(provider.messages.map((message) => message.to)).toEqual([RECIPIENT]);
    expect(provider.to(owner.email)).toHaveLength(0);
  });

  it("sends one owner notification through the seam when the opt-in is on", async () => {
    const owner = await actor();
    await processed(owner, [RECIPIENT]);
    expect((await toggle(owner, true)).status).toBe(200);

    const provider = new FailingProvider(RECIPIENT);
    const result = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      provider,
    });
    expect(result.failed).toBe(1);

    const rows = await listRecapDeliveriesForMeeting(env.DB, owner.userId, owner.meeting.id);
    expect(rows).toHaveLength(1);
    const notifications = provider.to(owner.email);
    expect(notifications).toHaveLength(1);
    const [notice] = notifications;
    expect(notice!.subject).toMatch(/could not be sent/i);
    expect(notice!.text).toContain(RECIPIENT);
    expect(notice!.text).toContain("550 5.1.1 The mailbox is full");
    expect(notice!.text).toContain("/app/settings/delivery");
    expect(notice!.idempotencyKey).toBe(`recap-failure:${rows[0]!.id}`);
    expect(notice!.html).not.toContain("<script");
  });

  it("sends no notification when every recap send succeeds", async () => {
    const owner = await actor();
    await processed(owner, [RECIPIENT]);
    expect((await toggle(owner, true)).status).toBe(200);

    const provider = new RecordingProvider();
    const result = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      provider,
    });

    expect(result.sent).toBe(1);
    expect(provider.messages.map((message) => message.to)).toEqual([RECIPIENT]);
  });

  it("reuses one idempotency key when the failed delivery is retried", async () => {
    const owner = await actor();
    await processed(owner, [RECIPIENT]);
    expect((await toggle(owner, true)).status).toBe(200);

    const first = new FailingProvider(RECIPIENT);
    await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      provider: first,
    });
    const [row] = await listRecapDeliveriesForMeeting(env.DB, owner.userId, owner.meeting.id);
    const notice = first.to(owner.email)[0];
    expect(notice).toBeDefined();

    const retry = new FailingProvider(RECIPIENT);
    const again = await retryDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      deliveryId: row!.id,
      provider: retry,
    });
    expect(again?.status).toBe("failed");
    const second = retry.to(owner.email);
    expect(second).toHaveLength(1);
    expect(second[0]!.idempotencyKey).toBe(notice!.idempotencyKey);
  });

  it("sends no notification for a delivery another account owns", async () => {
    const owner = await actor();
    const other = await actor("Vendor security review");
    await processed(owner, [RECIPIENT]);
    expect((await toggle(owner, true)).status).toBe(200);

    const first = new FailingProvider(RECIPIENT);
    await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      provider: first,
    });
    const [row] = await listRecapDeliveriesForMeeting(env.DB, owner.userId, owner.meeting.id);

    const intruder = new FailingProvider(RECIPIENT);
    const refused = await retryDelivery({
      db: env.DB,
      env: env as never,
      ownerId: other.userId,
      deliveryId: row!.id,
      provider: intruder,
    });
    expect(refused).toBeNull();
    expect(intruder.messages).toHaveLength(0);
    expect(await findAgentPrefs(env.DB, other.userId)).toBeNull();
  });
});
