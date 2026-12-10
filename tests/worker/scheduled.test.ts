// S-20 Scheduled: the occurrence list in the attendee's time zone, cancellation with the released
// reservation, overlap conflicts, the missed and blocked states, and the durable dispatch path that
// rechecks the latest event revision, membership, organizer approval, consent and quotas before any
// capture. A stale alarm can never start a second bot, and a missed occurrence is never attended
// late. The scheduler and the cron reconciler run against the real D1 schema.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createAgent,
  createInvitationApproval,
  createMeetingEvent,
  createMeetingOccurrence,
  createUsageReservation,
  createWorkspace,
  findMeetingOccurrence,
  findOrCreateUser,
  listUsageReservations,
  updateMeetingEvent,
  type MeetingEvent,
} from "../../src/db/index.js";
import { SchedulerAlarm, reconcileMissedAlarms, type DispatchRequest } from "../../src/server/coordinator/scheduler.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const CONSENT_VERSION = "draft-1";
const MEET_URL = "https://meet.google.com/rbq-tyse-mvn";
const ORGANIZER = "priya.raman@fennellabs.io";
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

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
  agentId: string;
  workspaceId: string;
}

let counter = 0;

async function actor(name = "scheduled"): Promise<Actor> {
  counter += 1;
  const email = `${name}.${counter}.${Date.now()}@example.com`;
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
    address: `agent.${counter}.${Date.now()}@agent.meetscript.app`,
    status: "ready",
    defaultWorkspaceId: workspace.id,
    revision: 1,
  });
  return { token, email, userId: user.id, agentId: agent.id, workspaceId: workspace.id };
}

interface EventInput {
  startsAtUtc: number;
  endsAtUtc?: number;
  revision?: number;
  source?: "inbox" | "pasted";
  organizerEmail?: string | null;
  title?: string;
  cancelledAt?: number | null;
}

let eventCounter = 0;

async function event(owner: Actor, input: EventInput): Promise<MeetingEvent> {
  eventCounter += 1;
  return createMeetingEvent(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspaceId,
    agentId: owner.agentId,
    calendarUid: `calendar-${eventCounter}-${Date.now()}@google.com`,
    organizerEmail: input.organizerEmail === undefined ? ORGANIZER : input.organizerEmail,
    source: input.source ?? "inbox",
    title: input.title ?? "Engineering weekly sync",
    timezone: "Europe/London",
    startsAtUtc: input.startsAtUtc,
    endsAtUtc: input.endsAtUtc ?? input.startsAtUtc + 45 * 60_000,
    cancelledAt: input.cancelledAt ?? null,
    revision: input.revision ?? 1,
  });
}

interface OccurrencePatch {
  state?: string;
  consentVersion?: string | null;
  meetUrl?: string | null;
  eventRevision?: number;
  startsAtUtc?: number;
  endsAtUtc?: number;
}

async function occurrence(owner: Actor, meetingEvent: MeetingEvent, patch: OccurrencePatch = {}) {
  return createMeetingOccurrence(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspaceId,
    eventId: meetingEvent.id,
    agentId: owner.agentId,
    recurrenceKey: new Date(patch.startsAtUtc ?? meetingEvent.startsAtUtc).toISOString(),
    startsAtUtc: patch.startsAtUtc ?? meetingEvent.startsAtUtc,
    endsAtUtc: patch.endsAtUtc ?? meetingEvent.endsAtUtc,
    state: patch.state ?? "scheduled",
    revision: 1,
    eventRevision: patch.eventRevision ?? meetingEvent.revision,
    consentVersion: patch.consentVersion === undefined ? CONSENT_VERSION : patch.consentVersion,
    meetUrl: patch.meetUrl === undefined ? MEET_URL : patch.meetUrl,
  });
}

interface Row {
  id: string;
  eventId: string;
  title: string;
  state: string;
  rawState: string;
  timezone: string;
  startsAtUtc: number;
  endsAtUtc: number;
  dayKey: string;
  dayLabel: string;
  organizerEmail: string | null;
  organizerName: string | null;
  conflictWith: string[];
  conflictStartsAtUtc: number | null;
  conflictEndsAtUtc: number | null;
  blockedReason: string | null;
  cancelledAt: number | null;
  cancelledBy: string | null;
  revision: number;
}

