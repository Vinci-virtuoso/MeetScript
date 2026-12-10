// delivery settings, suppressions and the delivery history read. Every statement filters by owner_id,
// so one account never sees another account's policy, suppressed addresses or recap sends. The
// history joins the meeting title the settings table draws; the recap_deliveries row stays the ledger
// and this module adds no second truth. SQL lives here, never in a route or an island.
import { newId, nowMs } from "./ids.js";
import { listRecipientListEntriesForList } from "./recipient-list-entries.js";
import { toRecapDelivery, type RecapDelivery, type RecapDeliveryRow } from "./recap-deliveries.js";

export const DEFAULT_SENDER_POLICY = "owner_approval";

export interface DeliverySettingsRow {
  id: string;
  owner_id: string;
  sender_policy: string;
  guest_link_access: number;
  revision: number;
  created_at: number;
  updated_at: number;
}

export interface DeliverySettings {
  id: string;
  ownerId: string;
  senderPolicy: string;
  guestLinkAccess: boolean;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface DeliverySettingsPatch {
  senderPolicy?: string;
  guestLinkAccess?: boolean;
}

export function toDeliverySettings(row: DeliverySettingsRow): DeliverySettings {
  return {
    id: row.id,
    ownerId: row.owner_id,
    senderPolicy: row.sender_policy,
    guestLinkAccess: row.guest_link_access === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findDeliverySettings(db: D1Database, ownerId: string): Promise<DeliverySettings | null> {
  const row = await db.prepare("SELECT * FROM delivery_settings WHERE owner_id = ?").bind(ownerId).first<DeliverySettingsRow>();
  return row ? toDeliverySettings(row) : null;
}

/** Create the owner's settings row on first write, keeping one row per account. */
export async function upsertDeliverySettings(
  db: D1Database,
  ownerId: string,
  patch: DeliverySettingsPatch,
): Promise<DeliverySettings> {
  const now = nowMs();
  const current = await findDeliverySettings(db, ownerId);
  if (!current) {
    const created: DeliverySettings = {
      id: newId(),
      ownerId,
      senderPolicy: patch.senderPolicy ?? DEFAULT_SENDER_POLICY,
      guestLinkAccess: patch.guestLinkAccess ?? true,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    await db
      .prepare("INSERT INTO delivery_settings (id, owner_id, sender_policy, guest_link_access, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(created.id, created.ownerId, created.senderPolicy, created.guestLinkAccess ? 1 : 0, created.revision, now, now)
      .run();
    return created;
  }
  const next: DeliverySettings = {
    ...current,
    senderPolicy: patch.senderPolicy ?? current.senderPolicy,
    guestLinkAccess: patch.guestLinkAccess ?? current.guestLinkAccess,
    revision: current.revision + 1,
    updatedAt: now,
  };
  await db
    .prepare("UPDATE delivery_settings SET sender_policy = ?, guest_link_access = ?, revision = ?, updated_at = ? WHERE owner_id = ?")
    .bind(next.senderPolicy, next.guestLinkAccess ? 1 : 0, next.revision, now, ownerId)
    .run();
  return next;
}

export interface DeliverySuppressionRow {
  id: string;
  owner_id: string;
  email: string;
  reason: string | null;
  created_at: number;
  updated_at: number;
}

export interface DeliverySuppression {
  id: string;
  ownerId: string;
  email: string;
  reason: string | null;
  createdAt: number;
  updatedAt: number;
}

export function toDeliverySuppression(row: DeliverySuppressionRow): DeliverySuppression {
  return {
    id: row.id,
    ownerId: row.owner_id,
    email: row.email,
    reason: row.reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listDeliverySuppressions(db: D1Database, ownerId: string, limit = 200): Promise<DeliverySuppression[]> {
  const { results } = await db
    .prepare("SELECT * FROM delivery_suppressions WHERE owner_id = ? ORDER BY created_at ASC, id ASC LIMIT ?")
    .bind(ownerId, limit)
    .all<DeliverySuppressionRow>();
  return results.map(toDeliverySuppression);
}

/** One suppressed address per account and email; a repeat suppression keeps the first row. */
export async function addDeliverySuppression(
  db: D1Database,
  ownerId: string,
  email: string,
  reason: string | null = null,
): Promise<DeliverySuppression> {
  const address = email.trim().toLowerCase();
  const existing = await db
    .prepare("SELECT * FROM delivery_suppressions WHERE owner_id = ? AND email = ?")
    .bind(ownerId, address)
    .first<DeliverySuppressionRow>();
  if (existing) return toDeliverySuppression(existing);
  const now = nowMs();
  const suppression: DeliverySuppression = {
    id: newId(),
    ownerId,
    email: address,
    reason,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO delivery_suppressions (id, owner_id, email, reason, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(suppression.id, suppression.ownerId, suppression.email, suppression.reason, now, now)
    .run();
  return suppression;
}

export async function removeDeliverySuppression(db: D1Database, ownerId: string, email: string): Promise<boolean> {
  const result = await db
    .prepare("DELETE FROM delivery_suppressions WHERE owner_id = ? AND email = ?")
    .bind(ownerId, email.trim().toLowerCase())
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export interface DeliveryHistoryRow {
  id: string;
  meeting_id: string;
  meeting_title: string | null;
  recipient_email: string;
  status: string;
  attempts: number;
  last_error: string | null;
  created_at: number;
  updated_at: number;
}

export interface DeliveryHistoryEntry {
  id: string;
  meetingId: string;
  meetingTitle: string;
  recipientEmail: string;
  status: string;
  attempts: number;
  lastError: string | null;
  sentAt: number;
  updatedAt: number;
}

export function toDeliveryHistoryEntry(row: DeliveryHistoryRow): DeliveryHistoryEntry {
  return {
    id: row.id,
    meetingId: row.meeting_id,
    meetingTitle: row.meeting_title ?? "Meeting",
    recipientEmail: row.recipient_email,
    status: row.status,
    attempts: row.attempts,
    lastError: row.last_error,
    sentAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The owner's recent sends, newest first, with the meeting title the settings table shows. */
export async function listDeliveryHistory(db: D1Database, ownerId: string, limit = 100): Promise<DeliveryHistoryEntry[]> {
  const { results } = await db
    .prepare("SELECT rd.id, rd.meeting_id, m.title AS meeting_title, rd.recipient_email, rd.status, rd.attempts, rd.last_error, rd.created_at, rd.updated_at FROM recap_deliveries rd LEFT JOIN meetings m ON m.id = rd.meeting_id AND m.owner_id = rd.owner_id WHERE rd.owner_id = ? ORDER BY rd.created_at DESC, rd.id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<DeliveryHistoryRow>();
  return results.map(toDeliveryHistoryEntry);
}

export interface DeliveryPolicyList {
  id: string;
  organizerEmail: string | null;
  organizerName: string;
  recipientCount: number;
  version: number;
  recipients: string[];
}

interface DeliveryPolicyListRow {
  list_id: string;
  revision: number;
  organizer_email: string | null;
  email: string | null;
  revoked_at: number | null;
}

/** The approved recipient lists the settings page names, one entry per list revision. */
export async function listDeliveryPolicyLists(
  db: D1Database,
  ownerId: string,
  limit = 200,
): Promise<DeliveryPolicyList[]> {
  const { results } = await db
    .prepare("SELECT rl.id AS list_id, rl.revision AS revision, ia.organizer_email AS organizer_email, e.email AS email, e.revoked_at AS revoked_at FROM recipient_lists rl LEFT JOIN invitation_approvals ia ON ia.recipient_list_id = rl.id AND ia.owner_id = rl.owner_id LEFT JOIN recipient_list_entries e ON e.list_id = rl.id AND e.owner_id = rl.owner_id WHERE rl.owner_id = ? ORDER BY rl.revision DESC, rl.updated_at DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<DeliveryPolicyListRow>();

  const lists = new Map<string, DeliveryPolicyList>();
  for (const row of results) {
    const list = lists.get(row.list_id) ?? {
      id: row.list_id,
      organizerEmail: row.organizer_email,
      organizerName: "",
      recipientCount: 0,
      version: row.revision,
      recipients: [],
    };
    if (row.email && row.revoked_at === null) {
      list.recipients.push(row.email);
      list.recipientCount = list.recipients.length;
    }
    lists.set(row.list_id, list);
  }
  return [...lists.values()];
}

/** The approved recipients of one meeting's latest list, minus every suppressed address. */
export async function listApprovedRecipientEmails(db: D1Database, ownerId: string, meetingId: string): Promise<string[]> {
  const meeting = await db
    .prepare("SELECT event_id FROM meetings WHERE id = ? AND owner_id = ?")
    .bind(meetingId, ownerId)
    .first<{ event_id: string | null }>();
  const eventId = meeting?.event_id ?? null;
  const list = await db
    .prepare("SELECT * FROM recipient_lists WHERE owner_id = ? AND (meeting_id = ? OR meeting_id = ?) ORDER BY revision DESC, updated_at DESC LIMIT 1")
    .bind(ownerId, meetingId, eventId ?? meetingId)
    .first<{ id: string }>();
  if (!list) return [];
  const entries = await listRecipientListEntriesForList(db, ownerId, list.id);
  const suppressed = new Set((await listDeliverySuppressions(db, ownerId)).map((item) => item.email));
  return entries
    .filter((entry) => entry.revokedAt === null && !suppressed.has(entry.email.trim().toLowerCase()))
    .map((entry) => entry.email)
    .filter((email, index, all) => all.indexOf(email) === index);
}

export async function findRecapDeliveryByIntent(
  db: D1Database,
  ownerId: string,
  meetingId: string,
  recapVersion: number,
  recipientEmail: string,
  sendIntentId: string,
): Promise<RecapDelivery | null> {
  const row = await db
    .prepare("SELECT * FROM recap_deliveries WHERE owner_id = ? AND meeting_id = ? AND recap_version = ? AND recipient_email = ? AND send_intent_id = ?")
    .bind(ownerId, meetingId, recapVersion, recipientEmail, sendIntentId)
    .first<RecapDeliveryRow>();
  return row ? toRecapDelivery(row) : null;
}

/** A removed recipient's failed sends become suppressed, never delivered; the row stays in history. */
export async function suppressRecipientDeliveries(db: D1Database, ownerId: string, email: string): Promise<number> {
  const now = nowMs();
  const result = await db
    .prepare("UPDATE recap_deliveries SET status = 'suppressed', available_at = ?, updated_at = ? WHERE owner_id = ? AND recipient_email = ? AND status = 'failed'")
    .bind(now, now, ownerId, email.trim().toLowerCase())
    .run();
  return result.meta.changes ?? 0;
}
