// POST /api/meetings: pasting a Google Meet link joins now or schedules one occurrence. The route
// validates the link, the time zone, the duration cap, the consent version and the quota before any
// write; while CAPTURE_ENABLED is not "true" it answers 503 capture_unavailable and writes nothing.
// GET /api/usage is the dialog's honest gate and limit read. The capture lifecycle only allows the
// transitions the domain defines.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAgent,
  createMeeting,
  createUsageReservation,
  createWorkspace,
  countMeetingOccurrences,
  countMeetings,
  findOrCreateUser,
  findMeeting,
} from "../../src/db/index.js";
import {
  CAPTURE_STATES,
  MAX_CAPTURE_MINUTES,
  canTransition,
  isCaptureEnabled,
} from "../../src/server/coordinator/capture.js";
import { MEET_URL_ERROR, normalizeMeetUrl } from "../../src/schemas/join.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const MONTH_LIMIT_SECONDS = 120_000;
const DAY = 86_400_000;

type TestEnv = Omit<Env, "CAPTURE_ENABLED"> & { CAPTURE_ENABLED?: string };

function withCapture(enabled: boolean): TestEnv {
  return { ...(env as unknown as TestEnv), CAPTURE_ENABLED: enabled ? "true" : "false" };
}

interface CallOptions {
  token?: string;
  origin?: string | null;
  testEnv?: TestEnv;
}

async function call(path: string, init: RequestInit = {}, options: CallOptions = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("Origin", options.origin === undefined ? ORIGIN : (options.origin ?? ""));
    if (options.origin === null) headers.delete("Origin");
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  const request = new Request(`${ORIGIN}${path}`, { ...init, method, headers });
  const response = await worker.fetch(request, (options.testEnv ?? env) as never, ctx);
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

interface Actor {
  token: string;
  email: string;
  userId: string;
}

let counter = 0;

async function actor(): Promise<Actor> {
  counter += 1;
  const email = `join-${counter}-${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  return { token, email, userId: user.id };
}

async function seedWorkspace(owner: Actor, name = "Product team"): Promise<string> {
  const workspace = await createWorkspace(env.DB, {
    ownerId: owner.userId,
    name,
    consentVersion: "draft-1",
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: "draft-1",
  });
  return workspace.id;
}

async function seedAgent(owner: Actor, workspaceId: string): Promise<string> {
  const agent = await createAgent(env.DB, {
    ownerId: owner.userId,
    userId: owner.userId,
    displayName: "MeetScript - recording",
    address: `join-${owner.userId.slice(-6)}@agent.meetscript.app`,
    status: "ready",
    defaultWorkspaceId: workspaceId,
    revision: 1,
  });
  return agent.id;
}

let linkCounter = 0;

/** A valid 3-4-3 code that no other test in this file uses (the meet-code index is global). */
function uniqueMeetUrl(): string {
  linkCounter += 1;
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  const code = `abc-defg-${alphabet[linkCounter % 26]}${alphabet[Math.floor(linkCounter / 26) % 26]}${alphabet[Math.floor(linkCounter / 676) % 26]}`;
  return `https://meet.google.com/${code}`;
}

function joinBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    url: uniqueMeetUrl(),
    title: "Customer interview: Halvorsen Logistics",
    timezone: "Europe/London",
    visibility: "private",
    durationMinutes: 60,
    when: "now",
    recipients: [],
    consent: true,
    consentVersion: "draft-1",
    ...overrides,
  };
}

function postMeeting(body: Record<string, unknown>, options: CallOptions): Promise<Response> {
  return call("/api/meetings", { method: "POST", body: JSON.stringify(body) }, options);
}

interface JoinResponse {
  meeting: { id: string; title: string; status: string; occurredAt: number; durationSeconds: number | null; access: string | null };
  duplicate?: boolean;
  occurrenceId?: string | null;
}

interface UsageResponse {
  capturedSeconds: number;
  reservedSeconds: number;
  remainingSeconds: number;
  concurrency: number;
  durationCap: number;
  captureEnabled: boolean;
  limitSeconds: number;
  resetsAt: number;
  consentVersion: string | null;
}