interface ListResponse {
  rows: Row[];
  nextCursor: string | null;
  count: number;
  timeZone: string;
  timeZoneLabel: string;
  windowStart: number;
  windowEnd: number;
  pageSize: number;
  maxRows: number;
}

function windowQuery(from: number, to: number, extra = ""): string {
  return `/api/scheduled?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}${extra}`;
}

describe("GET /api/scheduled", () => {
  it("normalizes each occurrence into the attendee's own day", async () => {
    const owner = await actor("timezone");
    const startsAtUtc = Date.parse("2026-12-09T23:30:00Z");
    const meetingEvent = await event(owner, { startsAtUtc, endsAtUtc: startsAtUtc + 30 * 60_000 });
    await occurrence(owner, meetingEvent);

    const from = Date.parse("2026-12-01T00:00:00Z");
    const to = Date.parse("2026-12-31T00:00:00Z");

    const utcResponse = await callAndWait(`${windowQuery(from, to)}&timeZone=UTC`, {}, owner.token);
    expect(utcResponse.status).toBe(200);
    const utc = await json<ListResponse>(utcResponse);
    expect(utc.timeZone).toBe("UTC");
    expect(utc.rows).toHaveLength(1);
    expect(utc.rows[0]!.dayKey).toBe("2026-12-09");
    expect(utc.rows[0]!.dayLabel).toBe("Wednesday 9 December");

    const kiritimati = await json<ListResponse>(
      await callAndWait(`${windowQuery(from, to)}&timeZone=Pacific%2FKiritimati`, {}, owner.token),
    );
    expect(kiritimati.timeZone).toBe("Pacific/Kiritimati");
    expect(kiritimati.timeZoneLabel).toContain("Pacific/Kiritimati");
    expect(kiritimati.rows[0]!.dayKey).toBe("2026-12-10");
    expect(kiritimati.rows[0]!.dayLabel).toBe("Thursday 10 December");
    expect(kiritimati.rows[0]!.startsAtUtc).toBe(startsAtUtc);

    const invalid = await callAndWait(`${windowQuery(from, to)}&timeZone=Mars%2FOlympus`, {}, owner.token);
    expect(invalid.status).toBe(400);
    const envelope = await json<{ error: string; issues: Array<{ path: string }> }>(invalid);
    expect(envelope.error).toBe("validation_error");
    expect(envelope.issues[0]!.path).toBe("timeZone");
  });

  it("requires a signed-in owner and returns only that owner's occurrences", async () => {
    const mine = await actor("mine");
    const other = await actor("other");
    const myEvent = await event(mine, { startsAtUtc: Date.parse("2026-12-10T09:30:00Z"), title: "Engineering weekly sync" });
    await occurrence(mine, myEvent);
    const otherEvent = await event(other, { startsAtUtc: Date.parse("2026-12-10T09:30:00Z"), title: "Someone else's review" });
    await occurrence(other, otherEvent);

    const from = Date.parse("2026-12-01T00:00:00Z");
    const to = Date.parse("2026-12-31T00:00:00Z");
    const response = await callAndWait(windowQuery(from, to), {}, mine.token);
    const body = await json<ListResponse>(response);
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]!.title).toBe("Engineering weekly sync");

    const anonymous = await callAndWait(windowQuery(from, to));
    expect(anonymous.status).toBe(401);
    expect((await json<{ error: string }>(anonymous)).error).toBe("unauthorized");
  });

  it("caps the window at 90 days and the list at 100 occurrences", async () => {
    const owner = await actor("limit");
    const now = Date.now();

    const tooWide = await callAndWait(`/api/scheduled?from=${new Date(now).toISOString()}&to=${new Date(now + 91 * DAY).toISOString()}`, {}, owner.token);
    expect(tooWide.status).toBe(400);
    const envelope = await json<{ error: string; issues: Array<{ path: string }> }>(tooWide);
    expect(envelope.error).toBe("validation_error");
    expect(envelope.issues.map((issue) => issue.path)).toContain("to");

    const meetingEvent = await event(owner, { startsAtUtc: now + HOUR, endsAtUtc: now + HOUR + 30 * 60_000 });
    for (let index = 0; index < 101; index += 1) {
      const startsAtUtc = now + HOUR + index * HOUR;
      await occurrence(owner, meetingEvent, { startsAtUtc, endsAtUtc: startsAtUtc + 30 * 60_000 });
    }

    const response = await callAndWait(windowQuery(now - DAY, now + 60 * DAY), {}, owner.token);
    const body = await json<ListResponse>(response);
    expect(body.rows).toHaveLength(100);
    expect(body.count).toBe(100);
    expect(body.pageSize).toBe(25);
    expect(body.maxRows).toBe(100);
  });
});

