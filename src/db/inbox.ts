// inbound_messages and invitation_approvals: the agent inbox's repository. Every statement filters
// by owner_id, so an invitation never leaves its owner's scope here, and the (agent, fingerprint)
// unique index is the one dedupe point for a duplicate delivery. The parser lives in
// src/lib/invitation-parse.ts; this module only stores its result and the owner's decision.
import { newId, nowMs } from "./ids.js";
import { findOrganizerPolicyByEmail } from "./organizer-policies.js";
import { parseInvitation, type ParsedInvitation } from "../lib/invitation-parse.js";

export interface InboxInvitationRow {
  id: string;
  owner_id: string;
  agent_id: string;
  workspace_id: string | null;
  fingerprint: string;
  received_at: number;
  from_address: string;
  subject: string;
  parse_state: string;
  payload_key: string | null;
  payload_expires_at: number | null;
  organizer_email: string | null;
  organizer_domain: string | null;
  organizer_signed_by: string | null;
  title: string | null;
  starts_at_utc: number | null;
  ends_at_utc: number | null;
  timezone: string | null;
  meet_url: string | null;
  calendar_uid: string | null;
  sequence: number | null;
  recurrence_rule: string | null;
  recipient_list_id: string | null;
  recipient_list_revision: number;
  new_organizer: number;
  issue: string | null;
  parse_detail: string | null;
  event_id: string | null;
  created_at: number;
  updated_at: number;
  approval_workspace_id: string | null;
  approval_workspace_name: string | null;
  approval_event_id: string | null;
  approval_event_revision: number | null;
  approval_consent_version: string | null;
  approval_recipient_list_id: string | null;
  approval_recipient_list_revision: number | null;
  approval_decided_at: number | null;
}

export interface InboxInvitation {
  id: string;
  fromName: string | null;
  ownerId: string;
  agentId: string;
  workspaceId: string | null;
  workspaceName: string | null;
  fingerprint: string;
  receivedAt: number;
  fromAddress: string;
  subject: string;
  state: string;
  title: string;
  organizerEmail: string | null;
  organizerDomain: string | null;
  changeProposal: boolean;
  newOrganizer: boolean;
  startsAtUtc: number | null;
  endsAtUtc: number | null;
  timezone: string | null;
  meetUrl: string | null;
  meetLinks: string[];
  calendarUid: string | null;
  sequence: number | null;
  recurrenceRule: string | null;
  recipients: string[];
  attachments: string[];
  recipientListId: string | null;
  recipientListRevision: number;
  issue: string | null;
  eventId: string | null;
  eventRevision: number | null;
  consentVersion: string | null;
  approvedAt: number | null;
}

