import { newId, nowMs } from './ids.js';
import type { InboxInvitation } from './inbox.js';
import { findMeetingEventByUid } from './meeting-events.js';
import { hashAddress } from './recipient-list-entries.js';

/** The unique list id marks this batch's winning decision. Every dependent write selects
 * through that marker, so a lost compare-and-set makes the entire batch a no-op. */
export async function approveInvitation(db: D1Database, ownerId: string, reviewed: InboxInvitation,
  workspaceId: string, revision: number, consentVersion: string) {
  if (reviewed.recipientListRevision !== revision || reviewed.startsAtUtc === null) return false;
  const uid = reviewed.calendarUid ?? reviewed.id;
  const event = await findMeetingEventByUid(db, ownerId, workspaceId, uid);
  if (event && (event.id !== reviewed.eventId || event.agentId !== reviewed.agentId || event.organizerEmail !== reviewed.organizerEmail)) return false;
  const eventId = event?.id ?? newId(), listId = newId(), now = nowMs();
  const eventRevision = (event?.revision ?? 0) + 1;
  const start = reviewed.startsAtUtc, end = reviewed.endsAtUtc ?? start + 45 * 60_000;
  const claim = db.prepare(`UPDATE inbound_messages SET parse_state = 'accepted', workspace_id = ?, event_id = ?,
    recipient_list_id = ?, recipient_list_revision = ?, issue = NULL, updated_at = ?
    WHERE owner_id = ? AND id = ? AND fingerprint = ? AND MAX(recipient_list_revision, 1) = ?
      AND parse_state IN ('received','needs_approval') AND json_extract(parse_detail,'$.method') IS NOT 'CANCEL'
      AND COALESCE(ends_at_utc, starts_at_utc + 2700000) > unixepoch('subsec') * 1000
      AND EXISTS (SELECT 1 FROM workspaces WHERE id = ? AND owner_id = ? AND deleted_at IS NULL)
      AND EXISTS (SELECT 1 FROM agents WHERE id = inbound_messages.agent_id AND owner_id = ? AND user_id = ?)
      AND NOT EXISTS (SELECT 1 FROM invitation_approvals WHERE owner_id = ? AND invitation_id = ?)
      AND (? IS NULL OR EXISTS (SELECT 1 FROM meeting_events WHERE id = ? AND owner_id = ? AND workspace_id = ? AND calendar_uid = ?))
      AND NOT EXISTS (SELECT 1 FROM meeting_events WHERE workspace_id = ? AND calendar_uid = ?
        AND (owner_id <> ? OR id <> ? OR revision <> ? OR cancelled_at IS NOT NULL))`)
    .bind(workspaceId, eventId, listId, revision, now, ownerId, reviewed.id, reviewed.fingerprint, revision,
      workspaceId, ownerId, ownerId, ownerId, ownerId, reviewed.id, event?.id ?? null, eventId, ownerId, workspaceId, uid, workspaceId, uid, ownerId, eventId, event?.revision ?? 0);
  const won = 'EXISTS (SELECT 1 FROM inbound_messages WHERE owner_id = ? AND id = ? AND recipient_list_id = ?)';
  const guarded = (sql: string, ...values: (string | number | null)[]) => db.prepare(`${sql} ${won}`).bind(...values, ownerId, reviewed.id, listId);
  const statements = [claim, event ? guarded(`UPDATE meeting_events SET title = ?, starts_at_utc = ?, ends_at_utc = ?, timezone = ?, recurrence_rule = ?, revision = ?, updated_at = ? WHERE owner_id = ? AND id = ? AND`,
    reviewed.title, start, end, reviewed.timezone ?? 'UTC', reviewed.recurrenceRule, eventRevision, now, ownerId, eventId)
    : guarded(`INSERT INTO meeting_events (id, owner_id, workspace_id, agent_id, calendar_uid, organizer_email, source, title, timezone, starts_at_utc, ends_at_utc, recurrence_rule, revision, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, 'inbox', ?, ?, ?, ?, ?, ?, ?, ? WHERE`, eventId, ownerId, workspaceId, reviewed.agentId, uid, reviewed.organizerEmail, reviewed.title, reviewed.timezone ?? 'UTC', start, end, reviewed.recurrenceRule, eventRevision, now, now),
    guarded(`INSERT INTO recipient_lists (id, owner_id, workspace_id, meeting_id, revision, fingerprint, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE`,
      listId, ownerId, workspaceId, eventId, revision, hashAddress(`${eventId}|${reviewed.recipients.join(',')}`), now, now),
    guarded(`INSERT INTO recipient_list_entries (id, owner_id, list_id, address_hash, email, created_at, updated_at)
      SELECT json_extract(value,'$.id'), ?, ?, json_extract(value,'$.hash'), json_extract(value,'$.email'), ?, ? FROM json_each(?) WHERE`, ownerId, listId, now, now, JSON.stringify(reviewed.recipients.map(email => ({ id: newId(), email, hash: hashAddress(email) })))),
    guarded(`INSERT INTO invitation_approvals (id, owner_id, invitation_id, agent_id, workspace_id, organizer_email, event_id, event_revision, consent_version, recipient_list_id, recipient_list_revision, decision, decided_at, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ? WHERE`, newId(), ownerId, reviewed.id, reviewed.agentId, workspaceId, reviewed.organizerEmail ?? reviewed.fromAddress, eventId, eventRevision, consentVersion, listId, revision, now, now, now),
    guarded(`INSERT INTO meeting_occurrences (id, owner_id, workspace_id, event_id, agent_id, recurrence_key, starts_at_utc, ends_at_utc, state, revision, event_revision, consent_version, meet_url, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', 1, ?, ?, ?, ?, ? WHERE`, newId(), ownerId, workspaceId, eventId, reviewed.agentId, new Date(start).toISOString(), start, end, eventRevision, consentVersion, reviewed.meetUrl, now, now),
  ];
  const [result] = await db.batch(statements);
  return result.meta.changes === 1;
}
