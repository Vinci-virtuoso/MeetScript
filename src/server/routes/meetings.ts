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
  deleteMeeting,
  deleteMeetingEvent,
  deleteMeetingOccurrence,
  findAgentByUserId,
  findCaptureSessionByMeeting,
  findLatestMinutes,
  findLatestRecapVersion,
  findLatestTranscript,
  findMeeting,
  findMeetingByMeetCode,
  findTranscriptVersion,
  findWorkspace,
  listActionItemsForMeeting,
  listChunks,
  listMeetingPage,
  listRecapDeliveriesForMeeting,
  listSegments,
  listWorkspaces,
  sumCapturedSeconds,
  sumReservedSeconds,
  updateMeeting,
  updateRecapDelivery,
} from "../../db/index.js";
import { RecapResendSchema, StopRequestSchema, TranscriptQuerySchema } from "../../schemas/meeting-detail.js";
import type { DeliveryQueueMessage } from "../workflows/recap.js";
import {
  buildCapture,
  parseMinutesBody,
  segmentAt,
  toMeetingAction,
  toMeetingAudio,
  toMeetingMinutes,
  toPartial,
  toRecapDelivery,
  toTranscriptDto,
  toTranscriptSegments,
} from "../meeting-detail.js";
import { canTransition } from "../coordinator/capture.js";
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
import type { User } from "../../db/users.js";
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
        eventRevision: event.revision,
        consentVersion: body.consentVersion,
        meetUrl: link.url,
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

/** The meeting of one of the caller's rows, or a 404 that never confirms another user's id. */
async function ownedMeeting(c: { env: Env; get: (key: "user") => User }, id: string) {
  const user = c.get("user");
  const meeting = await findMeeting(c.env.DB, user.id, id);
  if (!meeting) throw new ApiError(404, "not_found", "There is no meeting with this id.");
  requireCan(user, "meeting.read", { ownerId: meeting.ownerId });
  // A tombstoned workspace fences every meeting read at once, even before its rows are removed.
  const workspace = await findWorkspace(c.env.DB, user.id, meeting.workspaceId);
  if (!workspace || workspace.deletedAt !== null) {
    throw new ApiError(404, "not_found", "There is no meeting with this id.");
  }
  return meeting;
}

meetingsRoutes.get("/api/meetings/:id", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await ownedMeeting(c, c.req.param("id"));
  const db = c.env.DB;

  const minutes = await findLatestMinutes(db, user.id, meeting.id);
  const transcript = minutes
    ? await findTranscriptVersion(db, user.id, meeting.id, minutes.transcriptVersion)
    : await findLatestTranscript(db, user.id, meeting.id);
  const segments = transcript ? await listSegments(db, user.id, meeting.id, transcript.version) : [];
  const body = minutes ? toMeetingMinutes(minutes, segments) : null;
  const base = body?.body ?? null;

  const actions = await listActionItemsForMeeting(db, user.id, meeting.id);
  const workspace = await findWorkspace(db, user.id, meeting.workspaceId);
  const chunks = await listChunks(db, user.id, meeting.id);
  const session = await findCaptureSessionByMeeting(db, user.id, meeting.id);
  const deliveries = await listRecapDeliveriesForMeeting(db, user.id, meeting.id);

  return jsonResponse({
    meeting: toMeetingRow(meeting),
    status: meeting.status,
    minutes: body,
    actions: actions.map((action) => toMeetingAction(action, base ?? { summary: "", sections: [] })),
    audio: toMeetingAudio(meeting, workspace, chunks, user.id),
    capture: buildCapture(meeting, session, chunks, Boolean(transcript), Boolean(minutes), deliveries.length),
    partial: toPartial(meeting, chunks),
  });
});

meetingsRoutes.delete("/api/meetings/:id", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await ownedMeeting(c, c.req.param("id"));
  requireCan(user, "meeting.delete", { ownerId: meeting.ownerId });
  await deleteMeeting(c.env.DB, user.id, meeting.id);
  log("info", "meeting_deleted", { meetingId: meeting.id });
  return c.body(null, 204);
});