export interface InvitationApproval {
  id: string;
  ownerId: string;
  invitationId: string;
  agentId: string;
  workspaceId: string;
  organizerEmail: string;
  eventId: string | null;
  eventRevision: number;
  consentVersion: string;
  recipientListId: string | null;
  recipientListRevision: number;
  decision: string;
  decidedAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewInvitationApproval {
  ownerId: string;
  invitationId: string;
  agentId: string;
  workspaceId: string;
  organizerEmail: string;
  eventId?: string | null;
  eventRevision: number;
  consentVersion: string;
  recipientListId?: string | null;
  recipientListRevision: number;
  decision: string;
  decidedAt: number;
}

interface ApprovalRow {
  id: string;
  owner_id: string;
  invitation_id: string;
  agent_id: string;
  workspace_id: string;
  organizer_email: string;
  event_id: string | null;
  event_revision: number;
  consent_version: string;
  recipient_list_id: string | null;
  recipient_list_revision: number;
  decision: string;
  decided_at: number;
  created_at: number;
  updated_at: number;
}

interface ParseDetail {
  fromName?: string | null;
  links?: string[];
  recipients?: string[];
  attachments?: string[];
  proposal?: { targetId: string; parsed: ParsedInvitation };
}

function detailOf(row: InboxInvitationRow): ParseDetail {
  if (!row.parse_detail) return {};
  try {
    const parsed: unknown = JSON.parse(row.parse_detail);
    return parsed && typeof parsed === "object" ? (parsed as ParseDetail) : {};
  } catch {
    return {};
  }
}

export function toInboxInvitation(row: InboxInvitationRow): InboxInvitation {
  const detail = detailOf(row);
  return {
    id: row.id,
    fromName: detail.fromName ?? null,
    ownerId: row.owner_id,
    agentId: row.agent_id,
    workspaceId: row.approval_workspace_id ?? row.workspace_id,
    workspaceName: row.approval_workspace_name,
    fingerprint: row.fingerprint,
    receivedAt: row.received_at,
    fromAddress: row.from_address,
    subject: row.subject,
    state: row.parse_state,
    title: row.title ?? row.subject,
    organizerEmail: row.organizer_email,
    organizerDomain: row.organizer_domain,
    changeProposal: Boolean(detail.proposal),
    newOrganizer: row.new_organizer === 1,
    startsAtUtc: row.starts_at_utc,
    endsAtUtc: row.ends_at_utc,
    timezone: row.timezone,
    meetUrl: row.meet_url,
    meetLinks: detail.links ?? (row.meet_url ? [row.meet_url] : []),
    calendarUid: row.calendar_uid,
    sequence: row.sequence,
    recurrenceRule: row.recurrence_rule,
    recipients: detail.recipients ?? [],
    attachments: detail.attachments ?? [],
    recipientListId: row.approval_recipient_list_id ?? row.recipient_list_id,
    recipientListRevision: row.approval_recipient_list_revision ?? Math.max(1, row.recipient_list_revision),
    issue: row.issue,
    eventId: row.approval_event_id ?? row.event_id,
    eventRevision: row.approval_event_revision,
    consentVersion: row.approval_consent_version,
    approvedAt: row.approval_decided_at,
  };
}

const SELECT_INBOX = "SELECT m.*, w.name AS approval_workspace_name, a.workspace_id AS approval_workspace_id, a.event_id AS approval_event_id, a.event_revision AS approval_event_revision, a.consent_version AS approval_consent_version, a.recipient_list_id AS approval_recipient_list_id, a.recipient_list_revision AS approval_recipient_list_revision, a.decided_at AS approval_decided_at FROM inbound_messages m LEFT JOIN invitation_approvals a ON a.invitation_id = m.id AND a.owner_id = m.owner_id LEFT JOIN workspaces w ON w.id = a.workspace_id AND w.owner_id = m.owner_id";

/** The caller's invitations, newest delivery first. */
export async function listInboxInvitations(db: D1Database, ownerId: string, limit = 25, offset = 0): Promise<InboxInvitation[]> {
  const { results } = await db
    .prepare(`${SELECT_INBOX} WHERE m.owner_id = ? ORDER BY m.received_at DESC, m.id DESC LIMIT ? OFFSET ?`)
    .bind(ownerId, limit, offset)
    .all<InboxInvitationRow>();
  return results.map(toInboxInvitation);
}

export async function countInboxInvitations(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM inbound_messages WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findInboxInvitation(db: D1Database, ownerId: string, id: string): Promise<InboxInvitation | null> {
  const row = await db.prepare(`${SELECT_INBOX} WHERE m.owner_id = ? AND m.id = ?`).bind(ownerId, id).first<InboxInvitationRow>();
  return row ? toInboxInvitation(row) : null;
}

async function findDelivery(db: D1Database, ownerId: string, agentId: string, fingerprint: string): Promise<string | null> {
  const row = await db
    .prepare("SELECT id FROM inbound_messages WHERE owner_id = ? AND agent_id = ? AND fingerprint = ? LIMIT 1")
    .bind(ownerId, agentId, fingerprint)
    .first<{ id: string }>();
  return row?.id ?? null;
}

function detailJson(parsed: ParsedInvitation, proposal?: ParseDetail["proposal"]): string {
  return JSON.stringify({
    method: parsed.method,
    fromName: parsed.fromName,
    links: parsed.meetLinks,
    recipients: parsed.recipients,
    attachments: parsed.attachments,
    proposal,
  });
}

// Supplied by the delivery adapter, never by the MIME parser. The trusted address
// identifies the organizer for whom the authenticated sender is authorized to act.
export type SenderProvenance = { kind: "unknown" } | { kind: "trusted"; organizerEmail: string };

export interface IngestInput {
  provenance?: SenderProvenance;
  ownerId: string;
  agentId: string;
  raw: string;
  receivedAt?: number;
}

export interface IngestResult {
  invitation: InboxInvitation;
  created: boolean;
}

async function applyCalendarChange(db: D1Database, series: InboxInvitationRow, parsed: ParsedInvitation,
  receivedAt: number, decision?: { id: string; revision: number; workspaceId: string }): Promise<boolean> {
  const { owner_id: ownerId, agent_id: agentId } = series;
  const sequence = parsed.sequence ?? 0;
  const now = nowMs();
  const issue = parsed.issue ?? "The organizer changed this invitation. Review the new details before approving.";
  const update = db.prepare(`UPDATE inbound_messages SET fingerprint = ?, received_at = ?, subject = ?, parse_state = ?, from_address = ?, organizer_signed_by = NULL,
    title = ?, starts_at_utc = ?, ends_at_utc = ?, timezone = ?, meet_url = ?, sequence = ?, recurrence_rule = ?,
    issue = ?, parse_detail = ?, payload_key = NULL, payload_expires_at = NULL, recipient_list_id = NULL,
    recipient_list_revision = MAX(recipient_list_revision, 1) + 1, updated_at = ?
    WHERE owner_id = ? AND agent_id = ? AND id = ? AND COALESCE(sequence, 0) < ?
      AND (? IS NULL OR EXISTS (SELECT 1 FROM inbound_messages p WHERE p.owner_id = ? AND p.id = ?
        AND p.parse_state = 'needs_approval' AND p.recipient_list_revision = ?)
        AND (workspace_id IS NULL OR workspace_id = ?))`)
    .bind(parsed.fingerprint, receivedAt, parsed.subject, parsed.state, parsed.fromAddress, parsed.title,
      parsed.startsAtUtc, parsed.endsAtUtc, parsed.timezone, parsed.meetUrl, sequence, parsed.recurrenceRule,
      issue, detailJson(parsed), now, ownerId, agentId, series.id, sequence, decision?.id ?? null, ownerId, decision?.id ?? null, decision?.revision ?? null, decision?.workspaceId ?? null);
  // Resolve the revoked authority inside the batch: an approval may have committed
  // since the series read. An older delivery cannot retire a later decision.
  const changed = `SELECT id FROM inbound_messages WHERE owner_id = ? AND id = ? AND fingerprint = ? AND recipient_list_id IS NULL`;
  const authority = `SELECT event_id, event_revision FROM invitation_approvals WHERE owner_id = ? AND invitation_id IN (${changed})`;
  const pending = `owner_id = ? AND state IN ('scheduled','rescheduled','blocked','joining') AND (event_id,event_revision) IN (${authority})`;
  const key = [ownerId, series.id, parsed.fingerprint];
  const results = await db.batch([update,
    db.prepare(`UPDATE usage_reservations SET state = 'released', updated_at = ? WHERE owner_id = ? AND state = 'reserved'
      AND dispatch_key IN (SELECT COALESCE(dispatch_key,id || ':' || revision) FROM meeting_occurrences WHERE ${pending})`)
      .bind(now, ownerId, ownerId, ownerId, ...key),
    db.prepare(`UPDATE meeting_occurrences SET state = 'cancelled', cancelled_by = 'organizer', cancelled_at = ?, dispatch_key = NULL,
      blocked_reason = NULL, revision = revision + 1, updated_at = ? WHERE ${pending}`).bind(now, now, ownerId, ownerId, ...key),
    db.prepare(`DELETE FROM invitation_approvals WHERE owner_id = ? AND invitation_id IN (${changed})`).bind(ownerId, ...key),
    ...(decision ? [db.prepare(`DELETE FROM inbound_messages WHERE owner_id = ? AND id = ? AND EXISTS (${changed})`).bind(ownerId, decision.id, ...key)] : []),
  ]);
  return results[0].meta.changes > 0;
}

export async function acceptChangeProposal(db: D1Database, ownerId: string, id: string, revision: number, workspaceId: string) {
  const proposal = await db.prepare(`${SELECT_INBOX} WHERE m.owner_id = ? AND m.id = ? AND m.parse_state = 'needs_approval'`)
    .bind(ownerId, id).first<InboxInvitationRow>();
  const change = proposal && detailOf(proposal).proposal;
  if (!proposal || !change) return null;
  const series = await db.prepare(`${SELECT_INBOX} WHERE m.owner_id = ? AND m.agent_id = ? AND m.id = ?
    AND m.calendar_uid = ? AND m.organizer_email IS ?`)
    .bind(ownerId, proposal.agent_id, change.targetId, proposal.calendar_uid, proposal.organizer_email).first<InboxInvitationRow>();
  if (!series || !await applyCalendarChange(db, series, change.parsed, proposal.received_at, { id, revision, workspaceId })) return null;
  return findInboxInvitation(db, ownerId, series.id);
}

/**
 * Store one delivered message. A duplicate delivery is recognized by the (agent, fingerprint)
 * unique index and returns the row it already has, so no second invitation is created.
 */
export async function ingestInvitation(db: D1Database, input: IngestInput): Promise<IngestResult> {
  const parsed = parseInvitation({ raw: input.raw });
  const existing = await findDelivery(db, input.ownerId, input.agentId, parsed.fingerprint);
  if (existing) {
    const invitation = await findInboxInvitation(db, input.ownerId, existing);
    if (invitation) return { invitation, created: false };
  }

  const { ownerId, agentId } = input;
  const calendarChange = parsed.calendarUid && ["REQUEST", "CANCEL", ""].includes(parsed.method) && parsed.state !== "ignored";
  const series = calendarChange ? await db.prepare(`${SELECT_INBOX}
    WHERE m.owner_id = ? AND m.agent_id = ? AND m.calendar_uid = ? AND m.fingerprint NOT LIKE 'proposal:%'
    ORDER BY (m.organizer_email IS ?) DESC, m.sequence DESC LIMIT 1`)
    .bind(ownerId, agentId, parsed.calendarUid, parsed.organizerEmail).first<InboxInvitationRow>() : null;
  const sameOrganizer = series && series.organizer_email === parsed.organizerEmail;
  if (series && sameOrganizer) {
    const sequence = parsed.sequence ?? 0;
    if (sequence <= (series.sequence ?? 0)) return { invitation: toInboxInvitation(series), created: false };
    const trusted = input.provenance?.kind === "trusted" && input.provenance.organizerEmail === series.organizer_email;
    if (trusted) {
      await applyCalendarChange(db, series, parsed, input.receivedAt ?? nowMs());
      const invitation = await findInboxInvitation(db, ownerId, series.id);
      if (!invitation) throw new Error("The updated invitation could not be read back.");
      return { invitation, created: false };
    }
  }

  const proposal = series && sameOrganizer ? { targetId: series.id, parsed } : undefined;
  // Keep a proposal in its own dedupe namespace so it can neither shadow a
  // trusted delivery nor become the canonical row in a later series lookup.
  const fingerprint = proposal ? `proposal:${parsed.fingerprint}` : parsed.fingerprint;
  let newOrganizer = true;
  if (!series && parsed.organizerEmail) {
    const policy = await findOrganizerPolicyByEmail(db, input.ownerId, input.agentId, parsed.organizerEmail);
    newOrganizer = policy === null || policy.revokedAt !== null;
  }

  const now = nowMs();
  const id = newId();
  const detail = detailJson(parsed, proposal);
  try {
    const inserted = await db
      .prepare("INSERT INTO inbound_messages (id, owner_id, agent_id, workspace_id, fingerprint, received_at, from_address, subject, parse_state, payload_key, payload_expires_at, organizer_email, organizer_domain, organizer_signed_by, title, starts_at_utc, ends_at_utc, timezone, meet_url, calendar_uid, sequence, recurrence_rule, recipient_list_id, recipient_list_revision, new_organizer, issue, parse_detail, event_id, created_at, updated_at) SELECT ?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?, ?, NULL, ?, ? WHERE NOT EXISTS (SELECT 1 FROM inbound_messages WHERE owner_id = ? AND agent_id = ? AND calendar_uid = ? AND organizer_email IS ? AND fingerprint NOT LIKE 'proposal:%')")
      .bind(
        id,
        input.ownerId,
        input.agentId,
        fingerprint,
        input.receivedAt ?? now,
        parsed.fromAddress,
        parsed.subject,
        series && parsed.state !== "invalid" ? "needs_approval" : parsed.state,
        parsed.organizerEmail,
        parsed.organizerDomain,
        null,
        parsed.title,
        parsed.startsAtUtc,
        parsed.endsAtUtc,
        parsed.timezone,
        parsed.meetUrl,
        parsed.calendarUid,
        parsed.sequence,
        parsed.recurrenceRule,
        newOrganizer ? 1 : 0,
        proposal ? `Unverified ${parsed.method === "CANCEL" ? "cancellation" : "update"}. Accept this change to retire the previous schedule, or reject it to keep the current details.` : series ? "A different organizer sent this invitation. Review it separately." : parsed.issue,
        detail,
        now,
        now,
        ownerId, agentId, calendarChange && !proposal ? parsed.calendarUid : null, parsed.organizerEmail,
      )
      .run();
    // Different sequences can arrive together before either request sees the series.
    if (!inserted.meta.changes) return ingestInvitation(db, input);
  } catch (error) {
    // The unique index is the dedupe: a racing delivery reads the row the other request wrote.
    const raced = await findDelivery(db, input.ownerId, input.agentId, fingerprint);
    const invitation = raced ? await findInboxInvitation(db, input.ownerId, raced) : null;
    if (!invitation) throw error;
    return { invitation, created: false };
  }

  const invitation = await findInboxInvitation(db, input.ownerId, id);
  if (!invitation) throw new Error("The invitation was written but could not be read back.");
  return { invitation, created: true };
}

export async function rejectInvitation(db: D1Database, ownerId: string, id: string): Promise<InboxInvitation | null> {
  await db.prepare(`UPDATE inbound_messages SET parse_state = 'rejected', updated_at = ?
    WHERE id = ? AND owner_id = ? AND parse_state <> 'accepted'`).bind(nowMs(), id, ownerId).run();
  return findInboxInvitation(db, ownerId, id);
}

function toApproval(row: ApprovalRow): InvitationApproval {
  return {
    id: row.id,
    ownerId: row.owner_id,
    invitationId: row.invitation_id,
    agentId: row.agent_id,
    workspaceId: row.workspace_id,
    organizerEmail: row.organizer_email,
    eventId: row.event_id,
    eventRevision: row.event_revision,
    consentVersion: row.consent_version,
    recipientListId: row.recipient_list_id,
    recipientListRevision: row.recipient_list_revision,
    decision: row.decision,
    decidedAt: row.decided_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createInvitationApproval(db: D1Database, input: NewInvitationApproval): Promise<InvitationApproval> {
  const now = nowMs();
  const approval: InvitationApproval = {
    id: newId(),
    ownerId: input.ownerId,
    invitationId: input.invitationId,
    agentId: input.agentId,
    workspaceId: input.workspaceId,
    organizerEmail: input.organizerEmail,
    eventId: input.eventId ?? null,
    eventRevision: input.eventRevision,
    consentVersion: input.consentVersion,
    recipientListId: input.recipientListId ?? null,
    recipientListRevision: input.recipientListRevision,
    decision: input.decision,
    decidedAt: input.decidedAt,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO invitation_approvals (id, owner_id, invitation_id, agent_id, workspace_id, organizer_email, event_id, event_revision, consent_version, recipient_list_id, recipient_list_revision, decision, decided_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(approval.id, approval.ownerId, approval.invitationId, approval.agentId, approval.workspaceId, approval.organizerEmail, approval.eventId, approval.eventRevision, approval.consentVersion, approval.recipientListId, approval.recipientListRevision, approval.decision, approval.decidedAt, now, now)
    .run();
  return approval;
}

/** The approved decision for one event, owner scoped; the scheduler rechecks it before dispatch. */
export async function findInvitationApprovalByEvent(
  db: D1Database,
  ownerId: string,
  eventId: string,
): Promise<InvitationApproval | null> {
  const row = await db
    .prepare("SELECT * FROM invitation_approvals WHERE owner_id = ? AND event_id = ? AND decision = 'approved' ORDER BY decided_at DESC LIMIT 1")
    .bind(ownerId, eventId)
    .first<ApprovalRow>();
  return row ? toApproval(row) : null;
}

export async function findInvitationApproval(db: D1Database, ownerId: string, invitationId: string): Promise<InvitationApproval | null> {
  const row = await db
    .prepare("SELECT * FROM invitation_approvals WHERE invitation_id = ? AND owner_id = ?")
    .bind(invitationId, ownerId)
    .first<ApprovalRow>();
  return row ? toApproval(row) : null;
}
