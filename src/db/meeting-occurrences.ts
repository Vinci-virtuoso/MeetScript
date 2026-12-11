// meeting_occurrences repository. Every query filters by owner_id: a meeting_occurrences row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface MeetingOccurrenceRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  event_id: string;
  agent_id: string;
  recurrence_key: string;
  starts_at_utc: number;
  ends_at_utc: number;
  state: string;
  revision: number;
  event_revision: number;
  consent_version: string | null;
  meet_url: string | null;
  dispatch_key: string | null;
  dispatched_at: number | null;
  cancelled_at: number | null;
  cancelled_by: string | null;
  blocked_reason: string | null;
  created_at: number;
  updated_at: number;
}

export interface MeetingOccurrence {
  id: string;
  ownerId: string;
  workspaceId: string;
  eventId: string;
  agentId: string;
  recurrenceKey: string;
  startsAtUtc: number;
  endsAtUtc: number;
  state: string;
  revision: number;
  eventRevision: number;
  consentVersion: string | null;
  meetUrl: string | null;
  dispatchKey: string | null;
  dispatchedAt: number | null;
  cancelledAt: number | null;
  cancelledBy: string | null;
  blockedReason: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewMeetingOccurrence {
  ownerId: string;
  workspaceId: string;
  eventId: string;
  agentId: string;
  recurrenceKey: string;
  startsAtUtc: number;
  endsAtUtc: number;
  state: string;
  revision: number;
  eventRevision?: number;
  consentVersion?: string | null;
  meetUrl?: string | null;
}

export function toMeetingOccurrence(row: MeetingOccurrenceRow): MeetingOccurrence {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    eventId: row.event_id,
    agentId: row.agent_id,
    recurrenceKey: row.recurrence_key,
    startsAtUtc: row.starts_at_utc,
    endsAtUtc: row.ends_at_utc,
    state: row.state,
    revision: row.revision,
    eventRevision: row.event_revision,
    consentVersion: row.consent_version,
    meetUrl: row.meet_url,
    dispatchKey: row.dispatch_key,
    dispatchedAt: row.dispatched_at,
    cancelledAt: row.cancelled_at,
    cancelledBy: row.cancelled_by,
    blockedReason: row.blocked_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMeetingOccurrences(db: D1Database, ownerId: string, limit = 100): Promise<MeetingOccurrence[]> {
  const { results } = await db
    .prepare("SELECT * FROM meeting_occurrences WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MeetingOccurrenceRow>();
  return results.map(toMeetingOccurrence);
}

export async function countMeetingOccurrences(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM meeting_occurrences WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findMeetingOccurrence(db: D1Database, ownerId: string, id: string): Promise<MeetingOccurrence | null> {
  const row = await db.prepare("SELECT * FROM meeting_occurrences WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<MeetingOccurrenceRow>();
  return row ? toMeetingOccurrence(row) : null;
}

export async function createMeetingOccurrence(db: D1Database, input: NewMeetingOccurrence): Promise<MeetingOccurrence> {
  const now = nowMs();
  const meetingOccurrence: MeetingOccurrence = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    eventId: input.eventId,
    agentId: input.agentId,
    recurrenceKey: input.recurrenceKey,
    startsAtUtc: input.startsAtUtc,
    endsAtUtc: input.endsAtUtc,
    state: input.state,
    revision: input.revision,
    eventRevision: input.eventRevision ?? input.revision,
    consentVersion: input.consentVersion ?? null,
    meetUrl: input.meetUrl ?? null,
    dispatchKey: null,
    dispatchedAt: null,
    cancelledAt: null,
    cancelledBy: null,
    blockedReason: null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO meeting_occurrences (id, owner_id, workspace_id, event_id, agent_id, recurrence_key, starts_at_utc, ends_at_utc, state, revision, event_revision, consent_version, meet_url, dispatch_key, dispatched_at, cancelled_at, cancelled_by, blocked_reason, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(meetingOccurrence.id, meetingOccurrence.ownerId, meetingOccurrence.workspaceId, meetingOccurrence.eventId, meetingOccurrence.agentId, meetingOccurrence.recurrenceKey, meetingOccurrence.startsAtUtc, meetingOccurrence.endsAtUtc, meetingOccurrence.state, meetingOccurrence.revision, meetingOccurrence.eventRevision, meetingOccurrence.consentVersion, meetingOccurrence.meetUrl, meetingOccurrence.dispatchKey, meetingOccurrence.dispatchedAt, meetingOccurrence.cancelledAt, meetingOccurrence.cancelledBy, meetingOccurrence.blockedReason, now, now)
    .run();
  return meetingOccurrence;
}

export async function updateMeetingOccurrence(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewMeetingOccurrence, "ownerId">>,
): Promise<MeetingOccurrence | null> {
  const current = await findMeetingOccurrence(db, ownerId, id);
  if (!current) return null;
  const next: MeetingOccurrence = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.eventId !== undefined) next.eventId = patch.eventId;
  if (patch.agentId !== undefined) next.agentId = patch.agentId;
  if (patch.recurrenceKey !== undefined) next.recurrenceKey = patch.recurrenceKey;
  if (patch.startsAtUtc !== undefined) next.startsAtUtc = patch.startsAtUtc;
  if (patch.endsAtUtc !== undefined) next.endsAtUtc = patch.endsAtUtc;
  if (patch.state !== undefined) next.state = patch.state;
  if (patch.revision !== undefined) next.revision = patch.revision;
  await db
    .prepare("UPDATE meeting_occurrences SET workspace_id = ?, event_id = ?, agent_id = ?, recurrence_key = ?, starts_at_utc = ?, ends_at_utc = ?, state = ?, revision = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.eventId, next.agentId, next.recurrenceKey, next.startsAtUtc, next.endsAtUtc, next.state, next.revision, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteMeetingOccurrence(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM meeting_occurrences WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** Occurrences due before a UTC millisecond, owner scoped (the scheduler wake path). */
export async function listDueOccurrences(
  db: D1Database,
  ownerId: string,
  startsBefore: number,
  limit = 100,
): Promise<MeetingOccurrence[]> {
  const { results } = await db
    .prepare("SELECT * FROM meeting_occurrences WHERE owner_id = ? AND state = 'scheduled' AND starts_at_utc <= ? ORDER BY starts_at_utc ASC LIMIT ?")
    .bind(ownerId, startsBefore, limit)
    .all<MeetingOccurrenceRow>();
  return results.map(toMeetingOccurrence);
}

export interface NextOccurrence {
  id: string;
  title: string;
  startsAt: number;
  endsAt: number;
  timeZone: string;
  state: string;
}

interface NextOccurrenceRow {
  id: string;
  title: string;
  starts_at: number;
  ends_at: number;
  timezone: string;
  state: string;
}

/** The next scheduled attendance with its event title, owner scoped. */
export async function findNextOccurrence(db: D1Database, ownerId: string, from: number): Promise<NextOccurrence | null> {
  const row = await db
    .prepare("SELECT o.id AS id, e.title AS title, o.starts_at_utc AS starts_at, o.ends_at_utc AS ends_at, e.timezone AS timezone, o.state AS state FROM meeting_occurrences o JOIN meeting_events e ON e.id = o.event_id AND e.owner_id = o.owner_id WHERE o.owner_id = ? AND o.starts_at_utc >= ? AND o.state IN ('scheduled', 'approved') ORDER BY o.starts_at_utc ASC LIMIT 1")
    .bind(ownerId, from)
    .first<NextOccurrenceRow>();
  if (!row) return null;
  return { id: row.id, title: row.title, startsAt: row.starts_at, endsAt: row.ends_at, timeZone: row.timezone, state: row.state };
}

/** The occurrence an approved event already has, owner scoped; a second approval reuses it. */
export async function findMeetingOccurrenceByEvent(db: D1Database, ownerId: string, eventId: string): Promise<MeetingOccurrence | null> {
  const row = await db
    .prepare("SELECT * FROM meeting_occurrences WHERE owner_id = ? AND event_id = ? ORDER BY event_revision DESC, starts_at_utc ASC, id ASC LIMIT 1")
    .bind(ownerId, eventId)
    .first<MeetingOccurrenceRow>();
  return row ? toMeetingOccurrence(row) : null;
}

/** The scheduled joins a deletion cancels before any of them can start. */
export async function cancelOccurrencesForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
  at: number,
): Promise<number> {
  const result = await db
    .prepare("UPDATE meeting_occurrences SET state = 'cancelled', cancelled_at = ?, cancelled_by = 'workspace_deleted', updated_at = ? WHERE owner_id = ? AND workspace_id = ? AND cancelled_at IS NULL AND state IN ('scheduled', 'rescheduled')")
    .bind(at, at, ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}