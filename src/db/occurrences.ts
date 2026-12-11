// The Scheduled page's repository: one occurrence joined to its event, workspace and agent. Every
// query filters by owner_id, so an occurrence never leaves its owner's scope here. The dispatch fence
// is a conditional UPDATE on the occurrence's own revision, and the cron reconciler is the only
// statement without a user in context (marked @system).
import type { MeetingOccurrence, MeetingOccurrenceRow } from "./meeting-occurrences.js";
import { nowMs } from "./ids.js";

export interface ScheduledOccurrenceRow extends MeetingOccurrenceRow {
  title: string;
  event_timezone: string;
  source: string;
  organizer_email: string | null;
  recurrence_rule: string | null;
  event_cancelled_at: number | null;
  event_latest_revision: number;
  workspace_name: string;
  workspace_deleted_at: number | null;
  agent_status: string | null;
}

export interface ScheduledOccurrence extends MeetingOccurrence {
  title: string;
  eventTimezone: string;
  source: string;
  organizerEmail: string | null;
  recurrenceRule: string | null;
  eventCancelledAt: number | null;
  eventLatestRevision: number;
  workspaceName: string;
  workspaceDeletedAt: number | null;
  agentStatus: string | null;
}

function toScheduled(row: ScheduledOccurrenceRow): ScheduledOccurrence {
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
    title: row.title,
    eventTimezone: row.event_timezone,
    source: row.source,
    organizerEmail: row.organizer_email,
    recurrenceRule: row.recurrence_rule,
    eventCancelledAt: row.event_cancelled_at,
    eventLatestRevision: row.event_latest_revision,
    workspaceName: row.workspace_name,
    workspaceDeletedAt: row.workspace_deleted_at,
    agentStatus: row.agent_status,
  };
}

const SCHEDULED_SELECT =
  "SELECT o.owner_id AS owner_id, o.*, e.title AS title, e.timezone AS event_timezone, e.source AS source, e.organizer_email AS organizer_email, e.recurrence_rule AS recurrence_rule, e.cancelled_at AS event_cancelled_at, e.revision AS event_latest_revision, w.name AS workspace_name, w.deleted_at AS workspace_deleted_at, a.status AS agent_status FROM meeting_occurrences o JOIN meeting_events e ON e.id = o.event_id AND e.owner_id = o.owner_id JOIN workspaces w ON w.id = o.workspace_id AND w.owner_id = o.owner_id LEFT JOIN agents a ON a.id = o.agent_id AND a.owner_id = o.owner_id";

/** The owner's occurrences that start inside the window, earliest first. */
export async function listScheduledOccurrences(
  db: D1Database,
  ownerId: string,
  from: number,
  to: number,
  limit: number,
  offset = 0,
): Promise<ScheduledOccurrence[]> {
  const { results } = await db
    .prepare(`${SCHEDULED_SELECT} WHERE o.owner_id = ? AND o.starts_at_utc >= ? AND o.starts_at_utc < ? AND e.cancelled_at IS NULL ORDER BY o.starts_at_utc ASC, o.id ASC LIMIT ? OFFSET ?`)
    .bind(ownerId, from, to, limit, offset)
    .all<ScheduledOccurrenceRow>();
  return results.map(toScheduled);
}

export async function countScheduledOccurrences(db: D1Database, ownerId: string, from: number, to: number): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM meeting_occurrences o JOIN meeting_events e ON e.id = o.event_id AND e.owner_id = o.owner_id WHERE o.owner_id = ? AND o.starts_at_utc >= ? AND o.starts_at_utc < ? AND e.cancelled_at IS NULL") // an organizer cancellation removes the occurrence from the schedule
    .bind(ownerId, from, to)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findScheduledOccurrence(db: D1Database, ownerId: string, id: string): Promise<ScheduledOccurrence | null> {
  const row = await db
    .prepare(`${SCHEDULED_SELECT} WHERE o.owner_id = ? AND o.id = ?`)
    .bind(ownerId, id)
    .first<ScheduledOccurrenceRow>();
  return row ? toScheduled(row) : null;
}

/** The fence: cancel only the revision the caller reviewed, and never a second time. */
export function scheduledCancellation(
  db: D1Database,
  ownerId: string,
  id: string,
  expectedRevision: number,
  cancelledBy: string,
  now: number = nowMs(),
): D1PreparedStatement {
  return db
    .prepare("UPDATE meeting_occurrences SET state = 'cancelled', cancelled_at = ?, cancelled_by = ?, blocked_reason = NULL, revision = revision + 1, updated_at = ? WHERE id = ? AND owner_id = ? AND revision = ? AND state <> 'cancelled'")
    .bind(now, cancelledBy, now, id, ownerId, expectedRevision);
}

