// /api/scheduled and /api/scheduled/:id/cancel: the Scheduled page (S-20, FR-6). The list is the
// caller's own occurrences inside a 90-day window, normalized into the requested time zone and
// capped at 100 rows. Overlaps are resolved into a visible conflict instead of a silent late join;
// a missed occurrence says so. The cancel route fences on the revision the caller reviewed and gives
// the unused operational reservation back. SQL stays in src/db/.
import { Hono } from "hono";
import {
  cancelScheduledOccurrence,
  countScheduledOccurrences,
  findScheduledOccurrence,
  listScheduledOccurrences,
  releaseUsageReservations,
  type ScheduledOccurrence,
} from "../../db/index.js";
import {
  SCHEDULED_MAX_ROWS,
  SCHEDULED_PAGE_SIZE,
  SCHEDULED_WINDOW_MS,
  ScheduledCancelSchema,
  ScheduledQuerySchema,
  dayKey,
  dayLabel,
  decodeScheduledCursor,
  encodeScheduledCursor,
  isValidScheduledTimeZone,
  timeZoneLabel,
  type ScheduledOccurrenceDto,
  type ScheduledState,
} from "../../schemas/scheduled.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { personName } from "../dto.js";
import { ApiError, jsonResponse } from "../http.js";
import { log } from "../log.js";
import { requireCan } from "../policy.js";
import { parseBody, parseQuery } from "../validate.js";

export const scheduledRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const DAY = 24 * 60 * 60_000;
const CONFLICT_STATES = new Set(["scheduled", "rescheduled", "conflict"]);

function validationError(path: string, message: string): ApiError {
  return new ApiError(400, "validation_error", "The query is not valid.", {
    issues: [{ path, message }],
  });
}

