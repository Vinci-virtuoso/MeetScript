// recap_deliveries repository. Every query filters by owner_id: a recap_deliveries row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface RecapDeliveryRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  recap_version: number;
  recipient_email: string;
  send_intent_id: string;
  status: string;
  attempts: number;
  available_at: number;
  provider_key: string | null;
  last_error: string | null;
  created_at: number;
  updated_at: number;
}

export interface RecapDelivery {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  recapVersion: number;
  recipientEmail: string;
  sendIntentId: string;
  status: string;
  attempts: number;
  availableAt: number;
  providerKey: string | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewRecapDelivery {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  recapVersion: number;
  recipientEmail: string;
  sendIntentId: string;
  status: string;
  attempts: number;
  availableAt: number;
  providerKey?: string | null;
  lastError?: string | null;
}

export function toRecapDelivery(row: RecapDeliveryRow): RecapDelivery {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    recapVersion: row.recap_version,
    recipientEmail: row.recipient_email,
    sendIntentId: row.send_intent_id,
    status: row.status,
    attempts: row.attempts,
    availableAt: row.available_at,
    providerKey: row.provider_key,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRecapDeliveries(db: D1Database, ownerId: string, limit = 100): Promise<RecapDelivery[]> {
  const { results } = await db
    .prepare("SELECT * FROM recap_deliveries WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<RecapDeliveryRow>();
  return results.map(toRecapDelivery);
}

export async function countRecapDeliveries(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM recap_deliveries WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findRecapDelivery(db: D1Database, ownerId: string, id: string): Promise<RecapDelivery | null> {
  const row = await db.prepare("SELECT * FROM recap_deliveries WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<RecapDeliveryRow>();
  return row ? toRecapDelivery(row) : null;
}

export async function createRecapDelivery(db: D1Database, input: NewRecapDelivery): Promise<RecapDelivery> {
  const now = nowMs();
  const recapDelivery: RecapDelivery = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    recapVersion: input.recapVersion,
    recipientEmail: input.recipientEmail,
    sendIntentId: input.sendIntentId,
    status: input.status,
    attempts: input.attempts,
    availableAt: input.availableAt,
    providerKey: input.providerKey ?? null,
    lastError: input.lastError ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO recap_deliveries (id, owner_id, workspace_id, meeting_id, recap_version, recipient_email, send_intent_id, status, attempts, available_at, provider_key, last_error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(recapDelivery.id, recapDelivery.ownerId, recapDelivery.workspaceId, recapDelivery.meetingId, recapDelivery.recapVersion, recapDelivery.recipientEmail, recapDelivery.sendIntentId, recapDelivery.status, recapDelivery.attempts, recapDelivery.availableAt, recapDelivery.providerKey, recapDelivery.lastError, now, now)
    .run();
  return recapDelivery;
}

export async function updateRecapDelivery(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewRecapDelivery, "ownerId">>,
): Promise<RecapDelivery | null> {
  const current = await findRecapDelivery(db, ownerId, id);
  if (!current) return null;
  const next: RecapDelivery = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.recapVersion !== undefined) next.recapVersion = patch.recapVersion;
  if (patch.recipientEmail !== undefined) next.recipientEmail = patch.recipientEmail;
  if (patch.sendIntentId !== undefined) next.sendIntentId = patch.sendIntentId;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.attempts !== undefined) next.attempts = patch.attempts;
  if (patch.availableAt !== undefined) next.availableAt = patch.availableAt;
  if (patch.providerKey !== undefined) next.providerKey = patch.providerKey;
  if (patch.lastError !== undefined) next.lastError = patch.lastError;
  await db
    .prepare("UPDATE recap_deliveries SET workspace_id = ?, meeting_id = ?, recap_version = ?, recipient_email = ?, send_intent_id = ?, status = ?, attempts = ?, available_at = ?, provider_key = ?, last_error = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.recapVersion, next.recipientEmail, next.sendIntentId, next.status, next.attempts, next.availableAt, next.providerKey, next.lastError, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteRecapDelivery(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM recap_deliveries WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** Deliveries whose backoff allows a retry now, owner scoped (the queue path). */
export async function listRetryableDeliveries(
  db: D1Database,
  ownerId: string,
  availableAt: number,
  limit = 100,
): Promise<RecapDelivery[]> {
  const { results } = await db
    .prepare("SELECT * FROM recap_deliveries WHERE owner_id = ? AND status = 'queued' AND available_at <= ? ORDER BY available_at ASC LIMIT ?")
    .bind(ownerId, availableAt, limit)
    .all<RecapDeliveryRow>();
  return results.map(toRecapDelivery);
}

/** Every recipient send of one meeting, oldest first, owner scoped. */
export async function listRecapDeliveriesForMeeting(
  db: D1Database,
  ownerId: string,
  meetingId: string,
  limit = 100,
): Promise<RecapDelivery[]> {
  const { results } = await db
    .prepare("SELECT * FROM recap_deliveries WHERE owner_id = ? AND meeting_id = ? ORDER BY created_at ASC, id ASC LIMIT ?")
    .bind(ownerId, meetingId, limit)
    .all<RecapDeliveryRow>();
  return results.map(toRecapDelivery);
}

/** The unsent recaps a deletion drops; a delivered recap stays in the history of its recipient. */
export async function deleteUnsentRecapDeliveriesForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM recap_deliveries WHERE owner_id = ? AND workspace_id = ? AND status IN ('queued', 'failed')")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}