// agent prefs repository. Every statement filters by owner_id, so one account's notification
// switches never leave its scope. A missing row is the default (off): the recap failure email is
// stored only when the owner turns it on, which is why the read answers the default rather than null.
import { newId, nowMs } from "./ids.js";

export interface AgentPrefsRow {
  id: string;
  owner_id: string;
  recap_failure_email: number;
  revision: number;
  created_at: number;
  updated_at: number;
}

export interface AgentPrefs {
  id: string;
  ownerId: string;
  recapFailureEmail: boolean;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface AgentPrefsPatch {
  recapFailureEmail?: boolean;
}

export function toAgentPrefs(row: AgentPrefsRow): AgentPrefs {
  return {
    id: row.id,
    ownerId: row.owner_id,
    recapFailureEmail: row.recap_failure_email === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The stored switches, or null when the account has never changed one (the default off state). */
export async function findAgentPrefs(db: D1Database, ownerId: string): Promise<AgentPrefs | null> {
  const row = await db.prepare("SELECT * FROM agent_prefs WHERE owner_id = ?").bind(ownerId).first<AgentPrefsRow>();
  return row ? toAgentPrefs(row) : null;
}

/** The one question the recap workflow asks: has this owner turned the failure email on? */
export async function recapFailureEmailEnabled(db: D1Database, ownerId: string): Promise<boolean> {
  const row = await db.prepare("SELECT recap_failure_email FROM agent_prefs WHERE owner_id = ?").bind(ownerId).first<{ recap_failure_email: number }>();
  return row?.recap_failure_email === 1;
}

/** Create the owner's row on first write, keeping one row per account. */
export async function upsertAgentPrefs(db: D1Database, ownerId: string, patch: AgentPrefsPatch): Promise<AgentPrefs> {
  const now = nowMs();
  const current = await findAgentPrefs(db, ownerId);
  if (!current) {
    const created: AgentPrefs = {
      id: newId(),
      ownerId,
      recapFailureEmail: patch.recapFailureEmail ?? false,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    await db
      .prepare("INSERT INTO agent_prefs (id, owner_id, recap_failure_email, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(created.id, created.ownerId, created.recapFailureEmail ? 1 : 0, created.revision, now, now)
      .run();
    return created;
  }
  const next: AgentPrefs = {
    ...current,
    recapFailureEmail: patch.recapFailureEmail ?? current.recapFailureEmail,
    revision: current.revision + 1,
    updatedAt: now,
  };
  await db
    .prepare("UPDATE agent_prefs SET recap_failure_email = ?, revision = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.recapFailureEmail ? 1 : 0, next.revision, next.updatedAt, next.id, ownerId)
    .run();
  return next;
}

export async function deleteAgentPrefs(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM agent_prefs WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
