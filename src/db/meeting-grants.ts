// meeting_grants repository. Every query filters by owner_id: a meeting_grants row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface MeetingGrantRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  user_id: string;
  role: string;
  created_at: number;
  updated_at: number;
}

export interface MeetingGrant {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  userId: string;
  role: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewMeetingGrant {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  userId: string;
  role: string;
}

export function toMeetingGrant(row: MeetingGrantRow): MeetingGrant {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    userId: row.user_id,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMeetingGrants(db: D1Database, ownerId: string, limit = 100): Promise<MeetingGrant[]> {
  const { results } = await db
    .prepare("SELECT * FROM meeting_grants WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MeetingGrantRow>();
  return results.map(toMeetingGrant);
}

export async function countMeetingGrants(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM meeting_grants WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findMeetingGrant(db: D1Database, ownerId: string, id: string): Promise<MeetingGrant | null> {
  const row = await db.prepare("SELECT * FROM meeting_grants WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<MeetingGrantRow>();
  return row ? toMeetingGrant(row) : null;
}

export async function createMeetingGrant(db: D1Database, input: NewMeetingGrant): Promise<MeetingGrant> {
  const now = nowMs();
  const meetingGrant: MeetingGrant = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    userId: input.userId,
    role: input.role,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO meeting_grants (id, owner_id, workspace_id, meeting_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(meetingGrant.id, meetingGrant.ownerId, meetingGrant.workspaceId, meetingGrant.meetingId, meetingGrant.userId, meetingGrant.role, now, now)
    .run();
  return meetingGrant;
}

export async function updateMeetingGrant(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewMeetingGrant, "ownerId">>,
): Promise<MeetingGrant | null> {
  const current = await findMeetingGrant(db, ownerId, id);
  if (!current) return null;
  const next: MeetingGrant = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.userId !== undefined) next.userId = patch.userId;
  if (patch.role !== undefined) next.role = patch.role;
  await db
    .prepare("UPDATE meeting_grants SET workspace_id = ?, meeting_id = ?, user_id = ?, role = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.userId, next.role, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteMeetingGrant(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM meeting_grants WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