function nextMonthStart(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 0, 0, 0, 0);
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the pasted link", () => {
  it("normalizes a Google Meet link and rejects every other host", () => {
    expect(normalizeMeetUrl("https://meet.google.com/kfp-zqwr-hte")).toEqual({
      url: "https://meet.google.com/kfp-zqwr-hte",
      code: "kfp-zqwr-hte",
    });
    expect(normalizeMeetUrl("  HTTPS://MEET.GOOGLE.COM/KFP-ZQWR-HTE/?authuser=0#frag  ")).toEqual({
      url: "https://meet.google.com/kfp-zqwr-hte",
      code: "kfp-zqwr-hte",
    });
    expect(normalizeMeetUrl("meet.google.com/abc-defg-hij")).toEqual({
      url: "https://meet.google.com/abc-defg-hij",
      code: "abc-defg-hij",
    });
    for (const value of [
      "https://zoom.us/j/81234567",
      "https://teams.microsoft.com/l/meetup-join/123",
      "https://meet.google.com/",
      "https://meet.google.com/notacode",
      "https://meet.google.com/abc-defg-hij/extra",
      "not a link",
    ]) {
      expect(normalizeMeetUrl(value)).toBeNull();
    }
  });

  it("answers 401 on the join and usage routes without a token", async () => {
    for (const [path, init] of [
      ["/api/meetings", { method: "POST", body: JSON.stringify(joinBody()) }],
      ["/api/usage", {}],
    ] as const) {
      const response = await call(path, init);
      expect(response.status).toBe(401);
      expectEnvelope(await json<Record<string, unknown>>(response), "unauthorized");
    }
  });

  it("rejects a link that is not a Google Meet link with the field error and writes nothing", async () => {
    const owner = await actor();
    await seedWorkspace(owner);

    const response = await postMeeting(joinBody({ url: "https://zoom.us/j/81234567" }), {
      token: owner.token,
      testEnv: withCapture(true),
    });
    expect(response.status).toBe(400);
    const body = await json<{ error: string; issues: { path: string; message: string }[] }>(response);
    expectEnvelope(body as unknown as Record<string, unknown>, "validation_error");
    expect(body.issues).toEqual([{ path: "url", message: MEET_URL_ERROR }]);
    expect(MEET_URL_ERROR).toBe(
      "Use a Google Meet link, such as https://meet.google.com/abc-defg-hij. Zoom and Teams links are not supported.",
    );
    expect(await countMeetings(env.DB, owner.userId)).toBe(0);
  });

  it("answers 503 capture_unavailable and writes nothing while capture is off", async () => {
    const owner = await actor();
    await seedWorkspace(owner);

    const response = await postMeeting(joinBody(), { token: owner.token, testEnv: withCapture(false) });
    expect(response.status).toBe(503);
    const body = await json<Record<string, unknown>>(response);
    expectEnvelope(body, "capture_unavailable");
    expect(await countMeetings(env.DB, owner.userId)).toBe(0);
  });

  it("rejects an unknown time zone, an over-cap duration, missing consent and a past schedule", async () => {
    const owner = await actor();
    await seedWorkspace(owner);

    const zone = await postMeeting(joinBody({ timezone: "Mars/Olympus" }), { token: owner.token, testEnv: withCapture(true) });
    expect(zone.status).toBe(400);
    const zoneBody = await json<{ issues: { path: string }[] }>(zone);
    expect(zoneBody.issues.map((issue) => issue.path)).toContain("timezone");

    const long = await postMeeting(joinBody({ durationMinutes: MAX_CAPTURE_MINUTES + 60 }), {
      token: owner.token,
      testEnv: withCapture(true),
    });
    expect(long.status).toBe(400);
    const longBody = await json<{ issues: { path: string }[] }>(long);
    expect(longBody.issues.map((issue) => issue.path)).toContain("durationMinutes");

    const consent = await postMeeting(joinBody({ consent: false }), { token: owner.token, testEnv: withCapture(true) });
    expect(consent.status).toBe(400);
    const consentBody = await json<{ issues: { path: string }[] }>(consent);
    expect(consentBody.issues.map((issue) => issue.path)).toContain("consent");

    const past = await postMeeting(
      joinBody({ when: "scheduled", startsAt: new Date(Date.now() - DAY).toISOString() }),
      { token: owner.token, testEnv: withCapture(true) },
    );
    expect(past.status).toBe(400);
    const pastBody = await json<{ issues: { path: string }[] }>(past);
    expect(pastBody.issues.map((issue) => issue.path)).toContain("startsAt");

    expect(await countMeetings(env.DB, owner.userId)).toBe(0);
  });
});

