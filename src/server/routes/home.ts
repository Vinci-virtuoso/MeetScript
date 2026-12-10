// GET /api/home: the home overview's default content. Every field comes from the caller's own
// ledger through the owner-scoped repositories: the continue card on the live capture or the last
// worked meeting, the recent minutes, the open actions, the next occurrence, the invitations waiting
// for approval and the usage line. SQL stays in src/db/; this module only shapes the response.
import { Hono } from "hono";
import {
  findAgentByUserId,
  findLastWorkedMeeting,
  findLatestMinutes,
  findLiveCaptureMeeting,
  findNextOccurrence,
  findUserById,
  listOpenActions,
  listPendingInvitations,
  listRecentMeetings,
  sumCapturedSeconds,
  type Meeting,
} from "../../db/index.js";
import { HomeLineSchema, type HomeAction, type HomeLine } from "../../schemas/home.js";
import { MEETINGS_MONTHLY_LIMIT_SECONDS } from "../../schemas/meetings.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { meetingDurationSeconds, personName, toMeetingRow } from "../dto.js";
import { jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";

export const homeRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** The minutes body is JSON: the summary and the cited lines the continue card prints. */
function continueLines(body: string | null): HomeLine[] {
  if (!body) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object" || !("lines" in parsed)) return [];
  const lines = (parsed as { lines?: unknown }).lines;
  if (!Array.isArray(lines)) return [];
  const result: HomeLine[] = [];
  for (const line of lines) {
    const parsedLine = HomeLineSchema.safeParse(line);
    if (parsedLine.success) result.push(parsedLine.data);
    if (result.length === 3) break;
  }
  return result;
}

async function toHomeActions(db: D1Database, ownerId: string): Promise<HomeAction[]> {
  const actions = await listOpenActions(db, ownerId);
  const owners = new Map<string, string | null>();
  const rows: HomeAction[] = [];
  for (const action of actions) {
    let ownerName: string | null = null;
    if (action.assigneeId) {
      if (!owners.has(action.assigneeId)) {
        const owner = await findUserById(db, action.assigneeId);
        owners.set(action.assigneeId, owner ? personName(owner.email) : null);
      }
      ownerName = owners.get(action.assigneeId) ?? null;
    }
    rows.push({
      id: action.id,
      title: action.title,
      ownerName,
      dueAt: action.dueDate,
      meetingId: action.meetingId,
      seconds: 0,
    });
  }
  return rows;
}

homeRoutes.get("/api/home", requireUser(), async (c) => {
  const user = c.get("user");
  const db = c.env.DB;

  const agent = await findAgentByUserId(db, user.id, user.id);
  if (agent) requireCan(user, "agent.read", { ownerId: agent.ownerId });

  const meetings = await listRecentMeetings(db, user.id);
  // A capture in progress is the saved object the user can act on now; otherwise the loop opens on
  // the meeting they worked on last, not merely the one that was created last.
  const live: Meeting | null = await findLiveCaptureMeeting(db, user.id);
  const latest: Meeting | null = live ?? (await findLastWorkedMeeting(db, user.id));
  const minutes = latest && !live ? await findLatestMinutes(db, user.id, latest.id) : null;
  const next = await findNextOccurrence(db, user.id, Date.now());
  const invitations = await listPendingInvitations(db, user.id);
  const [actions, capturedSeconds] = await Promise.all([toHomeActions(db, user.id), sumCapturedSeconds(db, user.id)]);

  return jsonResponse({
    firstRun: meetings.length === 0,
    continueCard: latest
      ? {
          meetingId: latest.id,
          title: latest.title,
          status: latest.status,
          occurredAt: latest.startsAt ?? latest.createdAt,
          durationSeconds: meetingDurationSeconds(latest),
          access: latest.access ?? null,
          // A live capture has no minutes yet, and the card never implies that it does.
          lines: live ? [] : continueLines(minutes?.body ?? null),
        }
      : null,
    recentMeetings: meetings.map(toMeetingRow),
    openActions: actions,
    nextOccurrence: next
      ? { id: next.id, title: next.title, startsAt: next.startsAt, timeZone: next.timeZone }
      : null,
    pendingInvitations: invitations.map((invitation) => ({
      id: invitation.id,
      fromName: personName(invitation.fromAddress) ?? invitation.fromAddress,
      summary: invitation.subject,
      receivedAt: invitation.receivedAt,
    })),
    usage: { capturedSeconds, limitSeconds: MEETINGS_MONTHLY_LIMIT_SECONDS },
  });
});