/** An ISO instant or epoch milliseconds; null for a value this build cannot read. */
function instant(value: string): number | null {
  if (/^\d{10,}$/.test(value)) {
    const ms = Number(value);
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

interface Overlap {
  ids: string[];
  startsAtUtc: number;
  endsAtUtc: number;
}

/** The overlap each occurrence is part of, computed once for the whole window. */
function overlaps(rows: ScheduledOccurrence[]): Map<string, Overlap> {
  const result = new Map<string, Overlap>();
  const open = rows.filter((row) => row.cancelledAt === null && row.state !== "cancelled" && CONFLICT_STATES.has(row.state));
  for (const row of open) {
    const group = open.filter((other) => other.id !== row.id && other.startsAtUtc < row.endsAtUtc && row.startsAtUtc < other.endsAtUtc);
    if (group.length === 0) continue;
    const members = [row, ...group];
    result.set(row.id, {
      ids: group.map((other) => other.id),
      startsAtUtc: Math.max(...members.map((member) => member.startsAtUtc)),
      endsAtUtc: Math.min(...members.map((member) => member.endsAtUtc)),
    });
  }
  return result;
}

const MISSED_REASON = "The start passed before the agent could join, so it did not attend late.";

/** Authority that no longer holds: the occurrence cannot run until the owner fixes it. */
function blockedReason(row: ScheduledOccurrence, consentVersion: string | null): string | null {
  if (row.eventCancelledAt !== null) return "The organizer cancelled this meeting.";
  if (row.agentStatus !== null && row.agentStatus !== "ready") return "Your agent is suspended, so it joins nothing.";
  if (row.workspaceDeletedAt !== null) return "The workspace was deleted, so the occurrence cannot run.";
  if (row.consentVersion !== null && consentVersion !== null && row.consentVersion !== consentVersion) {
    return "The recording disclosure changed. Approve the new version before the agent joins.";
  }
  if (row.blockedReason) return row.blockedReason;
  if (row.state === "blocked") return "This occurrence is on hold. Check the Inbox or your agent.";
  return null;
}

function stateOf(row: ScheduledOccurrence, blocked: string | null, overlap: Overlap | undefined, now: number): ScheduledState {
  if (row.state === "cancelled" || row.cancelledAt !== null) return "cancelled";
  if (blocked !== null) return "blocked";
  if (row.state === "missed" || now >= row.endsAtUtc) return "missed";
  if (overlap) return "conflict";
  if (row.state === "rescheduled") return "rescheduled";
  return "scheduled";
}

function toDto(
  row: ScheduledOccurrence,
  overlap: Overlap | undefined,
  timeZone: string,
  consentVersion: string | null,
  now: number,
): ScheduledOccurrenceDto {
  const blocked = blockedReason(row, consentVersion);
  const state = stateOf(row, blocked, overlap, now);
  return {
    id: row.id,
    eventId: row.eventId,
    workspaceId: row.workspaceId,
    workspaceName: row.workspaceName,
    agentId: row.agentId,
    title: row.title,
    state,
    rawState: row.state,
    source: row.source,
    timezone: row.eventTimezone,
    startsAtUtc: row.startsAtUtc,
    endsAtUtc: row.endsAtUtc,
    dayKey: dayKey(row.startsAtUtc, timeZone),
    dayLabel: dayLabel(row.startsAtUtc, timeZone),
    organizerEmail: row.organizerEmail,
    organizerName: row.organizerEmail ? (personName(row.organizerEmail) ?? row.organizerEmail) : null,
    recurrenceRule: row.recurrenceRule,
    meetUrl: row.meetUrl,
    conflictWith: overlap?.ids ?? [],
    conflictStartsAtUtc: overlap?.startsAtUtc ?? null,
    conflictEndsAtUtc: overlap?.endsAtUtc ?? null,
    blockedReason: blocked ?? (state === "missed" ? MISSED_REASON : null),
    cancelledAt: row.cancelledAt,
    cancelledBy: row.cancelledBy,
    revision: row.revision,
  };
}

scheduledRoutes.get("/api/scheduled", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "schedule.write", { ownerId: user.id });
  const query = parseQuery(c.req.raw, ScheduledQuerySchema);
  const now = Date.now();

  const timeZone = query.timeZone ?? "UTC";
  if (!isValidScheduledTimeZone(timeZone)) {
    throw validationError("timeZone", "Choose a time zone such as Europe/London.");
  }

  let from = now - 31 * DAY;
  if (query.from !== undefined) {
    const parsed = instant(query.from);
    if (parsed === null) throw validationError("from", "Send the window start as an ISO time.");
    from = parsed;
  }
  let to = from + SCHEDULED_WINDOW_MS;
  if (query.to !== undefined) {
    const parsed = instant(query.to);
    if (parsed === null) throw validationError("to", "Send the window end as an ISO time.");
    to = parsed;
  }
  if (to <= from) throw validationError("to", "The window must end after it starts.");
  if (to - from > SCHEDULED_WINDOW_MS) {
    throw validationError("to", "The schedule covers at most 90 days; ask for a smaller window.");
  }

  let offset = 0;
  if (query.cursor) {
    const decoded = decodeScheduledCursor(query.cursor);
    if (decoded === null) throw validationError("cursor", "The page cursor is not valid.");
    offset = decoded;
  }

  const [rows, total] = await Promise.all([
    listScheduledOccurrences(c.env.DB, user.id, from, to, SCHEDULED_MAX_ROWS, offset),
    countScheduledOccurrences(c.env.DB, user.id, from, to),
  ]);
  const consentVersion = (c.env as Env & { CONSENT_VERSION?: string }).CONSENT_VERSION ?? null;
  const found = overlaps(rows);
  const count = Math.min(total, SCHEDULED_MAX_ROWS);
  const nextOffset = offset + rows.length;

  return jsonResponse({
    rows: rows.map((row) => toDto(row, found.get(row.id), timeZone, consentVersion, now)),
    nextCursor: nextOffset < count ? encodeScheduledCursor(nextOffset) : null,
    count,
    timeZone,
    timeZoneLabel: timeZoneLabel(timeZone, now),
    windowStart: from,
    windowEnd: to,
    pageSize: SCHEDULED_PAGE_SIZE,
    maxRows: SCHEDULED_MAX_ROWS,
  });
});

scheduledRoutes.post("/api/scheduled/:id/cancel", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "schedule.write", { ownerId: user.id });
  const id = c.req.param("id");
  const body = await parseBody(c.req.raw, ScheduledCancelSchema);

  const occurrence = await findScheduledOccurrence(c.env.DB, user.id, id);
  if (!occurrence) throw new ApiError(404, "not_found", "There is no occurrence with this id.");
  requireCan(user, "schedule.write", { ownerId: occurrence.ownerId });

  if (occurrence.state === "cancelled" || occurrence.cancelledAt !== null) {
    throw new ApiError(409, "conflict", "This occurrence is already cancelled.");
  }
  if (body.revision !== undefined && body.revision !== occurrence.revision) {
    throw new ApiError(409, "conflict", "This occurrence changed. Reload the schedule and try again.", {
      current: toDto(occurrence, undefined, occurrence.eventTimezone, null, Date.now()),
    });
  }

  const now = Date.now();
  const cancelled = await cancelScheduledOccurrence(c.env.DB, user.id, id, occurrence.revision, user.email, now);
  if (!cancelled) {
    throw new ApiError(409, "conflict", "This occurrence changed. Reload the schedule and try again.");
  }
  const dispatchKey = occurrence.dispatchKey ?? `${occurrence.id}:${occurrence.revision}`;
  await releaseUsageReservations(c.env.DB, user.id, dispatchKey, occurrence.id, now);
  log("info", "occurrence_cancelled", { occurrenceId: occurrence.id });

  return c.body(null, 204);
});