describe("POST /api/meetings", () => {
  it("creates one meeting for a join now request with the caller's workspace and consent", async () => {
    const owner = await actor();
    const workspaceId = await seedWorkspace(owner);
    const agentId = await seedAgent(owner, workspaceId);

    const request = joinBody();
    const response = await postMeeting(request, { token: owner.token, testEnv: withCapture(true) });
    expect(response.status).toBe(201);
    const body = await json<JoinResponse>(response);
    expect(body.duplicate).toBe(false);
    expect(body.meeting.title).toBe("Customer interview: Halvorsen Logistics");
    expect(body.meeting.status).toBe("joining");
    expect(body.meeting.access).toBe("private");
    // A joining meeting has no recorded duration yet; the row must not claim one.
    expect(body.meeting.durationSeconds).toBeNull();
    expect(await countMeetings(env.DB, owner.userId)).toBe(1);
    expect(await countMeetingOccurrences(env.DB, owner.userId)).toBe(0);

    const stored = await findMeeting(env.DB, owner.userId, body.meeting.id);
    expect(stored?.workspaceId).toBe(workspaceId);
    expect(stored?.agentId).toBe(agentId);
    expect(stored?.meetCode).toBe(normalizeMeetUrl(String(request.url))?.code);
  });

  it("creates one meeting and one occurrence for a scheduled join", async () => {
    const owner = await actor();
    const workspaceId = await seedWorkspace(owner);
    await seedAgent(owner, workspaceId);
    const startsAt = Date.now() + 3 * DAY;

    const response = await postMeeting(
      joinBody({ when: "scheduled", startsAt: new Date(startsAt).toISOString(), durationMinutes: 45 }),
      { token: owner.token, testEnv: withCapture(true) },
    );
    expect(response.status).toBe(201);
    const body = await json<JoinResponse>(response);
    expect(body.meeting.status).toBe("scheduled");
    expect(typeof body.occurrenceId).toBe("string");
    expect(await countMeetings(env.DB, owner.userId)).toBe(1);
    expect(await countMeetingOccurrences(env.DB, owner.userId)).toBe(1);

    const occurrence = await env.DB.prepare(
      "SELECT starts_at_utc, ends_at_utc, state, event_id FROM meeting_occurrences WHERE id = ? AND owner_id = ?",
    )
      .bind(body.occurrenceId!, owner.userId)
      .first<{ starts_at_utc: number; ends_at_utc: number; state: string; event_id: string }>();
    expect(occurrence?.starts_at_utc).toBe(startsAt);
    expect(occurrence?.ends_at_utc).toBe(startsAt + 45 * 60_000);
    expect(occurrence?.state).toBe("scheduled");
    expect(occurrence?.event_id).toBeTruthy();
  });

  it("links a duplicate active link to the meeting already in progress and writes no second row", async () => {
    const owner = await actor();
    await seedWorkspace(owner);

    const body = joinBody();
    const first = await postMeeting(body, { token: owner.token, testEnv: withCapture(true) });
    expect(first.status).toBe(201);
    const created = await json<JoinResponse>(first);

    const second = await postMeeting({ ...body, durationMinutes: 30 }, { token: owner.token, testEnv: withCapture(true) });
    expect(second.status).toBe(200);
    const duplicate = await json<JoinResponse>(second);
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.meeting.id).toBe(created.meeting.id);
    expect(await countMeetings(env.DB, owner.userId)).toBe(1);
  });

  it("explains the reset date when the monthly limit is used", async () => {
    const owner = await actor();
    const workspaceId = await seedWorkspace(owner);
    await createUsageReservation(env.DB, {
      ownerId: owner.userId,
      workspaceId,
      dispatchKey: "quota-captured-1",
      reservedSeconds: MONTH_LIMIT_SECONDS,
      state: "captured",
    });

    const response = await postMeeting(joinBody(), { token: owner.token, testEnv: withCapture(true) });
    expect(response.status).toBe(429);
    const body = await json<{
      error: string;
      message: string;
      limitSeconds: number;
      capturedSeconds: number;
      remainingSeconds: number;
      resetsAt: number;
    }>(response);
    expectEnvelope(body as unknown as Record<string, unknown>, "quota_exhausted");
    expect(body.limitSeconds).toBe(MONTH_LIMIT_SECONDS);
    expect(body.capturedSeconds).toBe(MONTH_LIMIT_SECONDS);
    expect(body.remainingSeconds).toBe(0);
    expect(body.resetsAt).toBe(nextMonthStart(Date.now()));
    expect(body.message).toMatch(/resets on \d{1,2} [A-Z][a-z]{2} \d{4}\./);
    expect(await countMeetings(env.DB, owner.userId)).toBe(0);
  });

  it("answers 409 without a workspace and does not reuse another user's meet code", async () => {
    const noWorkspace = await actor();
    const missing = await postMeeting(joinBody(), { token: noWorkspace.token, testEnv: withCapture(true) });
    expect(missing.status).toBe(409);
    expectEnvelope(await json<Record<string, unknown>>(missing), "no_workspace");

    const first = await actor();
    await seedWorkspace(first);
    const body = joinBody();
    const created = await postMeeting(body, { token: first.token, testEnv: withCapture(true) });
    expect(created.status).toBe(201);

    const second = await actor();
    await seedWorkspace(second);
    const conflict = await postMeeting(body, { token: second.token, testEnv: withCapture(true) });
    expect(conflict.status).toBe(409);
    const conflictBody = await json<Record<string, unknown>>(conflict);
    expectEnvelope(conflictBody, "meeting_conflict");
    expect(conflictBody.meetingId).toBeUndefined();
    expect(await countMeetings(env.DB, second.userId)).toBe(0);
  });
});

