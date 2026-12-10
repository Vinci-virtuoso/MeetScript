// GET /api/actions and PATCH /api/actions/:id: the Actions page (S-17). The list is the caller's
// own rows filtered by status and assignee scope, enriched with the owner's name, the meeting title
// and the source offset the minutes gave the action. Every edit carries a revision: a newer row
// answers 409 conflict with both versions, so nothing is silently overwritten. SQL stays in
// src/db/actions.ts; this module only validates, authorizes and shapes the response.
import { Hono } from "hono";
import {
  countActions,
  findLatestMinutes,
  findMeeting,
  findUserById,
  listActions,
  updateAction,
  type ActionItem,
} from "../../db/index.js";
import {
  ACTIONS_PAGE_SIZE,
  ActionPatchSchema,
  ActionsQuerySchema,
  decodeActionsCursor,
  encodeActionsCursor,
  type ActionRow,
  type ActionStatus,
} from "../../schemas/actions.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { personName } from "../dto.js";
import { ApiError, jsonResponse } from "../http.js";
import { actionSeconds, parseMinutesBody } from "../meeting-detail.js";
import { requireCan } from "../policy.js";
import { parseBody, parseQuery } from "../validate.js";

export const actionsRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

interface Presenter {
  db: D1Database;
  ownerId: string;
  meetings: Map<string, string | null>;
  minutes: Map<string, ReturnType<typeof parseMinutesBody> | null>;
  users: Map<string, string | null>;
}

function presenter(db: D1Database, ownerId: string): Presenter {
  return { db, ownerId, meetings: new Map(), minutes: new Map(), users: new Map() };
}

async function meetingTitle(state: Presenter, meetingId: string): Promise<string> {
  if (!state.meetings.has(meetingId)) {
    const meeting = await findMeeting(state.db, state.ownerId, meetingId);
    state.meetings.set(meetingId, meeting?.title ?? null);
  }
  return state.meetings.get(meetingId) ?? "Unknown meeting";
}

async function ownerName(state: Presenter, ownerId: string | null): Promise<string | null> {
  if (!ownerId) return null;
  if (!state.users.has(ownerId)) {
    const user = await findUserById(state.db, ownerId);
    state.users.set(ownerId, user ? (personName(user.email) ?? user.email) : null);
  }
  return state.users.get(ownerId) ?? null;
}

async function sourceSeconds(state: Presenter, action: ActionItem): Promise<number | null> {
  if (!action.meetingId) return null;
  if (!state.minutes.has(action.meetingId)) {
    const minutes = await findLatestMinutes(state.db, state.ownerId, action.meetingId);
    state.minutes.set(action.meetingId, minutes ? parseMinutesBody(minutes.body) : null);
  }
  const body = state.minutes.get(action.meetingId) ?? null;
  return body ? actionSeconds(action, body) : null;
}

async function present(state: Presenter, action: ActionItem): Promise<ActionRow> {
  return {
    id: action.id,
    title: action.title,
    ownerId: action.assigneeId,
    ownerName: await ownerName(state, action.assigneeId),
    dueDate: action.dueDate,
    status: action.status,
    meetingId: action.meetingId,
    meetingTitle: await meetingTitle(state, action.meetingId),
    seconds: await sourceSeconds(state, action),
    revision: action.revision,
    updatedAt: action.updatedAt,
  };
}

actionsRoutes.get("/api/actions", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "action.write", { ownerId: user.id });
  const query = parseQuery(c.req.raw, ActionsQuerySchema);

  let offset = 0;
  if (query.cursor) {
    const decoded = decodeActionsCursor(query.cursor);
    if (decoded === null) {
      throw new ApiError(400, "validation_error", "The query is not valid.", {
        issues: [{ path: "cursor", message: "The page cursor is not valid." }],
      });
    }
    offset = decoded;
  }

  const filters = { status: query.status as ActionStatus | undefined, owner: query.owner };
  const rows = await listActions(c.env.DB, user.id, filters, ACTIONS_PAGE_SIZE, offset);
  const count = await countActions(c.env.DB, user.id, filters);
  const nextOffset = offset + rows.length;
  const state = presenter(c.env.DB, user.id);
  const presented: ActionRow[] = [];
  for (const row of rows) presented.push(await present(state, row));

  return jsonResponse({
    rows: presented,
    nextCursor: nextOffset < count ? encodeActionsCursor(nextOffset) : null,
  });
});

actionsRoutes.patch("/api/actions/:id", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "action.write", { ownerId: user.id });
  const id = c.req.param("id");
  const body = await parseBody(c.req.raw, ActionPatchSchema);

  const db = c.env.DB;
  if (body.ownerId) {
    const owner = await findUserById(db, body.ownerId);
    if (!owner) {
      throw new ApiError(400, "validation_error", "The request body is not valid.", {
        issues: [{ path: "ownerId", message: "There is no user with this id." }],
      });
    }
  }

  const result = await updateAction(db, user.id, id, {
    title: body.title,
    assigneeId: body.ownerId,
    dueDate: body.dueDate,
    status: body.status,
    revision: body.revision,
  });

  if (result.kind === "missing") {
    throw new ApiError(404, "not_found", "There is no action with this id.");
  }

  const state = presenter(db, user.id);
  if (result.kind === "conflict") {
    const yours: ActionItem = {
      ...result.current,
      title: body.title ?? result.current.title,
      assigneeId: body.ownerId === undefined ? result.current.assigneeId : body.ownerId,
      dueDate: body.dueDate === undefined ? result.current.dueDate : body.dueDate,
      status: body.status ?? result.current.status,
      revision: body.revision,
    };
    throw new ApiError(409, "conflict", "Someone else changed this action. Choose which version to keep.", {
      current: await present(state, result.current),
      yours: await present(state, yours),
    });
  }

  return jsonResponse({ action: await present(state, result.action) });
});