describe("POST /api/scheduled/:id/cancel", () => {
  it("cancels one occurrence, releases its reservation and fences a repeat", async () => {
    const owner = await actor("cancel");
    const startsAtUtc = Date.parse("2026-12-10T09:30:00Z");
    const meetingEvent = await event(owner, { startsAtUtc });
    const row = await occurrence(owner, meetingEvent);
    const reservation = await createUsageReservation(env.DB, {
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      dispatchKey: `${row.id}:${row.revision}`,
      reservedSeconds: 45 * 60,
      state: "reserved",
      expiresAt: startsAtUtc + 45 * 60_000,
    });

    const cancel = await callAndWait(`/api/scheduled/${row.id}/cancel`, { method: "POST", body: "{}" }, owner.token);
    expect(cancel.status).toBe(204);

    const cancelled = await findMeetingOccurrence(env.DB, owner.userId, row.id);
    expect(cancelled?.state).toBe("cancelled");
    expect(cancelled?.cancelledAt).not.toBeNull();
    expect(cancelled?.cancelledBy).toBe(owner.email);
    expect(cancelled?.revision).toBe(2);

    const reservations = await listUsageReservations(env.DB, owner.userId);
    const released = reservations.find((item) => item.id === reservation.id);
    expect(released?.state).toBe("released");

    const repeat = await callAndWait(`/api/scheduled/${row.id}/cancel`, { method: "POST", body: "{}" }, owner.token);
    expect(repeat.status).toBe(409);
    expect((await json<{ error: string }>(repeat)).error).toBe("conflict");

    const listed = await json<ListResponse>(
      await callAndWait(windowQuery(startsAtUtc - DAY, startsAtUtc + DAY), {}, owner.token),
    );
    expect(listed.rows[0]!.state).toBe("cancelled");
    expect(listed.rows[0]!.cancelledBy).toBe(owner.email);
  });

  it("fences a stale revision and never cancels another owner's occurrence", async () => {
    const owner = await actor("fence");
    const other = await actor("intruder");
    const startsAtUtc = Date.parse("2026-12-11T11:00:00Z");
    const meetingEvent = await event(owner, { startsAtUtc });
    const row = await occurrence(owner, meetingEvent);

    const stale = await callAndWait(`/api/scheduled/${row.id}/cancel`, { method: "POST", body: JSON.stringify({ revision: 99 }) }, owner.token);
    expect(stale.status).toBe(409);
    expect((await findMeetingOccurrence(env.DB, owner.userId, row.id))?.state).toBe("scheduled");

    const intruder = await callAndWait(`/api/scheduled/${row.id}/cancel`, { method: "POST", body: "{}" }, other.token);
    expect(intruder.status).toBe(404);
    expect((await findMeetingOccurrence(env.DB, owner.userId, row.id))?.state).toBe("scheduled");
  });
});

