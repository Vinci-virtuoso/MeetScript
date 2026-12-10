// Sessions repository. loginbase owns every write to this table (it creates, rotates and revokes
// rows); this module only reads the live sessions of one user for the account page.
//
// @system loginbase table (user_id, not owner_id; read only)
import { nowMs } from "./ids.js";

export interface SessionRow {
  id: string;
  created_at: number;
  last_used_at: number;
  user_agent: string | null;
}

export interface Session {
  /** The loginbase session id (a SHA-256 of the refresh token, never the token itself). */
  id: string;
  createdAt: number;
  lastUsedAt: number;
  userAgent: string | null;
  /** True for the session that signed the current access token. */
  current: boolean;
}

export function toSession(row: SessionRow, currentSessionId: string): Session {
  return {
    id: row.id,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    userAgent: row.user_agent,
    current: row.id === currentSessionId,
  };
}

/**
 * The live sessions of one user, most recently used first. loginbase revokes a row by stamping
 * `revoked_at`; a row past `expires_at` is dead as well.
 */
export async function listSessionsByUser(
  db: D1Database,
  userId: string,
  currentSessionId: string,
  now: number = nowMs(),
): Promise<Session[]> {
  const { results } = await db
    .prepare(
      "SELECT id, created_at, last_used_at, user_agent FROM sessions " +
        "WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) " +
        "ORDER BY last_used_at DESC, created_at DESC",
    )
    .bind(userId, now)
    .all<SessionRow>();
  return results.map((row) => toSession(row, currentSessionId));
}

/** One session of this user, or null. Never returns another user's row. */
export async function findSessionForUser(
  db: D1Database,
  userId: string,
  sessionId: string,
): Promise<{ id: string; revokedAt: number | null } | null> {
  const row = await db
    .prepare("SELECT id, revoked_at FROM sessions WHERE id = ? AND user_id = ?")
    .bind(sessionId, userId)
    .first<{ id: string; revoked_at: number | null }>();
  return row ? { id: row.id, revokedAt: row.revoked_at } : null;
}