describe("GET /api/usage", () => {
  it("reads the live limits, the capture gate and the reset date", async () => {
    const owner = await actor();
    const workspaceId = await seedWorkspace(owner);
    await createUsageReservation(env.DB, {
      ownerId: owner.userId,
      workspaceId,
      dispatchKey: "usage-captured",
      reservedSeconds: 24_720,
      state: "captured",
    });
    await createUsageReservation(env.DB, {
      ownerId: owner.userId,
      workspaceId,
      dispatchKey: "usage-reserved",
      reservedSeconds: 3_000,
      state: "reserved",
    });

    const response = await call("/api/usage", {}, { token: owner.token, testEnv: withCapture(true) });
    expect(response.status).toBe(200);
    const body = await json<UsageResponse>(response);
    expect(body.capturedSeconds).toBe(24_720);
    expect(body.reservedSeconds).toBe(3_000);
    expect(body.remainingSeconds).toBe(MONTH_LIMIT_SECONDS - 27_720);
    expect(body.limitSeconds).toBe(MONTH_LIMIT_SECONDS);
    expect(body.concurrency).toBe(1);
    expect(body.durationCap).toBe(MAX_CAPTURE_MINUTES);
    expect(body.captureEnabled).toBe(true);
    expect(body.resetsAt).toBe(nextMonthStart(Date.now()));
    expect(body.consentVersion).toBe("draft-1");

    const off = await json<UsageResponse>(await call("/api/usage", {}, { token: owner.token, testEnv: withCapture(false) }));
    expect(off.captureEnabled).toBe(false);
  });
});

describe("the capture lifecycle", () => {
  it("allows only the transitions the domain defines", () => {
    const chain = ["scheduled", "joining", "waiting", "recording", "stopping", "processing", "ready"];
    for (let index = 0; index < chain.length - 1; index += 1) {
      expect(canTransition(chain[index]!, chain[index + 1]!)).toBe(true);
    }
    expect(canTransition("processing", "partial")).toBe(true);
    expect(canTransition("waiting", "auth_required")).toBe(true);
    expect(canTransition("recording", "failed")).toBe(true);

    expect(canTransition("recording", "scheduled")).toBe(false);
    expect(canTransition("waiting", "processing")).toBe(false);
    expect(canTransition("ready", "recording")).toBe(false);
    expect(canTransition("partial", "processing")).toBe(false);
    expect(canTransition("failed", "joining")).toBe(false);
    expect(canTransition("nonsense", "recording")).toBe(false);
    expect(new Set(CAPTURE_STATES).size).toBe(CAPTURE_STATES.length);
  });

  it("gates capture on the exact CAPTURE_ENABLED string", () => {
    expect(isCaptureEnabled({ CAPTURE_ENABLED: "true" })).toBe(true);
    expect(isCaptureEnabled({ CAPTURE_ENABLED: "false" })).toBe(false);
    expect(isCaptureEnabled({ CAPTURE_ENABLED: "TRUE" })).toBe(false);
    expect(isCaptureEnabled({ CAPTURE_ENABLED: "" })).toBe(false);
    expect(isCaptureEnabled({})).toBe(false);
  });
});

describe("the stored meeting row", () => {
  it("keeps an existing ready meeting's code so a later join is not silently merged", async () => {
    const owner = await actor();
    const workspaceId = await seedWorkspace(owner);
    const body = joinBody();
    const link = normalizeMeetUrl(String(body.url));
    expect(link).not.toBeNull();
    const existing = await createMeeting(env.DB, {
      ownerId: owner.userId,
      workspaceId,
      title: "Earlier meeting",
      meetUrl: link!.url,
      meetCode: link!.code,
      status: "ready",
      access: "private",
      durationMinutes: 30,
    });

    const response = await postMeeting(body, { token: owner.token, testEnv: withCapture(true) });
    expect(response.status).toBe(409);
    const existsBody = await json<{ error: string; meetingId?: string }>(response);
    expectEnvelope(existsBody as unknown as Record<string, unknown>, "meeting_exists");
    expect(existsBody.meetingId).toBe(existing.id);
    expect(await countMeetings(env.DB, owner.userId)).toBe(1);
  });
});