describe("overlap conflicts", () => {
  it("shows two overlapping occurrences as a conflict until one is cancelled", async () => {
    const owner = await actor("conflict");
    const base = Date.parse("2026-12-11T11:00:00Z");
    const firstEvent = await event(owner, { startsAtUtc: base, endsAtUtc: base + HOUR, title: "Roadmap review", organizerEmail: "priya.raman@fennellabs.io" });
    const secondEvent = await event(owner, { startsAtUtc: base + 30 * 60_000, endsAtUtc: base + 75 * 60_000, title: "Vendor follow-up", source: "pasted", organizerEmail: null });
    const laterEvent = await event(owner, { startsAtUtc: base + 2 * HOUR, endsAtUtc: base + 3 * HOUR, title: "Design crit", organizerEmail: null });
    const first = await occurrence(owner, firstEvent);
    const second = await occurrence(owner, secondEvent);
    await occurrence(owner, laterEvent);

    const listed = await json<ListResponse>(
      await callAndWait(windowQuery(base - DAY, base + DAY), {}, owner.token),
    );
    const byTitle = new Map(listed.rows.map((row) => [row.title, row]));
    const roadmap = byTitle.get("Roadmap review")!;
    const vendor = byTitle.get("Vendor follow-up")!;
    expect(roadmap.state).toBe("conflict");
    expect(vendor.state).toBe("conflict");
    expect(roadmap.conflictWith).toEqual([vendor.id]);
    expect(vendor.conflictWith).toEqual([roadmap.id]);
    expect(roadmap.conflictStartsAtUtc).toBe(base + 30 * 60_000);
    expect(roadmap.conflictEndsAtUtc).toBe(base + HOUR);
    expect(byTitle.get("Design crit")!.state).toBe("scheduled");
    expect(byTitle.get("Design crit")!.conflictWith).toEqual([]);

    const cancel = await callAndWait(`/api/scheduled/${second.id}/cancel`, { method: "POST", body: "{}" }, owner.token);
    expect(cancel.status).toBe(204);

    const after = await json<ListResponse>(
      await callAndWait(windowQuery(base - DAY, base + DAY), {}, owner.token),
    );
    const remaining = after.rows.find((row) => row.id === first.id)!;
    expect(remaining.state).toBe("scheduled");
    expect(remaining.conflictWith).toEqual([]);
  });
});

describe("missed and blocked", () => {
  let owner: Actor;

  beforeEach(async () => {
    owner = await actor("states");
  });

  it("shows a past occurrence as missed", async () => {
    const startsAtUtc = Date.now() - 3 * HOUR;
    const meetingEvent = await event(owner, { startsAtUtc, endsAtUtc: startsAtUtc + HOUR });
    await occurrence(owner, meetingEvent);

    const listed = await json<ListResponse>(
      await callAndWait(windowQuery(startsAtUtc - DAY, startsAtUtc + DAY), {}, owner.token),
    );
    expect(listed.rows[0]!.state).toBe("missed");
    expect(listed.rows[0]!.blockedReason).toMatch(/did not attend late/i);
  });

  it("shows a blocked occurrence with the reason it cannot join, and drops a cancelled event", async () => {
    const startsAtUtc = Date.parse("2026-12-12T09:00:00Z");
    const staleConsent = await event(owner, { startsAtUtc, title: "Consent changed" });
    await occurrence(owner, staleConsent, { consentVersion: "old-draft" });
    const cancelled = await event(owner, { startsAtUtc: startsAtUtc + 2 * HOUR, title: "Cancelled by organizer", cancelledAt: startsAtUtc });
    await occurrence(owner, cancelled);

    const listed = await json<ListResponse>(
      await callAndWait(windowQuery(startsAtUtc - DAY, startsAtUtc + DAY), {}, owner.token),
    );
    const byTitle = new Map(listed.rows.map((row) => [row.title, row]));
    expect(byTitle.get("Consent changed")!.state).toBe("blocked");
    expect(byTitle.get("Consent changed")!.blockedReason).toMatch(/recording disclosure/i);
    // A cancelled event removes its occurrence from the schedule; nothing is silently attended.
    expect(byTitle.has("Cancelled by organizer")).toBe(false);
    expect(listed.count).toBe(1);
  });
});

interface AlarmDeps {
  captureEnabled?: boolean;
  dispatch?: (request: DispatchRequest) => Promise<void>;
  consentVersion?: string;
  now?: number;
}

function alarm(owner: Actor, deps: AlarmDeps = {}): { scheduler: SchedulerAlarm; dispatched: DispatchRequest[] } {
  const dispatched: DispatchRequest[] = [];
  const scheduler = new SchedulerAlarm({
    db: env.DB,
    ownerId: owner.userId,
    agentId: owner.agentId,
    userEmail: owner.email,
    consentVersion: deps.consentVersion ?? CONSENT_VERSION,
    captureEnabled: deps.captureEnabled ?? true,
    dispatch:
      deps.dispatch ??
      (async (request) => {
        dispatched.push(request);
      }),
  });
  return { scheduler, dispatched };
}

