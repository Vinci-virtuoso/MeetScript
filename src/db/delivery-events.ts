// delivery_events repository. Every query filters by owner_id: a delivery_events row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface DeliveryEventRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  delivery_id: string;
  provider_event_id: string | null;
  kind: string;
  occurred_at: number;
  payload: string;
  created_at: number;
  updated_at: number;
}

export interface DeliveryEvent {
  id: string;
  ownerId: string;
  workspaceId: string;
  deliveryId: string;
  providerEventId: string | null;
  kind: string;
  occurredAt: number;
  payload: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewDeliveryEvent {
  ownerId: string;
  workspaceId: string;
  deliveryId: string;
  providerEventId?: string | null;
  kind: string;
  occurredAt: number;
  payload: string;
}

export function toDeliveryEvent(row: DeliveryEventRow): DeliveryEvent {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    deliveryId: row.delivery_id,
    providerEventId: row.provider_event_id,
    kind: row.kind,
    occurredAt: row.occurred_at,
    payload: row.payload,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listDeliveryEvents(db: D1Database, ownerId: string, limit = 100): Promise<DeliveryEvent[]> {
  const { results } = await db
    .prepare("SELECT * FROM delivery_events WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<DeliveryEventRow>();
  return results.map(toDeliveryEvent);
}

export async function countDeliveryEvents(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM delivery_events WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findDeliveryEvent(db: D1Database, ownerId: string, id: string): Promise<DeliveryEvent | null> {
  const row = await db.prepare("SELECT * FROM delivery_events WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<DeliveryEventRow>();
  return row ? toDeliveryEvent(row) : null;
}

export async function createDeliveryEvent(db: D1Database, input: NewDeliveryEvent): Promise<DeliveryEvent> {
  const now = nowMs();
  const deliveryEvent: DeliveryEvent = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    deliveryId: input.deliveryId,
    providerEventId: input.providerEventId ?? null,
    kind: input.kind,
    occurredAt: input.occurredAt,
    payload: input.payload,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO delivery_events (id, owner_id, workspace_id, delivery_id, provider_event_id, kind, occurred_at, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(deliveryEvent.id, deliveryEvent.ownerId, deliveryEvent.workspaceId, deliveryEvent.deliveryId, deliveryEvent.providerEventId, deliveryEvent.kind, deliveryEvent.occurredAt, deliveryEvent.payload, now, now)
    .run();
  return deliveryEvent;
}

export async function updateDeliveryEvent(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewDeliveryEvent, "ownerId">>,
): Promise<DeliveryEvent | null> {
  const current = await findDeliveryEvent(db, ownerId, id);
  if (!current) return null;
  const next: DeliveryEvent = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.deliveryId !== undefined) next.deliveryId = patch.deliveryId;
  if (patch.providerEventId !== undefined) next.providerEventId = patch.providerEventId;
  if (patch.kind !== undefined) next.kind = patch.kind;
  if (patch.occurredAt !== undefined) next.occurredAt = patch.occurredAt;
  if (patch.payload !== undefined) next.payload = patch.payload;
  await db
    .prepare("UPDATE delivery_events SET workspace_id = ?, delivery_id = ?, provider_event_id = ?, kind = ?, occurred_at = ?, payload = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.deliveryId, next.providerEventId, next.kind, next.occurredAt, next.payload, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteDeliveryEvent(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM delivery_events WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
