// GET /api/meetings: the caller's meetings library, newest first, 25 rows a page with a count and
// the search, status and access filters. GET /api/meetings/:id is the detail shell ticket 019
// extends. Every read goes through the owner-scoped repository and can() at this boundary, so
// another user's row answers 404 and never lists. SQL stays in src/db/.
import { Hono } from "hono";
import {
  countMeetingPage,
  createMeeting,
  createMeetingEvent,
  createMeetingOccurrence,
  deleteMeetingEvent,
  deleteMeetingOccurrence,
  findAgentByUserId,
  findLatestMinutes,
  findMeeting,
  findMeetingByMeetCode,
  listMeetingPage,
  listWorkspaces,
  sumCapturedSeconds,
  sumReservedSeconds,
} from "../../db/index.js";
import {
  JOIN_WHEN,
  JoinRequestSchema,
  MEET_URL_ERROR,
  isValidTimeZone,
  normalizeMeetUrl,
  quotaMessage,
} from "../../schemas/join.js";
import {
  MEETINGS_MONTHLY_LIMIT_SECONDS,
  MEETINGS_PAGE_SIZE,
  MeetingsQuerySchema,
  decodeMeetingsCursor,
  encodeMeetingsCursor,
} from "../../schemas/meetings.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { MAX_CAPTURE_MINUTES, isCaptureEnabled, usageWindow } from "../coordinator/capture.js";
import { toMeetingRow } from "../dto.js";
import { ApiError, jsonResponse } from "../http.js";
import { log } from "../log.js";
import { requireCan } from "../policy.js";
import { parseBody, parseQuery } from "../validate.js";

export const meetingsRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const DAY = 86_400_000;
/** A pasted link within this horizon may be scheduled (PRD FR-A03). */
const MAX_SCHEDULE_DAYS = 90;
/** The states that mean the agent is still in (or entering) the room. */
const ACTIVE_LINK_STATES = new Set(["joining", "waiting", "recording", "stopping"]);

function validationError(path: string, message: string): ApiError {
  return new ApiError(400, "validation_error", "The request body is not valid.", {
    issues: [{ path, message }],
  });
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /unique constraint failed/i.test(error.message);
}

meetingsRoutes.get("/api/meetings", requireUser(), async (c) => {
  const user = c.get("user");
  const query = parseQuery(c.req.raw, MeetingsQuerySchema);

  let offset = 0;
  if (query.cursor) {
    const decoded = decodeMeetingsCursor(query.cursor);
    if (decoded === null) {
      throw new ApiError(400, "validation_error", "The query is not valid.", {
        issues: [{ path: "cursor", message: "The page cursor is not valid." }],
      });
    }
    offset = decoded;
  }

  const filters = { q: query.q, status: query.status, access: query.access };
  const rows = await listMeetingPage(c.env.DB, user.id, { ...filters, offset, limit: MEETINGS_PAGE_SIZE });
  const count = await countMeetingPage(c.env.DB, user.id, filters);
  const nextOffset = offset + rows.length;
  return jsonResponse({
    rows: rows.map(toMeetingRow),
    nextCursor: nextOffset < count ? encodeMeetingsCursor(nextOffset) : null,
    count,
  });
});

