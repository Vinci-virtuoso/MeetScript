// FR-MOTION-4 honest return loops. Home opens on the object the user worked on last, or on the live
// capture when one runs. The recap failure reminder is an opt-in: with the switch off no email is
// sent, with it on exactly one notification goes through the email seam for a real failure of the
// user's own data, and a retry inside the provider window reuses the one idempotency key. A recap's
// source link is a per-recipient grant that opens one meeting read-only after email verification;
// no public link and no audio URL leaves the product.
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
  findOrCreateUser,
  hashAddress,
  listRecapDeliveriesForMeeting,
  updateMeeting,
  upsertAgentPrefs,
  upsertDeliverySettings,
  type Meeting,
} from "../../src/db/index.js";
import { clearDevOutbox, devOutbox } from "../../src/email/dev.js";
import type { EmailMessage, EmailProvider } from "../../src/email/provider.js";
import { resolveGuestLink } from "../../src/server/routes/guest.js";
import worker from "../../src/server/app.js";
import { retryDelivery, runRecapDelivery, type DeliveryQueueMessage } from "../../src/server/workflows/recap.js";

const ORIGIN = "http://127.0.0.1:8787";
const DAY = 86_400_000;

async function call(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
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

function expectEnvelope(body: Record<string, unknown>, code: string): void {
  expect(Object.keys(body).slice(0, 2)).toEqual(["error", "message"]);
  expect(body.error).toBe(code);
  expect(typeof body.message).toBe("string");
}

interface HomeBody {
  firstRun?: boolean;
  continueCard: {
    meetingId: string;
    title: string;
    status: string;
    occurredAt: number;
    durationSeconds: number | null;
    access: string | null;
    lines: { kind: string; text: string; seconds: number }[];
  } | null;
  recentMeetings: { id: string; title: string }[];
}

interface Owner {
  token: string;
  email: string;
  userId: string;
  workspaceId: string;
  agentId: string;
}

let counter = 0;

async function owner(): Promise<Owner> {
  counter += 1;
  const email = `return-loops.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  const workspace = await createWorkspace(env.DB, {
    ownerId: user.id,
    name: "Product team",
    consentVersion: "draft-1",
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: "draft-1",
  });
  const agent = await createAgent(env.DB, {
    ownerId: user.id,
    userId: user.id,
    displayName: "MeetScript - recording",
    address: `agent-return-loops-${counter}-${Date.now()}@agent.meetscript.app`,
    status: "ready",
    defaultWorkspaceId: workspace.id,
    revision: 1,
  });
  return { token, email, userId: user.id, workspaceId: workspace.id, agentId: agent.id };
}

let linkCounter = 0;

function meetCode(): string {
  linkCounter += 1;
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  return `rlo-${alphabet[linkCounter % 26]}${alphabet[Math.floor(linkCounter / 26) % 26]}${alphabet[(linkCounter + 7) % 26]}x`;
}

async function meeting(boss: Owner, title: string, status = "ready"): Promise<Meeting> {
  return createMeeting(env.DB, {
    ownerId: boss.userId,
    workspaceId: boss.workspaceId,
    agentId: boss.agentId,
    title,
    meetUrl: `https://meet.google.com/${meetCode()}`,
    status,
    access: "private",
    durationMinutes: 32,
  });
}

/** Give a meeting cited minutes so the continue card has lines to show. */
async function withMinutes(boss: Owner, row: Meeting): Promise<void> {
  const transcript = await createTranscript(env.DB, {
    ownerId: boss.userId,
    workspaceId: boss.workspaceId,
    meetingId: row.id,
    version: 1,
    language: "en",
    model: "whisper-large-v3",
  });
  await createMinutes(env.DB, {
    ownerId: boss.userId,
    workspaceId: boss.workspaceId,
    meetingId: row.id,
    version: 1,
    transcriptVersion: transcript.version,
    body: JSON.stringify({
      summary: "The recording controls stay at the top of the meeting.",
      lines: [{ kind: "Decision", text: "Keep recording controls at the top of the meeting.", seconds: 204 }],
    }),
  });
}

