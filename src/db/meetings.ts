// meetings repository. Every query filters by owner_id: a meetings row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface MeetingRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  agent_id: string | null;
  event_id: string | null;
  occurrence_id: string | null;
  title: string;
  meet_url: string;
  meet_code: string | null;
  status: string;
  access: string;
  duration_minutes: number;
  starts_at: number | null;
  ends_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface Meeting {
  id: string;
  ownerId: string;
  workspaceId: string;
  agentId: string | null;
  eventId: string | null;
  occurrenceId: string | null;
  title: string;
  meetUrl: string;
  meetCode: string | null;
  status: string;
  access: string;
  durationMinutes: number;
  startsAt: number | null;
  endsAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewMeeting {
  ownerId: string;
  workspaceId: string;
  agentId?: string | null;
  eventId?: string | null;
  occurrenceId?: string | null;
  title: string;
  meetUrl: string;
  meetCode?: string | null;
  status: string;
  access: string;
  durationMinutes: number;
  startsAt?: number | null;
  endsAt?: number | null;
}

export function toMeeting(row: MeetingRow): Meeting {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    agentId: row.agent_id,
    eventId: row.event_id,
    occurrenceId: row.occurrence_id,
    title: row.title,
    meetUrl: row.meet_url,
    meetCode: row.meet_code,
    status: row.status,
    access: row.access,
    durationMinutes: row.duration_minutes,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMeetings(db: D1Database, ownerId: string, limit = 100): Promise<Meeting[]> {
  const { results } = await db
    .prepare("SELECT * FROM meetings WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MeetingRow>();
  return results.map(toMeeting);
}

export async function countMeetings(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM meetings WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findMeeting(db: D1Database, ownerId: string, id: string): Promise<Meeting | null> {
  const row = await db.prepare("SELECT * FROM meetings WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<MeetingRow>();
  return row ? toMeeting(row) : null;
}

/** The caller's meeting for an active meet code, the join dialog's duplicate link. */
export async function findMeetingByMeetCode(db: D1Database, ownerId: string, meetCode: string): Promise<Meeting | null> {
  const row = await db.prepare("SELECT * FROM meetings WHERE meet_code = ? AND owner_id = ? ORDER BY created_at DESC, id DESC LIMIT 1").bind(meetCode, ownerId).first<MeetingRow>();
  return row ? toMeeting(row) : null;
}

export async function createMeeting(db: D1Database, input: NewMeeting): Promise<Meeting> {
  const now = nowMs();
  const meeting: Meeting = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    agentId: input.agentId ?? null,
    eventId: input.eventId ?? null,
    occurrenceId: input.occurrenceId ?? null,
    title: input.title,
    meetUrl: input.meetUrl,
    meetCode: input.meetCode ?? null,
    status: input.status,
    access: input.access,
    durationMinutes: input.durationMinutes,
    startsAt: input.startsAt ?? null,
    endsAt: input.endsAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO meetings (id, owner_id, workspace_id, agent_id, event_id, occurrence_id, title, meet_url, meet_code, status, access, duration_minutes, starts_at, ends_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(meeting.id, meeting.ownerId, meeting.workspaceId, meeting.agentId, meeting.eventId, meeting.occurrenceId, meeting.title, meeting.meetUrl, meeting.meetCode, meeting.status, meeting.access, meeting.durationMinutes, meeting.startsAt, meeting.endsAt, now, now)
    .run();
  return meeting;
}

export async function updateMeeting(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewMeeting, "ownerId">>,
): Promise<Meeting | null> {
  const current = await findMeeting(db, ownerId, id);
  if (!current) return null;
  const next: Meeting = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.agentId !== undefined) next.agentId = patch.agentId;
  if (patch.eventId !== undefined) next.eventId = patch.eventId;
  if (patch.occurrenceId !== undefined) next.occurrenceId = patch.occurrenceId;
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.meetUrl !== undefined) next.meetUrl = patch.meetUrl;
  if (patch.meetCode !== undefined) next.meetCode = patch.meetCode;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.access !== undefined) next.access = patch.access;
  if (patch.durationMinutes !== undefined) next.durationMinutes = patch.durationMinutes;
  if (patch.startsAt !== undefined) next.startsAt = patch.startsAt;
  if (patch.endsAt !== undefined) next.endsAt = patch.endsAt;
  await db
    .prepare("UPDATE meetings SET workspace_id = ?, agent_id = ?, event_id = ?, occurrence_id = ?, title = ?, meet_url = ?, meet_code = ?, status = ?, access = ?, duration_minutes = ?, starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.agentId, next.eventId, next.occurrenceId, next.title, next.meetUrl, next.meetCode, next.status, next.access, next.durationMinutes, next.startsAt, next.endsAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteMeeting(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM meetings WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** Newest first, optional title search, owner scoped. */
export async function searchMeetings(db: D1Database, ownerId: string, q: string, limit = 25): Promise<Meeting[]> {
  const { results } = await db
    .prepare("SELECT * FROM meetings WHERE owner_id = ? AND title LIKE ? ORDER BY created_at DESC, id DESC LIMIT ?")
    .bind(ownerId, `%${q}%`, limit)
    .all<MeetingRow>();
  return results.map(toMeeting);
}

/** The workspace cursor page: newest first, owner scoped. */
export async function listMeetingsByWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
  limit = 25,
): Promise<Meeting[]> {
  const { results } = await db
    .prepare("SELECT * FROM meetings WHERE owner_id = ? AND workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
    .bind(ownerId, workspaceId, limit)
    .all<MeetingRow>();
  return results.map(toMeeting);
}

/** The filter set of the meetings library. Empty values mean "no filter". */
export interface MeetingFilters {
  q?: string;
  status?: string;
  access?: string;
}

export interface MeetingPageQuery extends MeetingFilters {
  offset: number;
  limit: number;
}

/**
 * The shared WHERE tail. owner_id always comes first, so every statement on this table is owner
 * scoped; a transcript word match keeps the library honest about the search placeholder.
 */
function meetingWhere(ownerId: string, filters: MeetingFilters): { clause: string; binds: (string | number)[] } {
  const binds: (string | number)[] = [ownerId];
  let clause = "";
  if (filters.status) {
    clause += " AND status = ?";
    binds.push(filters.status);
  }
  if (filters.access) {
    clause += " AND access = ?";
    binds.push(filters.access);
  }
  if (filters.q) {
    clause += " AND (title LIKE ? OR EXISTS (SELECT 1 FROM transcript_segments ts WHERE ts.meeting_id = meetings.id AND ts.owner_id = ? AND ts.text LIKE ?))";
    binds.push(`%${filters.q}%`, ownerId, `%${filters.q}%`);
  }
  // A tombstoned workspace fences its meetings even while a cleanup step is still running.
  clause += " AND NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = meetings.workspace_id AND w.owner_id = ? AND w.deleted_at IS NOT NULL)";
  binds.push(ownerId);
  return { clause, binds };
}

/** Newest first, filtered, one page: the cursor index order (created_at DESC, id DESC). */
export async function listMeetingPage(db: D1Database, ownerId: string, query: MeetingPageQuery): Promise<Meeting[]> {
  const { clause, binds } = meetingWhere(ownerId, query);
  const sql = `SELECT * FROM meetings WHERE owner_id = ?${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`;
  const { results } = await db
    .prepare(sql)
    .bind(...binds, query.limit, query.offset)
    .all<MeetingRow>();
  return results.map(toMeeting);
}

/** The number of rows the same filters match, for the pager's total. */
export async function countMeetingPage(db: D1Database, ownerId: string, filters: MeetingFilters): Promise<number> {
  const { clause, binds } = meetingWhere(ownerId, filters);
  const sql = `SELECT COUNT(*) AS n FROM meetings WHERE owner_id = ?${clause}`;
  const row = await db
    .prepare(sql)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** The capture states where the agent is in, or entering, a room. */
export const LIVE_CAPTURE_STATES = ["joining", "waiting", "recording", "stopping"] as const;

/**
 * The capture that is running now, owner scoped. Home puts it ahead of the last saved meeting, so a
 * user who comes back mid-meeting lands on the open room instead of on yesterday's minutes.
 */
export async function findLiveCaptureMeeting(db: D1Database, ownerId: string): Promise<Meeting | null> {
  const row = await db
    .prepare("SELECT * FROM meetings WHERE owner_id = ? AND status IN ('joining', 'waiting', 'recording', 'stopping') ORDER BY updated_at DESC, id DESC LIMIT 1")
    .bind(ownerId)
    .first<MeetingRow>();
  return row ? toMeeting(row) : null;
}

/** The meeting the user worked on last, which is the continue card when no capture runs. */
export async function findLastWorkedMeeting(db: D1Database, ownerId: string): Promise<Meeting | null> {
  const row = await db
    .prepare("SELECT * FROM meetings WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1")
    .bind(ownerId)
    .first<MeetingRow>();
  return row ? toMeeting(row) : null;
}

/** The newest meetings by creation, the home overview's recent minutes and first-run state. */
export async function listRecentMeetings(db: D1Database, ownerId: string, limit = 4): Promise<Meeting[]> {
  const { results } = await db
    .prepare("SELECT * FROM meetings WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MeetingRow>();
  return results.map(toMeeting);
}

/** How many meetings one workspace holds, the deletion copy's count. */
export async function countMeetingsByWorkspace(db: D1Database, ownerId: string, workspaceId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM meetings WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** The workspace purge removes its meetings last, after every content step. */
export async function deleteMeetingsForWorkspace(db: D1Database, ownerId: string, workspaceId: string): Promise<number> {
  const result = await db
    .prepare("DELETE FROM meetings WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}
