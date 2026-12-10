// GET /api/meetings: the caller's meetings library, newest first, 25 rows a page with a count and
// the search, status and access filters. GET /api/meetings/:id is the detail shell ticket 019
// extends. Every read goes through the owner-scoped repository and can() at this boundary, so
// another user's row answers 404 and never lists. SQL stays in src/db/.
import { Hono } from "hono";
import { countMeetingPage, findLatestMinutes, findMeeting, listMeetingPage } from "../../db/index.js";
import {
  MEETINGS_PAGE_SIZE,
  MeetingsQuerySchema,
  decodeMeetingsCursor,
  encodeMeetingsCursor,
} from "../../schemas/meetings.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { toMeetingRow } from "../dto.js";
import { ApiError, jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";
import { parseQuery } from "../validate.js";

export const meetingsRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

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
