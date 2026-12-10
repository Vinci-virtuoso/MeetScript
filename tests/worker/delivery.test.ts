// S-25 delivery for MeetScript: the recap workflow creates one delivery row per approved recipient
// from one recap version and sends every message through the email seam with a stable idempotency
// key, a retry inside 24 hours reuses that key so the provider delivers once, a definitive failure
// shows its cause, and GET/PATCH /api/delivery answer only the caller's own policy and history.
// The seam is the dev transport (no mail key) for the happy path and a recording provider for the
// retry; the queue is a recording fake, so no test sends real mail or reaches a remote binding.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createAgent,
  createMeeting,
  createMinutes,
  createRecipientList,
  createRecipientListEntry,
  createTranscript,
  createWorkspace,
  findOrCreateUser,
  hashAddress,
  listDeliverySuppressions,
  listRecapDeliveriesForMeeting,
  type Meeting,
} from "../../src/db/index.js";
import type { EmailMessage, EmailProvider } from "../../src/email/provider.js";
import { clearDevOutbox, devOutbox } from "../../src/email/dev.js";
import worker from "../../src/server/app.js";
import {
  retryDelivery,
  runRecapDelivery,
  type DeliveryQueueMessage,
} from "../../src/server/workflows/recap.js";

const ORIGIN = "http://127.0.0.1:8787";
const CONSENT_VERSION = "draft-1";

