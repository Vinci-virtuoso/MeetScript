// The home overview and the meetings library: GET /api/home answers the continue card, the recent
// minutes, the open actions, the next occurrence and the usage line from the caller's own ledger;
// GET /api/meetings pages the caller's meetings newest first, 25 a page with a count, and honours
// the search, status and access filters; another user's rows are never listed and another user's
// meeting answers 404.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createActionItem,
  createInboundMessage,
  createMeeting,
  createMeetingEvent,
  createMeetingOccurrence,
  createMinutes,
  createUsageReservation,
  createWorkspace,
  findOrCreateUser,
} from "../../src/db/index.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const DAY = 86_400_000;
const NOW = Date.now();
const LIMIT_SECONDS = 120_000;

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

interface Actor {
  token: string;
  email: string;
  userId: string;
}

let counter = 0;

async function actor(): Promise<Actor> {
  counter += 1;
  const email = `home-${counter}-${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  return { token, email, userId: user.id };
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
  recentMeetings: { id: string; title: string; occurredAt: number; durationSeconds: number | null; access: string | null; status: string }[];
  openActions: { id: string; title: string; ownerName: string | null; dueAt: number | null; meetingId: string; seconds: number }[];
  nextOccurrence: { id: string; title: string; startsAt: number; timeZone?: string } | null;
  pendingInvitations?: { id: string; fromName: string; summary: string; receivedAt: number }[];
  usage: { capturedSeconds: number; limitSeconds: number };
}

interface MeetingsBody {
  rows: { id: string; title: string; occurredAt: number; durationSeconds: number | null; access: string | null; status: string }[];
  nextCursor: string | null;
  count: number;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("authentication on the home and meetings routes", () => {
  it("answers 401 without a token and writes nothing", async () => {
    const owner = await actor();
    for (const path of ["/api/home", "/api/meetings", "/api/meetings/anything"]) {
      const response = await call(path);
      expect(response.status).toBe(401);
      expectEnvelope(await json<Record<string, unknown>>(response), "unauthorized");
    }
    const meetings = await json<MeetingsBody>(await call("/api/meetings", {}, { token: owner.token }));
    expect(meetings.count).toBe(0);
  });
});

describe("GET /api/home", () => {
  it("answers the continue card, recent minutes, open actions, next occurrence and usage from the ledger", async () => {
    const owner = await actor();
    const workspace = await createWorkspace(env.DB, {
      ownerId: owner.userId,
      name: "Product team",
      consentVersion: "draft-1",
      privacyAudioDays: 30,
      privacyContentDays: 90,
      disclosureVersion: "draft-1",
    });
    const startsAt = NOW - 2 * DAY;
    const meeting = await createMeeting(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      title: "Product design review",
      meetUrl: "https://meet.google.com/abc-defg-hij",
      status: "ready",
      access: "private",
      durationMinutes: 32,
      startsAt,
      endsAt: startsAt + 32 * 60_000,
    });
    await createMinutes(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      meetingId: meeting.id,
      version: 1,
      transcriptVersion: 1,
      body: JSON.stringify({
        summary: "The recording controls stay at the top of the meeting.",
        lines: [
          { kind: "Decision", text: "Keep recording controls at the top of the meeting.", seconds: 204 },
          { kind: "Action", text: "Share the updated prototype.", seconds: 221 },
        ],
      }),
    });

    const assignee = await findOrCreateUser(env.DB, "maya.okafor@example.com");
    await createActionItem(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      meetingId: meeting.id,
      title: "Test evidence links with five participants",
      assigneeId: assignee.user.id,
      dueDate: NOW + 2 * DAY,
      status: "open",
      revision: 1,
    });
    await createActionItem(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      meetingId: meeting.id,
      title: "This action is already done",
      status: "done",
      revision: 1,
    });

    const event = await createMeetingEvent(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      agentId: "agent-1",
      calendarUid: `calendar-${owner.userId}`,
      organizerEmail: "priya.raman@example.com",
      source: "calendar",
      title: "Design crit: onboarding flow v3",
      timezone: "Europe/London",
      startsAtUtc: NOW + 3 * 3_600_000,
      endsAtUtc: NOW + 4 * 3_600_000,
      revision: 1,
    });
    const occurrence = await createMeetingOccurrence(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      eventId: event.id,
      agentId: "agent-1",
      recurrenceKey: "single",
      startsAtUtc: NOW + 3 * 3_600_000,
      endsAtUtc: NOW + 4 * 3_600_000,
      state: "scheduled",
      revision: 1,
    });
    await createInboundMessage(env.DB, {
      ownerId: owner.userId,
      agentId: "agent-1",
      fingerprint: `fingerprint-${owner.userId}`,
      receivedAt: NOW - 5 * 60_000,
      fromAddress: "priya.raman@example.com",
      subject: "Design crit: onboarding flow v3 - today 14:00",
      parseState: "pending",
    });
    await createUsageReservation(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      dispatchKey: "captured-1",
      reservedSeconds: 24_720,
      state: "captured",
    });
    await createUsageReservation(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      dispatchKey: "reserved-1",
      reservedSeconds: 3_000,
      state: "reserved",
    });

    const body = await json<HomeBody>(await call("/api/home", {}, { token: owner.token }));
    expect(body.firstRun).toBe(false);
    expect(body.continueCard).not.toBeNull();
    expect(body.continueCard!.meetingId).toBe(meeting.id);
    expect(body.continueCard!.title).toBe("Product design review");
    expect(body.continueCard!.status).toBe("ready");
    expect(body.continueCard!.occurredAt).toBe(startsAt);
    expect(body.continueCard!.durationSeconds).toBe(1920);
    expect(body.continueCard!.access).toBe("private");
    expect(body.continueCard!.lines).toEqual([
      { kind: "Decision", text: "Keep recording controls at the top of the meeting.", seconds: 204 },
      { kind: "Action", text: "Share the updated prototype.", seconds: 221 },
    ]);

    expect(body.recentMeetings.map((row) => row.title)).toEqual(["Product design review"]);
    expect(body.recentMeetings[0]!.durationSeconds).toBe(1920);

    expect(body.openActions).toHaveLength(1);
    expect(body.openActions[0]!.title).toBe("Test evidence links with five participants");
    expect(body.openActions[0]!.ownerName).toBe("Maya Okafor");
    expect(body.openActions[0]!.meetingId).toBe(meeting.id);

    expect(body.nextOccurrence).toEqual({ id: occurrence.id, title: "Design crit: onboarding flow v3", startsAt: NOW + 3 * 3_600_000, timeZone: "Europe/London" });

    expect(body.pendingInvitations).toHaveLength(1);
    expect(body.pendingInvitations![0]!.fromName).toBe("Priya Raman");
    expect(body.pendingInvitations![0]!.summary).toBe("Design crit: onboarding flow v3 - today 14:00");

    expect(body.usage).toEqual({ capturedSeconds: 24_720, limitSeconds: LIMIT_SECONDS });
  });

  it("answers the first-run payload for a user with no meetings", async () => {
    const owner = await actor();
    const body = await json<HomeBody>(await call("/api/home", {}, { token: owner.token }));
    expect(body.firstRun).toBe(true);
    expect(body.continueCard).toBeNull();
    expect(body.recentMeetings).toEqual([]);
    expect(body.openActions).toEqual([]);
    expect(body.nextOccurrence).toBeNull();
    expect(body.usage).toEqual({ capturedSeconds: 0, limitSeconds: LIMIT_SECONDS });
  });

  it("never shows another user's meeting in the recent minutes", async () => {
    const first = await actor();
    const second = await actor();
    const workspace = await createWorkspace(env.DB, {
      ownerId: first.userId,
      name: "First",
      privacyAudioDays: 30,
      privacyContentDays: 90,
    });
    await createMeeting(env.DB, {
      ownerId: first.userId,
      workspaceId: workspace.id,
      title: "Only the first user's meeting",
      meetUrl: "https://meet.google.com/abc-defg-hij",
      status: "ready",
      access: "private",
      durationMinutes: 20,
      startsAt: NOW - DAY,
    });

    const mine = await json<HomeBody>(await call("/api/home", {}, { token: first.token }));
    expect(mine.recentMeetings.map((row) => row.title)).toEqual(["Only the first user's meeting"]);

    const theirs = await json<HomeBody>(await call("/api/home", {}, { token: second.token }));
    expect(theirs.firstRun).toBe(true);
    expect(theirs.recentMeetings).toEqual([]);
  });
});

describe("GET /api/meetings", () => {
  async function seedMeetings(owner: Actor, count: number): Promise<string> {
    const workspace = await createWorkspace(env.DB, {
      ownerId: owner.userId,
      name: "Library",
      privacyAudioDays: 30,
      privacyContentDays: 90,
    });
    const base = NOW - 200 * DAY;
    for (let index = 1; index <= count; index += 1) {
      const status = index % 5 === 0 ? "failed" : "ready";
      const access = index % 3 === 0 ? "workspace" : "private";
      const meeting = await createMeeting(env.DB, {
        ownerId: owner.userId,
        workspaceId: workspace.id,
        title: `Meeting ${String(index).padStart(2, "0")}`,
        meetUrl: `https://meet.google.com/abc-defg-${String(index).padStart(3, "0")}`,
        status,
        access,
        durationMinutes: 30,
        startsAt: base + index * DAY,
      });
      await env.DB.prepare("UPDATE meetings SET created_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
        .bind(base + index * 1000, base + index * 1000, meeting.id, owner.userId)
        .run();
    }
    return workspace.id;
  }

  it("pages the caller's meetings newest first, 25 rows a page with a count", async () => {
    const owner = await actor();
    await seedMeetings(owner, 30);

    const first = await call("/api/meetings", {}, { token: owner.token });
    expect(first.status).toBe(200);
    const firstPage = await json<MeetingsBody>(first);
    expect(firstPage.count).toBe(30);
    expect(firstPage.rows).toHaveLength(25);
    expect(firstPage.rows[0]!.title).toBe("Meeting 30");
    expect(firstPage.rows[24]!.title).toBe("Meeting 06");
    expect(firstPage.rows[0]!.occurredAt).toBe(NOW - 170 * DAY);
    // Meeting 30 is one of the failed rows, so it shows no recorded duration; Meeting 29 is ready.
    expect(firstPage.rows[0]!.durationSeconds).toBeNull();
    expect(firstPage.rows[1]!.durationSeconds).toBe(1800);
    expect(typeof firstPage.nextCursor).toBe("string");

    const second = await call(`/api/meetings?cursor=${encodeURIComponent(firstPage.nextCursor!)}`, {}, { token: owner.token });
    expect(second.status).toBe(200);
    const secondPage = await json<MeetingsBody>(second);
    expect(secondPage.count).toBe(30);
    expect(secondPage.rows).toHaveLength(5);
    expect(secondPage.rows.map((row) => row.title)).toEqual(["Meeting 05", "Meeting 04", "Meeting 03", "Meeting 02", "Meeting 01"]);
    expect(secondPage.nextCursor).toBeNull();
  });

  it("filters by search text, status and access and counts only the matches", async () => {
    const owner = await actor();
    const workspace = await seedMeetings(owner, 10);
    await createMeeting(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace,
      title: "Quarterly planning with the Lisbon field team",
      meetUrl: "https://meet.google.com/abc-defg-hij",
      status: "partial",
      access: "private",
      durationMinutes: 114,
      startsAt: NOW - DAY,
    });

    const byWord = await json<MeetingsBody>(await call("/api/meetings?q=Quarterly", {}, { token: owner.token }));
    expect(byWord.count).toBe(1);
    expect(byWord.rows[0]!.title).toBe("Quarterly planning with the Lisbon field team");
    expect(byWord.rows[0]!.status).toBe("partial");
    expect(byWord.rows[0]!.access).toBe("private");

    const byStatus = await json<MeetingsBody>(await call("/api/meetings?status=failed", {}, { token: owner.token }));
    expect(byStatus.count).toBe(2);
    expect(byStatus.rows.every((row) => row.status === "failed")).toBe(true);

    const byAccess = await json<MeetingsBody>(await call("/api/meetings?access=workspace", {}, { token: owner.token }));
    expect(byAccess.count).toBe(3);
    expect(byAccess.rows.every((row) => row.access === "workspace")).toBe(true);

    const none = await json<MeetingsBody>(await call("/api/meetings?q=Halvorsen&status=failed", {}, { token: owner.token }));
    expect(none.count).toBe(0);
    expect(none.rows).toEqual([]);
    expect(none.nextCursor).toBeNull();
  });

  it("lists only the caller's rows and answers 404 for another user's meeting", async () => {
    const first = await actor();
    const second = await actor();
    const workspace = await seedMeetings(first, 3);
    const other = await createMeeting(env.DB, {
      ownerId: first.userId,
      workspaceId: workspace,
      title: "Private to the first user",
      meetUrl: "https://meet.google.com/xyz-xyzw-xyz",
      status: "ready",
      access: "private",
      durationMinutes: 15,
      startsAt: NOW - DAY,
    });

    const theirs = await json<MeetingsBody>(await call("/api/meetings", {}, { token: second.token }));
    expect(theirs.rows).toEqual([]);
    expect(theirs.count).toBe(0);

    const denied = await call(`/api/meetings/${other.id}`, {}, { token: second.token });
    expect(denied.status).toBe(404);
    expectEnvelope(await json<Record<string, unknown>>(denied), "not_found");

    const allowed = await call(`/api/meetings/${other.id}`, {}, { token: first.token });
    expect(allowed.status).toBe(200);
    const detail = await json<{ meeting: { id: string; title: string }; status: string; minutes: unknown }>(allowed);
    expect(detail.meeting.id).toBe(other.id);
    expect(detail.meeting.title).toBe("Private to the first user");
    expect(detail.status).toBe("ready");
    expect(detail.minutes).toBeNull();
  });

  it("rejects an unknown status and a malformed cursor with the failing field path", async () => {
    const owner = await actor();

    const status = await call("/api/meetings?status=bogus", {}, { token: owner.token });
    expect(status.status).toBe(400);
    const statusBody = await json<{ error: string; issues: { path: string }[] }>(status);
    expectEnvelope(statusBody as unknown as Record<string, unknown>, "validation_error");
    expect(statusBody.issues.map((issue) => issue.path)).toContain("status");

    const cursor = await call("/api/meetings?cursor=not-a-cursor", {}, { token: owner.token });
    expect(cursor.status).toBe(400);
    const cursorBody = await json<{ error: string; issues: { path: string }[] }>(cursor);
    expectEnvelope(cursorBody as unknown as Record<string, unknown>, "validation_error");
    expect(cursorBody.issues.map((issue) => issue.path)).toContain("cursor");
  });
});