export async function cancelScheduledOccurrence(...args: Parameters<typeof scheduledCancellation>): Promise<boolean> {
  const result = await scheduledCancellation(...args).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function pendingEventOccurrences(db: D1Database, ownerId: string, eventId: string, eventRevision: number) {
  const { results } = await db.prepare(`SELECT id, revision, dispatch_key FROM meeting_occurrences
    WHERE owner_id = ? AND event_id = ? AND event_revision = ? AND state IN ('scheduled','rescheduled','blocked')`)
    .bind(ownerId, eventId, eventRevision).all<{ id: string; revision: number; dispatch_key: string | null }>();
  return results;
}

/** Claim the one dispatch for this occurrence. A second alarm changes no row. */
export async function claimOccurrenceDispatch(
  db: D1Database,
  ownerId: string,
  id: string,
  expectedRevision: number,
  dispatchKey: string,
  now: number = nowMs(),
): Promise<boolean> {
  const result = await db
    .prepare("UPDATE meeting_occurrences SET state = 'joining', dispatch_key = ?, dispatched_at = ?, blocked_reason = NULL, updated_at = ? WHERE id = ? AND owner_id = ? AND revision = ? AND state IN ('scheduled', 'rescheduled') AND dispatch_key IS NULL")
    .bind(dispatchKey, now, now, id, ownerId, expectedRevision)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function blockScheduledOccurrence(
  db: D1Database,
  ownerId: string,
  id: string,
  expectedRevision: number,
  reason: string,
  now: number = nowMs(),
): Promise<boolean> {
  const result = await db
    .prepare("UPDATE meeting_occurrences SET state = 'blocked', blocked_reason = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND revision = ? AND state IN ('scheduled', 'rescheduled')")
    .bind(reason, now, id, ownerId, expectedRevision)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function missScheduledOccurrence(
  db: D1Database,
  ownerId: string,
  id: string,
  expectedRevision: number,
  now: number = nowMs(),
): Promise<boolean> {
  const result = await db
    .prepare("UPDATE meeting_occurrences SET state = 'missed', updated_at = ? WHERE id = ? AND owner_id = ? AND revision = ? AND state IN ('scheduled', 'rescheduled')")
    .bind(now, id, ownerId, expectedRevision)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/** The agent's occurrences that are due now and not yet dispatched, earliest first. */
export async function listDueOccurrencesForAgent(
  db: D1Database,
  ownerId: string,
  agentId: string,
  now: number,
  limit = 50,
): Promise<ScheduledOccurrence[]> {
  const { results } = await db
    .prepare(`${SCHEDULED_SELECT} WHERE o.owner_id = ? AND o.agent_id = ? AND o.state IN ('scheduled', 'rescheduled') AND o.dispatch_key IS NULL AND o.starts_at_utc <= ? ORDER BY o.starts_at_utc ASC, o.id ASC LIMIT ?`)
    .bind(ownerId, agentId, now, limit)
    .all<ScheduledOccurrenceRow>();
  return results.map(toScheduled);
}

/** The next start the agent still has to wake for, or null when nothing is ahead. */
export async function nextOccurrenceAtForAgent(
  db: D1Database,
  ownerId: string,
  agentId: string,
  after: number,
): Promise<number | null> {
  const row = await db
    .prepare("SELECT MIN(starts_at_utc) AS next FROM meeting_occurrences WHERE owner_id = ? AND agent_id = ? AND state IN ('scheduled', 'rescheduled') AND dispatch_key IS NULL AND starts_at_utc > ?")
    .bind(ownerId, agentId, after)
    .first<{ next: number | null }>();
  return row?.next ?? null;
}

/** Mark every occurrence whose end has passed, so nothing is ever attended late. */
export async function markMissedOccurrences(db: D1Database, now: number = nowMs()): Promise<number> {
  const result = await db.prepare("UPDATE meeting_occurrences SET state = 'missed', updated_at = ? WHERE state IN ('scheduled', 'rescheduled') AND ends_at_utc < ?").bind(now, now).run(); // @system cron reconciler: no user in context
  return result.meta.changes ?? 0;
}

/** The agents with a due occurrence an alarm missed; the reconciler wakes each one. */
export async function listDueOccurrenceAgents(
  db: D1Database,
  now: number,
  limit = 50,
): Promise<Array<{ ownerId: string; agentId: string }>> {
  const { results } = await db
    .prepare("SELECT DISTINCT owner_id, agent_id FROM meeting_occurrences WHERE state IN ('scheduled', 'rescheduled') AND dispatch_key IS NULL AND starts_at_utc <= ? AND ends_at_utc > ? ORDER BY starts_at_utc ASC LIMIT ?") // @system cron reconciler: no user in context
    .bind(now, now, limit)
    .all<{ owner_id: string; agent_id: string }>();
  return results.map((row) => ({ ownerId: row.owner_id, agentId: row.agent_id }));
}

/** A dispatch the capture lane refused: give the fence back so the reconciler can wake it again. */
export async function resetScheduledDispatch(
  db: D1Database,
  ownerId: string,
  id: string,
  dispatchKey: string,
  now: number = nowMs(),
): Promise<boolean> {
  const result = await db
    .prepare("UPDATE meeting_occurrences SET state = 'scheduled', dispatch_key = NULL, dispatched_at = NULL, updated_at = ? WHERE id = ? AND owner_id = ? AND dispatch_key = ?")
    .bind(now, id, ownerId, dispatchKey)
    .run();
  return (result.meta.changes ?? 0) > 0;
}