async function callAndWait(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("Origin", ORIGIN);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  const request = new Request(`${ORIGIN}${path}`, { ...init, method, headers });
  const response = await worker.fetch(request, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

interface Actor {
  token: string;
  email: string;
  userId: string;
  workspaceId: string;
  meeting: Meeting;
}

let counter = 0;

async function actor(title = "Product design review"): Promise<Actor> {
  counter += 1;
  const email = `delivery.${counter}.${Date.now()}@example.com`;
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
    address: `agent.delivery.${counter}.${Date.now()}@agent.meetscript.app`,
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

/** One processed meeting: a transcript, the cited minutes and an approved recipient list. */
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
      summary: "The team agreed to test evidence links with five participants.",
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

class RecordingQueue {
  messages: DeliveryQueueMessage[] = [];
  async send(message: DeliveryQueueMessage): Promise<void> {
    this.messages.push(message);
  }
}

class RecordingProvider implements EmailProvider {
  messages: EmailMessage[] = [];
  delivered = new Map<string, number>();
  failWith: string | null = null;

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
    const key = message.idempotencyKey ?? "";
    if (this.failWith) throw new Error(this.failWith);
    this.delivered.set(key, (this.delivered.get(key) ?? 0) + 1);
  }
}

interface PolicyResponse {
  policy: {
    senderPolicy: string;
    senderStatus: string;
    senderFrom: string;
    replyTo: string;
    guestLinkAccess: boolean;
    suppressionCount: number;
    suppressions: Array<{ email: string; reason: string | null }>;
    recipientLists: Array<{
      id: string;
      organizerEmail: string | null;
      organizerName: string;
      recipientCount: number;
      version: number;
      recipients: string[];
    }>;
    revision: number;
  };
  history: Array<{
    id: string;
    meetingId: string;
    meetingTitle: string;
    recipientEmail: string;
    status: string;
    attempts: number;
    lastError: string | null;
    sentAt: number;
    updatedAt: number;
    retryable: boolean;
  }>;
}

describe("the recap delivery workflow", () => {
  beforeEach(() => {
    clearDevOutbox();
  });

  it("creates one row per approved recipient from one recap version and sends each with an idempotency key", async () => {
    const owner = await actor();
    const recipients = ["priya.raman@fennellabs.io", "dmitri.volkov@fennellabs.io", "tomas@halvorsen-logistics.no"];
    await processed(owner, recipients);

    const queue = new RecordingQueue();
    const result = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      queue,
    });

    expect(result.version).toBe(1);
    expect(result.sent).toBe(3);
    expect(result.failed).toBe(0);

    const rows = await listRecapDeliveriesForMeeting(env.DB, owner.userId, owner.meeting.id);
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((row) => row.recipientEmail))).toEqual(new Set(recipients));
    expect(rows.every((row) => row.recapVersion === 1)).toBe(true);
    expect(rows.every((row) => row.status === "accepted")).toBe(true);
    expect(new Set(rows.map((row) => row.sendIntentId)).size).toBe(3);

    // The queue receives one message per row, and every sent mail carries the row's stable key.
    expect(queue.messages).toHaveLength(3);
    expect(queue.messages.map((message) => message.sendIntentId).sort()).toEqual(rows.map((row) => row.sendIntentId).sort());

    const outbox = devOutbox();
    expect(outbox).toHaveLength(3);
    for (const row of rows) {
      const message = outbox.find((mail) => mail.to === row.recipientEmail);
      expect(message).toBeDefined();
      expect(message!.idempotencyKey).toBe(row.sendIntentId);
    }

    // A second run reuses that version and those rows: one recap version, no duplicate sends.
    const again = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      queue: new RecordingQueue(),
    });
    expect(again.version).toBe(1);
    expect(await listRecapDeliveriesForMeeting(env.DB, owner.userId, owner.meeting.id)).toHaveLength(3);
  });

  it("retries a definitive failure within 24 hours with the same idempotency key, so the provider delivers once", async () => {
    const owner = await actor();
    const recipients = ["priya.raman@fennellabs.io", "tomas@halvorsen-logistics.no"];
    await processed(owner, recipients);

    const provider = new RecordingProvider();
    provider.failWith = "Mailysend send failed (552): Mailbox full";
    const first = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      meetingId: owner.meeting.id,
      queue: new RecordingQueue(),
      provider,
    });
    expect(first.failed).toBe(2);

    const failedRows = await listRecapDeliveriesForMeeting(env.DB, owner.userId, owner.meeting.id);
    expect(failedRows.every((row) => row.status === "failed")).toBe(true);
    expect(failedRows.every((row) => row.attempts === 1)).toBe(true);
    expect(failedRows.every((row) => (row.lastError ?? "").includes("552"))).toBe(true);

    // The history shows the cause before the retry.
    const before = await json<PolicyResponse>(await callAndWait("/api/delivery", {}, owner.token));
    expect(before.history).toHaveLength(2);
    expect(before.history.every((row) => row.status === "failed" && row.retryable)).toBe(true);
    expect(before.history[0]!.lastError).toContain("552");

    provider.failWith = null;
    const target = failedRows.find((row) => row.recipientEmail === "priya.raman@fennellabs.io")!;
    const retried = await retryDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      deliveryId: target.id,
      provider,
    });
    expect(retried?.status).toBe("accepted");
    expect(retried?.attempts).toBe(2);
    expect(retried?.sendIntentId).toBe(target.sendIntentId);
    expect(retried?.lastError).toBeNull();

    // Two attempts, one key, one delivered message.
    const attempts = provider.messages.filter((mail) => mail.to === target.recipientEmail);
    expect(attempts).toHaveLength(2);
    expect(new Set(attempts.map((mail) => mail.idempotencyKey)).size).toBe(1);
    expect(provider.delivered.get(target.sendIntentId)).toBe(1);

    const after = await json<PolicyResponse>(await callAndWait("/api/delivery", {}, owner.token));
    const shown = after.history.find((row) => row.id === target.id)!;
    expect(shown.status).toBe("accepted");
    expect(shown.attempts).toBe(2);
    expect(shown.lastError).toBeNull();
  });
});

