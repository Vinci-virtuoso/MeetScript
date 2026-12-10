// meeting_events repository. Every query filters by owner_id: a meeting_events row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface MeetingEventRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  agent_id: string;
  calendar_uid: string;
  organizer_email: string | null;
  source: string;
  title: string;
  timezone: string;
  starts_at_utc: number;
  ends_at_utc: number;
  recurrence_rule: string | null;
  cancelled_at: number | null;
  revision: number;
  created_at: number;
  updated_at: number;
}

export interface MeetingEvent {
  id: string;
  ownerId: string;
  workspaceId: string;
  agentId: string;
  calendarUid: string;
  organizerEmail: string | null;
  source: string;
  title: string;
  timezone: string;
  startsAtUtc: number;
  endsAtUtc: number;
  recurrenceRule: string | null;
  cancelledAt: number | null;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewMeetingEvent {
  ownerId: string;
  workspaceId: string;
  agentId: string;
  calendarUid: string;
  organizerEmail?: string | null;
  source: string;
  title: string;
  timezone: string;
  startsAtUtc: number;
  endsAtUtc: number;
  recurrenceRule?: string | null;
  cancelledAt?: number | null;
  revision: number;
}

export function toMeetingEvent(row: MeetingEventRow): MeetingEvent {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    agentId: row.agent_id,
    calendarUid: row.calendar_uid,
    organizerEmail: row.organizer_email,
    source: row.source,
    title: row.title,
    timezone: row.timezone,
    startsAtUtc: row.starts_at_utc,
    endsAtUtc: row.ends_at_utc,
    recurrenceRule: row.recurrence_rule,
    cancelledAt: row.cancelled_at,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMeetingEvents(db: D1Database, ownerId: string, limit = 100): Promise<MeetingEvent[]> {
  const { results } = await db
    .prepare("SELECT * FROM meeting_events WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MeetingEventRow>();
  return results.map(toMeetingEvent);
}

export async function countMeetingEvents(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM meeting_events WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findMeetingEvent(db: D1Database, ownerId: string, id: string): Promise<MeetingEvent | null> {
  const row = await db.prepare("SELECT * FROM meeting_events WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<MeetingEventRow>();
  return row ? toMeetingEvent(row) : null;
}

export async function createMeetingEvent(db: D1Database, input: NewMeetingEvent): Promise<MeetingEvent> {
  const now = nowMs();
  const meetingEvent: MeetingEvent = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    agentId: input.agentId,
    calendarUid: input.calendarUid,
    organizerEmail: input.organizerEmail ?? null,
    source: input.source,
    title: input.title,
    timezone: input.timezone,
    startsAtUtc: input.startsAtUtc,
    endsAtUtc: input.endsAtUtc,
    recurrenceRule: input.recurrenceRule ?? null,
    cancelledAt: input.cancelledAt ?? null,
    revision: input.revision,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO meeting_events (id, owner_id, workspace_id, agent_id, calendar_uid, organizer_email, source, title, timezone, starts_at_utc, ends_at_utc, recurrence_rule, cancelled_at, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(meetingEvent.id, meetingEvent.ownerId, meetingEvent.workspaceId, meetingEvent.agentId, meetingEvent.calendarUid, meetingEvent.organizerEmail, meetingEvent.source, meetingEvent.title, meetingEvent.timezone, meetingEvent.startsAtUtc, meetingEvent.endsAtUtc, meetingEvent.recurrenceRule, meetingEvent.cancelledAt, meetingEvent.revision, now, now)
    .run();
  return meetingEvent;
}

export async function updateMeetingEvent(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewMeetingEvent, "ownerId">>,
): Promise<MeetingEvent | null> {
  const current = await findMeetingEvent(db, ownerId, id);
  if (!current) return null;
  const next: MeetingEvent = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.agentId !== undefined) next.agentId = patch.agentId;
  if (patch.calendarUid !== undefined) next.calendarUid = patch.calendarUid;
  if (patch.organizerEmail !== undefined) next.organizerEmail = patch.organizerEmail;
  if (patch.source !== undefined) next.source = patch.source;
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.timezone !== undefined) next.timezone = patch.timezone;
  if (patch.startsAtUtc !== undefined) next.startsAtUtc = patch.startsAtUtc;
  if (patch.endsAtUtc !== undefined) next.endsAtUtc = patch.endsAtUtc;
  if (patch.recurrenceRule !== undefined) next.recurrenceRule = patch.recurrenceRule;
  if (patch.cancelledAt !== undefined) next.cancelledAt = patch.cancelledAt;
  if (patch.revision !== undefined) next.revision = patch.revision;
  await db
    .prepare("UPDATE meeting_events SET workspace_id = ?, agent_id = ?, calendar_uid = ?, organizer_email = ?, source = ?, title = ?, timezone = ?, starts_at_utc = ?, ends_at_utc = ?, recurrence_rule = ?, cancelled_at = ?, revision = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.agentId, next.calendarUid, next.organizerEmail, next.source, next.title, next.timezone, next.startsAtUtc, next.endsAtUtc, next.recurrenceRule, next.cancelledAt, next.revision, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteMeetingEvent(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM meeting_events WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The event behind a calendar UID in one workspace, owner scoped; the approval reuses it. */
export async function findMeetingEventByUid(db: D1Database, ownerId: string, workspaceId: string, calendarUid: string): Promise<MeetingEvent | null> {
  const row = await db
    .prepare("SELECT * FROM meeting_events WHERE owner_id = ? AND workspace_id = ? AND calendar_uid = ? LIMIT 1")
    .bind(ownerId, workspaceId, calendarUid)
    .first<MeetingEventRow>();
  return row ? toMeetingEvent(row) : null;
}
