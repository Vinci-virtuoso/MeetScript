// usage_reservations repository. Every query filters by owner_id: a usage_reservations row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface UsageReservationRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  dispatch_key: string;
  reserved_seconds: number;
  state: string;
  expires_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface UsageReservation {
  id: string;
  ownerId: string;
  workspaceId: string;
  dispatchKey: string;
  reservedSeconds: number;
  state: string;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewUsageReservation {
  ownerId: string;
  workspaceId: string;
  dispatchKey: string;
  reservedSeconds: number;
  state: string;
  expiresAt?: number | null;
}

export function toUsageReservation(row: UsageReservationRow): UsageReservation {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    dispatchKey: row.dispatch_key,
    reservedSeconds: row.reserved_seconds,
    state: row.state,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listUsageReservations(db: D1Database, ownerId: string, limit = 100): Promise<UsageReservation[]> {
  const { results } = await db
    .prepare("SELECT * FROM usage_reservations WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<UsageReservationRow>();
  return results.map(toUsageReservation);
}

export async function countUsageReservations(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM usage_reservations WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findUsageReservation(db: D1Database, ownerId: string, id: string): Promise<UsageReservation | null> {
  const row = await db.prepare("SELECT * FROM usage_reservations WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<UsageReservationRow>();
  return row ? toUsageReservation(row) : null;
}

export async function createUsageReservation(db: D1Database, input: NewUsageReservation): Promise<UsageReservation> {
  const now = nowMs();
  const usageReservation: UsageReservation = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    dispatchKey: input.dispatchKey,
    reservedSeconds: input.reservedSeconds,
    state: input.state,
    expiresAt: input.expiresAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO usage_reservations (id, owner_id, workspace_id, dispatch_key, reserved_seconds, state, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(usageReservation.id, usageReservation.ownerId, usageReservation.workspaceId, usageReservation.dispatchKey, usageReservation.reservedSeconds, usageReservation.state, usageReservation.expiresAt, now, now)
    .run();
  return usageReservation;
}

export async function updateUsageReservation(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewUsageReservation, "ownerId">>,
): Promise<UsageReservation | null> {
  const current = await findUsageReservation(db, ownerId, id);
  if (!current) return null;
  const next: UsageReservation = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.dispatchKey !== undefined) next.dispatchKey = patch.dispatchKey;
  if (patch.reservedSeconds !== undefined) next.reservedSeconds = patch.reservedSeconds;
  if (patch.state !== undefined) next.state = patch.state;
  if (patch.expiresAt !== undefined) next.expiresAt = patch.expiresAt;
  await db
    .prepare("UPDATE usage_reservations SET workspace_id = ?, dispatch_key = ?, reserved_seconds = ?, state = ?, expires_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.dispatchKey, next.reservedSeconds, next.state, next.expiresAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteUsageReservation(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM usage_reservations WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The captured seconds this owner has spent, the home usage line's numerator. */
export async function sumCapturedSeconds(db: D1Database, ownerId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COALESCE(SUM(reserved_seconds), 0) AS n FROM usage_reservations WHERE owner_id = ? AND state = 'captured'")
    .bind(ownerId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** The reserved seconds this owner still holds, the usage line's second term. */
export async function sumReservedSeconds(db: D1Database, ownerId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COALESCE(SUM(reserved_seconds), 0) AS n FROM usage_reservations WHERE owner_id = ? AND state = 'reserved'")
    .bind(ownerId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * Release the unused reservations a dispatch key still holds, so a cancelled occurrence gives its
 * operational minutes back. `prefix` is the occurrence id: the scheduler keys one reservation per
 * dispatch and a rescheduled occurrence gets a new key under the same prefix.
 */
export function reservationRelease(
  db: D1Database,
  ownerId: string,
  dispatchKey: string,
  prefix: string,
  now: number = nowMs(),
  afterFencedCancel = false,
): D1PreparedStatement {
  const fence = afterFencedCancel ? " AND changes() > 0" : "";
  return db
    .prepare("UPDATE usage_reservations SET state = 'released', updated_at = ? WHERE owner_id = ? AND state = 'reserved' AND (dispatch_key = ? OR dispatch_key LIKE ?)" + fence)
    .bind(now, ownerId, dispatchKey, `${prefix}:%`);
}

export async function releaseUsageReservations(...args: Parameters<typeof reservationRelease>): Promise<number> {
  const result = await reservationRelease(...args).run();
  return result.meta.changes ?? 0;
}