describe("GET /api/delivery", () => {
  it("answers only the caller's policy and history", async () => {
    const mine = await actor("Product design review");
    const other = await actor("Someone else's review");
    await processed(mine, ["priya.raman@fennellabs.io"]);
    await processed(other, ["lars.ostrander@ostrander-maritime.se"]);

    await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: mine.userId,
      workspaceId: mine.workspaceId,
      meetingId: mine.meeting.id,
      queue: new RecordingQueue(),
    });
    await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: other.userId,
      workspaceId: other.workspaceId,
      meetingId: other.meeting.id,
      queue: new RecordingQueue(),
    });

    const response = await callAndWait("/api/delivery", {}, mine.token);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = await json<PolicyResponse>(response);
    expect(body.history).toHaveLength(1);
    expect(body.history[0]!.recipientEmail).toBe("priya.raman@fennellabs.io");
    expect(body.history[0]!.meetingTitle).toBe("Product design review");
    expect(body.policy.replyTo).toBe(mine.email);
    expect(body.policy.guestLinkAccess).toBe(true);
    expect(body.policy.senderPolicy).toBe("owner_approval");
    expect(body.policy.senderStatus).toBe("waiting_owner_approval");
    expect(body.policy.senderFrom).toContain("@");
    expect(body.policy.recipientLists).toHaveLength(1);
    expect(body.policy.recipientLists[0]!.recipientCount).toBe(1);
    expect(body.policy.recipientLists[0]!.recipients).toEqual(["priya.raman@fennellabs.io"]);
    expect(body.policy.recipientLists[0]!.version).toBe(2);

    const anonymous = await callAndWait("/api/delivery");
    expect(anonymous.status).toBe(401);
    expect((await json<{ error: string }>(anonymous)).error).toBe("unauthorized");
  });
});

describe("PATCH /api/delivery", () => {
  it("writes only the caller's settings and suppresses a permanent failure's recipient", async () => {
    const mine = await actor();
    const other = await actor("Other review");
    await processed(mine, ["tomas@halvorsen-logistics.no"]);

    const provider = new RecordingProvider();
    provider.failWith = "Mailysend send failed (550): Address does not exist";
    await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: mine.userId,
      workspaceId: mine.workspaceId,
      meetingId: mine.meeting.id,
      queue: new RecordingQueue(),
      provider,
    });

    const patched = await callAndWait(
      "/api/delivery",
      {
        method: "PATCH",
        body: JSON.stringify({ guestLinkAccess: false, suppressRecipient: "tomas@halvorsen-logistics.no" }),
      },
      mine.token,
    );
    expect(patched.status).toBe(200);
    const body = await json<PolicyResponse>(patched);
    expect(body.policy.guestLinkAccess).toBe(false);
    expect(body.policy.suppressionCount).toBe(1);
    expect(body.policy.suppressions.map((item) => item.email)).toEqual(["tomas@halvorsen-logistics.no"]);
    expect(body.history.find((row) => row.recipientEmail === "tomas@halvorsen-logistics.no")!.status).toBe("suppressed");

    const mineAgain = await json<PolicyResponse>(await callAndWait("/api/delivery", {}, mine.token));
    expect(mineAgain.policy.guestLinkAccess).toBe(false);
    expect(mineAgain.policy.revision).toBeGreaterThan(body.policy.revision - 1);

    // The other account keeps its own defaults and no history of mine.
    const otherBody = await json<PolicyResponse>(await callAndWait("/api/delivery", {}, other.token));
    expect(otherBody.policy.guestLinkAccess).toBe(true);
    expect(otherBody.policy.suppressionCount).toBe(0);
    expect(otherBody.history).toHaveLength(0);
    expect(await listDeliverySuppressions(env.DB, other.userId)).toHaveLength(0);

    const invalid = await callAndWait("/api/delivery", { method: "PATCH", body: JSON.stringify({ guestLinkAccess: "yes" }) }, mine.token);
    expect(invalid.status).toBe(400);
    expect((await json<{ error: string }>(invalid)).error).toBe("validation_error");
  });
});