meetingsRoutes.get("/api/meetings/:id/transcript", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await ownedMeeting(c, c.req.param("id"));
  const query = parseQuery(c.req.raw, TranscriptQuerySchema);

  const transcript = query.version
    ? await findTranscriptVersion(c.env.DB, user.id, meeting.id, query.version)
    : await findLatestTranscript(c.env.DB, user.id, meeting.id);
  if (!transcript) throw new ApiError(404, "not_found", "This meeting has no transcript.");

  const segments = await listSegments(c.env.DB, user.id, meeting.id, transcript.version);
  const cited = query.segment === undefined ? null : segmentAt(segments, query.segment);
  return jsonResponse({
    transcript: toTranscriptDto(transcript),
    segments: toTranscriptSegments(segments),
    highlight: cited ? { segmentId: cited.id, startsMs: cited.startsMs } : null,
  });
});

async function recapPayload(db: D1Database, ownerId: string, meetingId: string) {
  const [recap, deliveries] = await Promise.all([
    findLatestRecapVersion(db, ownerId, meetingId),
    listRecapDeliveriesForMeeting(db, ownerId, meetingId),
  ]);
  return {
    recap: recap ? { version: recap.version, recipientListVersion: null } : null,
    deliveries: deliveries.map(toRecapDelivery),
  };
}

meetingsRoutes.get("/api/meetings/:id/recaps", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await ownedMeeting(c, c.req.param("id"));
  return jsonResponse(await recapPayload(c.env.DB, user.id, meeting.id));
});

meetingsRoutes.post("/api/meetings/:id/recaps", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await ownedMeeting(c, c.req.param("id"));
  requireCan(user, "meeting.write", { ownerId: meeting.ownerId });
  await parseBody(c.req.raw, RecapResendSchema);

  const deliveries = await listRecapDeliveriesForMeeting(c.env.DB, user.id, meeting.id);
  const failed = deliveries.filter((delivery) => delivery.status === "failed");
  if (failed.length === 0) {
    throw new ApiError(409, "nothing_to_retry", "Every recipient send is already queued or delivered.");
  }
  const now = Date.now();
  const queue = (c.env as Env & { DELIVERY_QUEUE?: { send(message: DeliveryQueueMessage): Promise<void> } }).DELIVERY_QUEUE;
  for (const delivery of failed) {
    const queued = await updateRecapDelivery(c.env.DB, user.id, delivery.id, { status: "queued", availableAt: now });
    if (queue && queued) {
      // The consumer sends with the row's unchanged send_intent_id, so the provider delivers once.
      try {
        await queue.send({
          deliveryId: queued.id,
          ownerId: user.id,
          meetingId: queued.meetingId,
          recapVersion: queued.recapVersion,
          recipientEmail: queued.recipientEmail,
          sendIntentId: queued.sendIntentId,
        });
      } catch (error) {
        log("error", "delivery_enqueue_failed", { reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" });
      }
    }
  }
  log("info", "recap_retried", { meetingId: meeting.id, count: failed.length });
  return jsonResponse(await recapPayload(c.env.DB, user.id, meeting.id));
});

meetingsRoutes.post("/api/meetings/:id/stop", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await ownedMeeting(c, c.req.param("id"));
  requireCan(user, "meeting.write", { ownerId: meeting.ownerId });
  await parseBody(c.req.raw, StopRequestSchema);
  if (meeting.status !== "recording" || !canTransition(meeting.status, "stopping")) {
    throw new ApiError(409, "not_recording", "This meeting is not recording, so there is nothing to stop.");
  }
  const updated = await updateMeeting(c.env.DB, user.id, meeting.id, { status: "stopping" });
  log("info", "capture_stopping", { meetingId: meeting.id });
  return jsonResponse({ meeting: toMeetingRow(updated ?? meeting), status: "stopping" });
});

meetingsRoutes.get("/api/meetings/:id/audio", requireUser(), async (c) => {
  const user = c.get("user");
  const meeting = await ownedMeeting(c, c.req.param("id"));
  const chunks = await listChunks(c.env.DB, user.id, meeting.id);
  const workspace = await findWorkspace(c.env.DB, user.id, meeting.workspaceId);
  const audio = toMeetingAudio(meeting, workspace, chunks, user.id);
  if (audio.state === "none") {
    throw new ApiError(404, "audio_unavailable", "This meeting has no audio.");
  }
  if (audio.state === "expired") {
    throw new ApiError(410, "audio_expired", "The audio expired under retention. The transcript stays.");
  }
  // The capture lane is gated (CAPTURE_ENABLED=false): no audio object exists to stream yet.
  throw new ApiError(409, "audio_unavailable", "Recording playback is not open in this build. The transcript stays.");
});