meetingsRoutes.post("/api/meetings", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "meeting.write", { ownerId: user.id });
  const body = await parseBody(c.req.raw, JoinRequestSchema);

  const link = normalizeMeetUrl(body.url);
  if (!link) throw validationError("url", MEET_URL_ERROR);
  if (!isValidTimeZone(body.timezone)) {
    throw validationError("timezone", "Choose a time zone such as Europe/London.");
  }
  if (!body.consent) throw validationError("consent", "Confirm that you may record this meeting.");
  const currentConsent = (c.env as Env & { CONSENT_VERSION?: string }).CONSENT_VERSION;
  if (currentConsent && body.consentVersion !== currentConsent) {
    throw validationError("consentVersion", "Approve the current recording disclosure.");
  }
  if (body.durationMinutes > MAX_CAPTURE_MINUTES) {
    throw validationError("durationMinutes", `Use ${MAX_CAPTURE_MINUTES} minutes or fewer.`);
  }

  const now = Date.now();
  let startsAt = now;
  if (body.when === "scheduled") {
    if (!body.startsAt) throw validationError("startsAt", "Choose when the agent should join.");
    const parsed = Date.parse(body.startsAt);
    if (!Number.isFinite(parsed)) throw validationError("startsAt", "Choose a valid date and time.");
    if (parsed <= now + 60_000) throw validationError("startsAt", "Choose a time in the future.");
    if (parsed > now + MAX_SCHEDULE_DAYS * DAY) {
      throw validationError("startsAt", `Schedule within ${MAX_SCHEDULE_DAYS} days.`);
    }
    startsAt = parsed;
  }

  // The honest gate: while capture is off nothing is written and the dialog says so before input.
  if (!isCaptureEnabled(c.env)) {
    throw new ApiError(
      503,
      "capture_unavailable",
      "Live capture is not open yet. Your agent cannot join meetings until the private pilot ends.",
    );
  }

  const db = c.env.DB;
  const workspaces = (await listWorkspaces(db, user.id)).filter((workspace) => workspace.deletedAt === null);
  const workspace = workspaces[0];
  if (!workspace) throw new ApiError(409, "no_workspace", "Create a workspace before joining a meeting.");
  const agent = await findAgentByUserId(db, user.id, user.id);

  const existing = await findMeetingByMeetCode(db, user.id, link.code);
  if (existing) {
    if (ACTIVE_LINK_STATES.has(existing.status)) {
      return jsonResponse({ meeting: toMeetingRow(existing), duplicate: true, occurrenceId: existing.occurrenceId });
    }
    throw new ApiError(409, "meeting_exists", "You already have a meeting for this link.", { meetingId: existing.id });
  }

  const [capturedSeconds, reservedSeconds] = await Promise.all([
    sumCapturedSeconds(db, user.id),
    sumReservedSeconds(db, user.id),
  ]);
  const limitSeconds = MEETINGS_MONTHLY_LIMIT_SECONDS;
  const remainingSeconds = Math.max(0, limitSeconds - capturedSeconds - reservedSeconds);
  const requiredSeconds = body.durationMinutes * 60;
  if (requiredSeconds > remainingSeconds) {
    const { resetsAt } = usageWindow(now);
    throw new ApiError(429, "quota_exhausted", quotaMessage(limitSeconds, resetsAt), {
      limitSeconds,
      capturedSeconds,
      reservedSeconds,
      remainingSeconds,
      resetsAt,
    });
  }

  const scheduled = body.when === JOIN_WHEN[1];
  if (scheduled && !agent) {
    throw new ApiError(409, "agent_required", "Set up your agent before scheduling a meeting.");
  }

  const title = body.title?.trim() || "Google Meet meeting";
  const endsAt = startsAt + requiredSeconds * 1000;
  let eventId: string | null = null;
  let occurrenceId: string | null = null;

  try {
    if (scheduled && agent) {
      const event = await createMeetingEvent(db, {
        ownerId: user.id,
        workspaceId: workspace.id,
        agentId: agent.id,
        calendarUid: `pasted-${link.code}-${startsAt}`,
        organizerEmail: null,
        source: "pasted",
        title,
        timezone: body.timezone,
        startsAtUtc: startsAt,
        endsAtUtc: endsAt,
        revision: 1,
      });
      const occurrence = await createMeetingOccurrence(db, {
        ownerId: user.id,
        workspaceId: workspace.id,
        eventId: event.id,
        agentId: agent.id,
        recurrenceKey: "single",
        startsAtUtc: startsAt,
        endsAtUtc: endsAt,
        state: "scheduled",
        revision: 1,
      });
      eventId = event.id;
      occurrenceId = occurrence.id;
    }

    const meeting = await createMeeting(db, {
      ownerId: user.id,
      workspaceId: workspace.id,
      agentId: agent?.id ?? null,
      eventId,
      occurrenceId,
      title,
      meetUrl: link.url,
      meetCode: link.code,
      status: scheduled ? "scheduled" : "joining",
      access: body.visibility,
      durationMinutes: body.durationMinutes,
      startsAt,
      endsAt,
    });

    log("info", "meeting_created", { meetingId: meeting.id, mode: body.when });
    return jsonResponse({ meeting: toMeetingRow(meeting), duplicate: false, occurrenceId }, 201);
  } catch (error) {
    if (occurrenceId) await deleteMeetingOccurrence(db, user.id, occurrenceId);
    if (eventId) await deleteMeetingEvent(db, user.id, eventId);
    if (isUniqueViolation(error)) {
      throw new ApiError(409, "meeting_conflict", "This link is already in use by another meeting.");
    }
    throw error;
  }
});

meetingsRoutes.get("/api/meetings/:id", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await findMeeting(c.env.DB, user.id, c.req.param("id"));
  if (!meeting) throw new ApiError(404, "not_found", "There is no meeting with this id.");
  requireCan(user, "meeting.read", { ownerId: meeting.ownerId });
  const minutes = await findLatestMinutes(c.env.DB, user.id, meeting.id);
  return jsonResponse({
    meeting: toMeetingRow(meeting),
    status: meeting.status,
    minutes: minutes ? { version: minutes.version, body: minutes.body, createdAt: minutes.createdAt } : null,
  });
});
