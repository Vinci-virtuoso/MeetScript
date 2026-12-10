// recipient_list_entries repository. Every query filters by owner_id: a recipient_list_entries row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface RecipientListEntryRow {
  id: string;
  owner_id: string;
  list_id: string;
  address_hash: string;
  email: string;
  revoked_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface RecipientListEntry {
  id: string;
  ownerId: string;
  listId: string;
  addressHash: string;
  email: string;
  revokedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewRecipientListEntry {
  ownerId: string;
  listId: string;
  addressHash: string;
  email: string;
  revokedAt?: number | null;
}

export function toRecipientListEntry(row: RecipientListEntryRow): RecipientListEntry {
  return {
    id: row.id,
    ownerId: row.owner_id,
    listId: row.list_id,
    addressHash: row.address_hash,
    email: row.email,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRecipientListEntries(db: D1Database, ownerId: string, limit = 100): Promise<RecipientListEntry[]> {
  const { results } = await db
    .prepare("SELECT * FROM recipient_list_entries WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<RecipientListEntryRow>();
  return results.map(toRecipientListEntry);
}

export async function countRecipientListEntries(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM recipient_list_entries WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

/** The approved entries of one list revision, owner scoped. A revoked entry stays visible to the owner. */
export async function listRecipientListEntriesForList(
  db: D1Database,
  ownerId: string,
  listId: string,
  limit = 200,
): Promise<RecipientListEntry[]> {
  const { results } = await db
    .prepare("SELECT * FROM recipient_list_entries WHERE owner_id = ? AND list_id = ? ORDER BY email ASC, id ASC LIMIT ?")
    .bind(ownerId, listId, limit)
    .all<RecipientListEntryRow>();
  return results.map(toRecipientListEntry);
}

export async function findRecipientListEntry(db: D1Database, ownerId: string, id: string): Promise<RecipientListEntry | null> {
  const row = await db.prepare("SELECT * FROM recipient_list_entries WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<RecipientListEntryRow>();
  return row ? toRecipientListEntry(row) : null;
}

export async function createRecipientListEntry(db: D1Database, input: NewRecipientListEntry): Promise<RecipientListEntry> {
  const now = nowMs();
  const recipientListEntry: RecipientListEntry = {
    id: newId(),
    ownerId: input.ownerId,
    listId: input.listId,
    addressHash: input.addressHash,
    email: input.email,
    revokedAt: input.revokedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO recipient_list_entries (id, owner_id, list_id, address_hash, email, revoked_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(recipientListEntry.id, recipientListEntry.ownerId, recipientListEntry.listId, recipientListEntry.addressHash, recipientListEntry.email, recipientListEntry.revokedAt, now, now)
    .run();
  return recipientListEntry;
}

export async function updateRecipientListEntry(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewRecipientListEntry, "ownerId">>,
): Promise<RecipientListEntry | null> {
  const current = await findRecipientListEntry(db, ownerId, id);
  if (!current) return null;
  const next: RecipientListEntry = { ...current, updatedAt: nowMs() };
  if (patch.listId !== undefined) next.listId = patch.listId;
  if (patch.addressHash !== undefined) next.addressHash = patch.addressHash;
  if (patch.email !== undefined) next.email = patch.email;
  if (patch.revokedAt !== undefined) next.revokedAt = patch.revokedAt;
  await db
    .prepare("UPDATE recipient_list_entries SET list_id = ?, address_hash = ?, email = ?, revoked_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.listId, next.addressHash, next.email, next.revokedAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteRecipientListEntry(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM recipient_list_entries WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** A stable, non reversible digest of a recipient address for the entry index. */
export function hashAddress(address: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of new TextEncoder().encode(address.trim().toLowerCase())) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}