/** One processed meeting with an approved recipient list, the recap workflow's real input. */
async function processed(boss: Owner, title: string, recipients: string[]): Promise<Meeting> {
  const row = await meeting(boss, title);
  await withMinutes(boss, row);
  const list = await createRecipientList(env.DB, {
    ownerId: boss.userId,
    workspaceId: boss.workspaceId,
    meetingId: row.id,
    revision: 2,
    fingerprint: hashAddress(recipients.join(",")),
  });
  for (const recipient of recipients) {
    await createRecipientListEntry(env.DB, {
      ownerId: boss.userId,
      listId: list.id,
      addressHash: hashAddress(recipient),
      email: recipient,
    });
  }
  return row;
}

class RecordingQueue {
  messages: DeliveryQueueMessage[] = [];
  async send(message: DeliveryQueueMessage): Promise<void> {
    this.messages.push(message);
  }
}

/** The seam port, recording every attempt and counting what the provider would deliver once. */
class RecordingProvider implements EmailProvider {
  messages: EmailMessage[] = [];
  delivered = new Map<string, number>();
  failFor = new Set<string>();

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
    if (this.failFor.has(message.to)) throw new Error("Mailysend send failed (550): Address does not exist");
    const key = message.idempotencyKey ?? "";
    // The live providers honour Idempotency-Key for 24 hours: a repeat attempt is accepted once.
    if (this.delivered.has(key)) return;
    this.delivered.set(key, 1);
  }
}

interface PrefsBody {
  prefs: { recapFailureEmail: boolean };
}

interface GuestBody {
  meeting: { id: string; title: string };
  minutes: { version: number } | null;
  viewerEmail: string;
  sharedBy: string | null;
  canReadTranscript: boolean;
}

beforeEach(() => {
  clearDevOutbox();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("loop 1: home opens on the saved object", () => {
  it("answers the meeting the user worked on last, not the one created last", async () => {
    const boss = await owner();
    const first = await meeting(boss, "Product design review");
    await withMinutes(boss, first);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await meeting(boss, "Engineering weekly sync");
    await withMinutes(boss, second);

    // The user went back to the first meeting after the second one was created.
    await updateMeeting(env.DB, boss.userId, first.id, { title: "Product design review" });
    await env.DB.prepare("UPDATE meetings SET updated_at = ? WHERE id = ? AND owner_id = ?")
      .bind(Date.now() + 10_000, first.id, boss.userId)
      .run();

    const body = await json<HomeBody>(await call("/api/home", {}, boss.token));
    expect(body.continueCard).not.toBeNull();
    expect(body.continueCard?.meetingId).toBe(first.id);
    expect(body.continueCard?.title).toBe("Product design review");
    expect(body.continueCard?.lines[0]?.text).toBe("Keep recording controls at the top of the meeting.");
  });

  it("puts a live capture ahead of the last saved meeting, so the open room is one tap away", async () => {
    const boss = await owner();
    const live = await meeting(boss, "Design crit: onboarding flow v3", "recording");
    const saved = await meeting(boss, "Product design review");
    await withMinutes(boss, saved);
    await env.DB.prepare("UPDATE meetings SET updated_at = ? WHERE id = ? AND owner_id = ?")
      .bind(Date.now() + 10_000, saved.id, boss.userId)
      .run();

    const body = await json<HomeBody>(await call("/api/home", {}, boss.token));
    expect(body.continueCard?.meetingId).toBe(live.id);
    expect(body.continueCard?.status).toBe("recording");
    // No minutes exist yet, and the card never invents cited lines for a capture in progress.
    expect(body.continueCard?.lines).toEqual([]);
  });

  it("answers a null continue card when the account has no meetings", async () => {
    const boss = await owner();
    const body = await json<HomeBody>(await call("/api/home", {}, boss.token));
    expect(body.continueCard).toBeNull();
    expect(body.recentMeetings).toEqual([]);
  });
});

describe("loop 2: the recap failure reminder is an opt-in", () => {
  it("sends no notification while the switch is off, then exactly one per failure when it is on", async () => {
    const boss = await owner();
    const recipient = "priya.raman@fennellabs.io";
    const row = await processed(boss, "Product design review", [recipient]);

    const provider = new RecordingProvider();
    provider.failFor.add(recipient);

    const first = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: boss.userId,
      workspaceId: boss.workspaceId,
      meetingId: row.id,
      queue: new RecordingQueue(),
      provider,
    });
    expect(first.failed).toBe(1);

    // The default is off: the failure is recorded, but the owner's address receives nothing.
    expect(provider.messages.filter((mail) => mail.to === boss.email)).toHaveLength(0);
    const failed = await listRecapDeliveriesForMeeting(env.DB, boss.userId, row.id);
    expect(failed).toHaveLength(1);
    expect(failed[0]?.status).toBe("failed");

    // The owner turns the reminder on through the route the Account page calls.
    const patched = await call("/api/agent/prefs", { method: "PATCH", body: JSON.stringify({ recapFailureEmail: true }) }, boss.token);
    expect(patched.status).toBe(200);
    expect((await json<PrefsBody>(patched)).prefs.recapFailureEmail).toBe(true);

    // The first retry of this real failure sends one notification through the seam.
    await retryDelivery({ db: env.DB, env: env as never, ownerId: boss.userId, deliveryId: failed[0]!.id, provider });
    const notifications = () => provider.messages.filter((mail) => mail.to === boss.email);
    expect(notifications()).toHaveLength(1);
    const notice = notifications()[0]!;
    expect(notice.subject).toContain("Product design review");
    expect(notice.text).toContain(recipient);
    expect(notice.idempotencyKey).toBe(`recap-failure:${failed[0]!.id}`);
    expect(notice.idempotencyKey).not.toBe(failed[0]!.sendIntentId);
    expect(provider.delivered.get(notice.idempotencyKey!)).toBe(1);

    // A second retry inside the provider window is one attempt more, the same key, still one email.
    await retryDelivery({ db: env.DB, env: env as never, ownerId: boss.userId, deliveryId: failed[0]!.id, provider });
    expect(notifications()).toHaveLength(2);
    expect(new Set(notifications().map((mail) => mail.idempotencyKey)).size).toBe(1);
    expect(provider.delivered.get(notice.idempotencyKey!)).toBe(1);

    // The notification is not a delivery and never rewrites the failure the server observed.
    const stillFailed = await listRecapDeliveriesForMeeting(env.DB, boss.userId, row.id);
    expect(stillFailed[0]?.status).toBe("failed");
    expect(stillFailed[0]?.attempts).toBe(3);
  });

  it("never notifies another owner or the recipient's address", async () => {
    const boss = await owner();
    const other = await owner();
    const recipient = "tomas@halvorsen-logistics.no";
    const row = await processed(boss, "Customer research debrief", [recipient]);
    await upsertAgentPrefs(env.DB, boss.userId, { recapFailureEmail: true });
    await upsertAgentPrefs(env.DB, other.userId, { recapFailureEmail: true });

    const provider = new RecordingProvider();
    provider.failFor.add(recipient);
    await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: boss.userId,
      workspaceId: boss.workspaceId,
      meetingId: row.id,
      queue: new RecordingQueue(),
      provider,
    });

    const notices = provider.messages.filter((mail) => mail.idempotencyKey?.startsWith("recap-failure:"));
    expect(notices).toHaveLength(1);
    expect(notices[0]?.to).toBe(boss.email);
    expect(notices[0]?.to).not.toBe(other.email);
    expect(notices[0]?.to).not.toBe(recipient);
  });
});

