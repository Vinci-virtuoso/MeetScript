// audit_events repository. Every query filters by owner_id: a audit_events row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface AuditEventRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  kind: string;
  subject: string;
  detail: string;
  created_at: number;
  updated_at: number;
}

export interface AuditEvent {
  id: string;
  ownerId: string;
  workspaceId: string;
  kind: string;
  subject: string;
  detail: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewAuditEvent {
  ownerId: string;
  workspaceId: string;
  kind: string;
  subject: string;
  detail: string;
}

export function toAuditEvent(row: AuditEventRow): AuditEvent {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    kind: row.kind,
    subject: row.subject,
    detail: row.detail,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listAuditEvents(db: D1Database, ownerId: string, limit = 100): Promise<AuditEvent[]> {
  const { results } = await db
    .prepare("SELECT * FROM audit_events WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<AuditEventRow>();
  return results.map(toAuditEvent);
}

export async function countAuditEvents(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findAuditEvent(db: D1Database, ownerId: string, id: string): Promise<AuditEvent | null> {
  const row = await db.prepare("SELECT * FROM audit_events WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<AuditEventRow>();
  return row ? toAuditEvent(row) : null;
}

export async function createAuditEvent(db: D1Database, input: NewAuditEvent): Promise<AuditEvent> {
  const now = nowMs();
  const auditEvent: AuditEvent = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    kind: input.kind,
    subject: input.subject,
    detail: input.detail,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO audit_events (id, owner_id, workspace_id, kind, subject, detail, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(auditEvent.id, auditEvent.ownerId, auditEvent.workspaceId, auditEvent.kind, auditEvent.subject, auditEvent.detail, now, now)
    .run();
  return auditEvent;
}

export async function updateAuditEvent(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewAuditEvent, "ownerId">>,
): Promise<AuditEvent | null> {
  const current = await findAuditEvent(db, ownerId, id);
  if (!current) return null;
  const next: AuditEvent = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.kind !== undefined) next.kind = patch.kind;
  if (patch.subject !== undefined) next.subject = patch.subject;
  if (patch.detail !== undefined) next.detail = patch.detail;
  await db
    .prepare("UPDATE audit_events SET workspace_id = ?, kind = ?, subject = ?, detail = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.kind, next.subject, next.detail, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteAuditEvent(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM audit_events WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