describe("the scheduler DO alarm", () => {
  it("rechecks the latest event revision, organizer approval, consent and quotas before dispatch", async () => {
    const owner = await actor("dispatch");

    // An inbox invitation without the owner's approval is blocked, never dispatched.
    const unapprovedStart = Date.parse("2026-12-13T10:00:00Z");
    const unapprovedEvent = await event(owner, { startsAtUtc: unapprovedStart });
    const unapproved = await occurrence(owner, unapprovedEvent);
    const first = alarm(owner);
    const blocked = await first.scheduler.dispatchOccurrence(unapproved.id, unapprovedStart + 1000);
    expect(blocked.status).toBe("blocked");
    expect(blocked.reason).toMatch(/approve/i);
    expect(first.dispatched).toHaveLength(0);
    expect((await findMeetingOccurrence(env.DB, owner.userId, unapproved.id))?.state).toBe("blocked");

    // The approval makes the same occurrence dispatchable.
    await createInvitationApproval(env.DB, {
      ownerId: owner.userId,
      invitationId: `invitation-${unapproved.id}`,
      agentId: owner.agentId,
      workspaceId: owner.workspaceId,
      organizerEmail: ORGANIZER,
      eventId: unapprovedEvent.id,
      eventRevision: unapprovedEvent.revision,
      consentVersion: CONSENT_VERSION,
      recipientListId: null,
      recipientListRevision: 1,
      decision: "approved",
      decidedAt: Date.now(),
    });
    const approvedOccurrence = await occurrence(owner, unapprovedEvent);
    const second = alarm(owner);
    const dispatched = await second.scheduler.dispatchOccurrence(approvedOccurrence.id, unapprovedStart + 1000);
    expect(dispatched.status).toBe("dispatched");
    expect(second.dispatched).toHaveLength(1);
    expect(second.dispatched[0]!.meetUrl).toBe(MEET_URL);

    // A newer event revision invalidates the occurrence the owner approved.
    const bumpedStart = Date.parse("2026-12-14T10:00:00Z");
    const bumpedEvent = await event(owner, { startsAtUtc: bumpedStart });
    const bumped = await occurrence(owner, bumpedEvent);
    await updateMeetingEvent(env.DB, owner.userId, bumpedEvent.id, { revision: 2 });
    const third = alarm(owner);
    const stale = await third.scheduler.dispatchOccurrence(bumped.id, bumpedStart + 1000);
    expect(stale.status).toBe("blocked");
    expect(stale.reason).toMatch(/changed/i);
    expect(third.dispatched).toHaveLength(0);

    // A changed recording disclosure stops the dispatch until the owner approves it again.
    const consentStart = Date.parse("2026-12-15T10:00:00Z");
    const consentEvent = await event(owner, { startsAtUtc: consentStart, source: "pasted", organizerEmail: null });
    const consentOccurrence = await occurrence(owner, consentEvent, { consentVersion: "old-draft" });
    const fourth = alarm(owner);
    const consent = await fourth.scheduler.dispatchOccurrence(consentOccurrence.id, consentStart + 1000);
    expect(consent.status).toBe("blocked");
    expect(consent.reason).toMatch(/recording disclosure/i);
    expect(fourth.dispatched).toHaveLength(0);

    // Exhausted operational minutes stop the dispatch.
    await createUsageReservation(env.DB, {
      ownerId: owner.userId,
      workspaceId: owner.workspaceId,
      dispatchKey: `quota-${owner.userId}`,
      reservedSeconds: 120_000,
      state: "reserved",
      expiresAt: consentStart + DAY,
    });
    const quotaStart = Date.parse("2026-12-16T10:00:00Z");
    const quotaEvent = await event(owner, { startsAtUtc: quotaStart, source: "pasted", organizerEmail: null });
    const quotaOccurrence = await occurrence(owner, quotaEvent);
    const fifth = alarm(owner);
    const quota = await fifth.scheduler.dispatchOccurrence(quotaOccurrence.id, quotaStart + 1000);
    expect(quota.status).toBe("blocked");
    expect(quota.reason).toMatch(/limit/i);
    expect(fifth.dispatched).toHaveLength(0);

    // While capture is off nothing starts a container, even with every other check passing.
    const offStart = Date.parse("2026-12-17T10:00:00Z");
    const offEvent = await event(owner, { startsAtUtc: offStart, source: "pasted", organizerEmail: null });
    const offOccurrence = await occurrence(owner, offEvent);
    const sixth = alarm(owner, { captureEnabled: false });
    const off = await sixth.scheduler.dispatchOccurrence(offOccurrence.id, offStart + 1000);
    expect(off.status).toBe("blocked");
    expect(off.reason).toMatch(/not open yet/i);
    expect(sixth.dispatched).toHaveLength(0);
  });

  it("lets a stale alarm start no second bot", async () => {
    const owner = await actor("race");
    const startsAtUtc = Date.parse("2026-12-18T09:00:00Z");
    const meetingEvent = await event(owner, { startsAtUtc, source: "pasted", organizerEmail: null });
    const row = await occurrence(owner, meetingEvent);
    const { scheduler, dispatched } = alarm(owner);

    const first = await scheduler.alarm(startsAtUtc + 1000);
    expect(first.dispatched).toEqual([row.id]);

    const second = await scheduler.alarm(startsAtUtc + 61_000);
    expect(second.dispatched).toEqual([]);

    const direct = await scheduler.dispatchOccurrence(row.id, startsAtUtc + 120_000);
    expect(direct.status).toBe("already_dispatched");
    expect(dispatched).toHaveLength(1);

    const stored = await findMeetingOccurrence(env.DB, owner.userId, row.id);
    expect(stored?.state).toBe("joining");
    expect(stored?.dispatchKey).not.toBeNull();

    const reservations = (await listUsageReservations(env.DB, owner.userId)).filter((item) => item.state === "reserved");
    expect(reservations).toHaveLength(1);
    expect(reservations[0]!.reservedSeconds).toBe(45 * 60);

    const next = await scheduler.alarm(startsAtUtc + 180_000);
    expect(next.nextAlarmAt).toBeNull();
  });

  it("marks a missed occurrence and never attends it late", async () => {
    const owner = await actor("missed");
    const startsAtUtc = Date.now() - 4 * HOUR;
    const meetingEvent = await event(owner, { startsAtUtc, endsAtUtc: startsAtUtc + HOUR });
    const row = await occurrence(owner, meetingEvent);
    const { scheduler, dispatched } = alarm(owner);

    const result = await scheduler.alarm(startsAtUtc + 3 * HOUR);
    expect(result.dispatched).toEqual([]);
    expect(result.missed).toEqual([row.id]);
    expect(dispatched).toHaveLength(0);
    expect((await findMeetingOccurrence(env.DB, owner.userId, row.id))?.state).toBe("missed");
  });
});

describe("the cron reconciler", () => {
  it("marks missed wakes and hands back the agents that still need an alarm", async () => {
    const owner = await actor("cron");
    const now = Date.now();

    const missedStart = now - 5 * HOUR;
    const missedEvent = await event(owner, { startsAtUtc: missedStart, endsAtUtc: missedStart + HOUR });
    const missedRow = await occurrence(owner, missedEvent);

    const dueStart = now - 10 * 60_000;
    const dueEvent = await event(owner, { startsAtUtc: dueStart, endsAtUtc: dueStart + HOUR });
    const dueRow = await occurrence(owner, dueEvent);

    const result = await reconcileMissedAlarms(env.DB, now);
    expect(result.missed).toBeGreaterThanOrEqual(1);
    expect(result.dueAgents).toEqual(expect.arrayContaining([{ ownerId: owner.userId, agentId: owner.agentId }]));

    expect((await findMeetingOccurrence(env.DB, owner.userId, missedRow.id))?.state).toBe("missed");
    expect((await findMeetingOccurrence(env.DB, owner.userId, dueRow.id))?.state).toBe("scheduled");
  });
});