describe("loop 3: the recap source link opens one meeting read-only", () => {
  it("puts a per-recipient grant link in the recap and opens that meeting for the verified recipient", async () => {
    const boss = await owner();
    const recipients = ["priya.raman@fennellabs.io", "dmitri.volkov@fennellabs.io"];
    const row = await processed(boss, "Product design review", recipients);

    const result = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: boss.userId,
      workspaceId: boss.workspaceId,
      meetingId: row.id,
      queue: new RecordingQueue(),
    });
    expect(result.sent).toBe(2);

    const outbox = devOutbox();
    expect(outbox).toHaveLength(2);
    const links = new Map<string, string>();
    for (const mail of outbox) {
      const link = /https?:\/\/[^\s]+\/app\/meetings\/[^\s]+\?guest=1&grant=[A-Za-z0-9_-]+/.exec(mail.text)?.[0];
      expect(link, `${mail.to} carries a source link`).toBeTruthy();
      links.set(mail.to, link!);
      // The email is the only share surface: no audio URL and no API path.
      expect(mail.text).not.toContain("/audio");
      expect(mail.html).not.toContain("/audio");
      expect(mail.text).not.toContain("/api/");
      expect(mail.html).not.toContain("/api/");
    }
    expect(new Set(links.values()).size).toBe(2);

    for (const recipient of recipients) {
      const link = links.get(recipient)!;
      const url = new URL(link);
      expect(url.pathname).toBe(`/app/meetings/${row.id}`);
      const token = url.searchParams.get("grant") ?? "";
      expect(token).not.toBe("");

      const resolved = await resolveGuestLink(env.DB, token);
      expect(resolved?.meeting.id).toBe(row.id);
      expect(resolved?.grant.email).toBe(recipient);

      const guest = await findOrCreateUser(env.DB, recipient);
      const token2 = await signAccessToken(env.JWT_SECRET!, guest.user.id, `session-${guest.user.id}`);
      const response = await call(`/api/guest/meetings/${row.id}?grant=${encodeURIComponent(token)}`, {}, token2);
      expect(response.status).toBe(200);
      const body = await json<GuestBody>(response);
      expect(body.meeting.id).toBe(row.id);
      expect(body.viewerEmail).toBe(recipient);
      expect(body.minutes?.version).toBe(1);
      expect(body.canReadTranscript).toBe(true);
      expect(JSON.stringify(body).toLowerCase()).not.toContain("audio");
      expect(JSON.stringify(body).toLowerCase()).not.toContain("workspaceid");
    }

    // A forwarded link opened by a different verified email is the same neutral 404.
    const stranger = await owner();
    const token = new URL(links.get(recipients[0]!)!).searchParams.get("grant") ?? "";
    const refused = await call(`/api/guest/meetings/${row.id}?grant=${encodeURIComponent(token)}`, {}, stranger.token);
    expect(refused.status).toBe(404);
    expectEnvelope(await json<Record<string, unknown>>(refused), "not_found");

    // Without a grant there is no public read at all.
    const anonymous = await call(`/api/guest/meetings/${row.id}`);
    expect(anonymous.status).toBe(404);
    expectEnvelope(await json<Record<string, unknown>>(anonymous), "not_found");
  });

  it("leaves the link out when the owner turned guest link access off, and issues no grant", async () => {
    const boss = await owner();
    const recipient = "lars.ostrander@ostrander-maritime.se";
    const row = await processed(boss, "Quarterly planning", [recipient]);
    await upsertDeliverySettings(env.DB, boss.userId, { guestLinkAccess: false });

    await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: boss.userId,
      workspaceId: boss.workspaceId,
      meetingId: row.id,
      queue: new RecordingQueue(),
    });

    const mail = devOutbox().find((item) => item.to === recipient);
    expect(mail).toBeDefined();
    expect(mail!.text).not.toContain("?guest=1");
    expect(mail!.html).not.toContain("?guest=1");
    expect(mail!.text).toContain("Ask the organizer");

    const grants = await env.DB.prepare("SELECT COUNT(*) AS n FROM meeting_guest_grants WHERE meeting_id = ? AND owner_id = ?")
      .bind(row.id, boss.userId)
      .first<{ n: number }>();
    expect(grants?.n).toBe(0);
  });

  it("keeps the same link across a retry, so one email keeps one working grant", async () => {
    const boss = await owner();
    const recipient = "priya.raman@fennellabs.io";
    const row = await processed(boss, "Vendor security review", [recipient]);

    const provider = new RecordingProvider();
    provider.failFor.add(recipient);
    const first = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: boss.userId,
      workspaceId: boss.workspaceId,
      meetingId: row.id,
      queue: new RecordingQueue(),
      provider,
    });
    expect(first.failed).toBe(1);
    const firstLink = /https?:\/\/[^\s]+?guest=1&grant=[A-Za-z0-9_-]+/.exec(provider.messages[0]!.text)?.[0];
    expect(firstLink).toBeTruthy();

    provider.failFor.clear();
    const failed = await listRecapDeliveriesForMeeting(env.DB, boss.userId, row.id);
    await retryDelivery({ db: env.DB, env: env as never, ownerId: boss.userId, deliveryId: failed[0]!.id, provider });
    const secondLink = /https?:\/\/[^\s]+?guest=1&grant=[A-Za-z0-9_-]+/.exec(provider.messages[1]!.text)?.[0];
    expect(secondLink).toBe(firstLink);

    const grants = await env.DB.prepare("SELECT COUNT(*) AS n FROM meeting_guest_grants WHERE meeting_id = ? AND owner_id = ?")
      .bind(row.id, boss.userId)
      .first<{ n: number }>();
    expect(grants?.n).toBe(1);

    const token = new URL(firstLink!).searchParams.get("grant") ?? "";
    const resolved = await resolveGuestLink(env.DB, token, Date.now() + DAY);
    expect(resolved?.grant.email).toBe(recipient);
  });
});
