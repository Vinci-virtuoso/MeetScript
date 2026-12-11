// users repository. The only module that writes SQL for the users table.
import { enqueueOwnerRule } from "./routingRuleCleanup.js";
import { newId, nowMs } from "./ids.js";

export interface UserRow {
  id: string;
  email: string;
  github_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface User {
  id: string;
  email: string;
  githubId: string | null;
  createdAt: number;
  updatedAt: number;
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    githubId: row.github_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function findUserById(db: D1Database, id: string): Promise<User | null> {
  const row = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  return row ? toUser(row) : null;
}

export async function findUserByEmail(db: D1Database, email: string): Promise<User | null> {
  const row = await db.prepare("SELECT * FROM users WHERE email = ?").bind(normalizeEmail(email)).first<UserRow>();
  return row ? toUser(row) : null;
}

/** Find by email or create. Returns the user and whether this call created it. */
export async function findOrCreateUser(
  db: D1Database,
  email: string,
  extra: { githubId?: string } = {},
): Promise<{ user: User; created: boolean }> {
  const normalized = normalizeEmail(email);
  const existing = await findUserByEmail(db, normalized);
  if (existing) {
    if (extra.githubId && existing.githubId !== extra.githubId) {
      const now = nowMs();
      await db
        .prepare("UPDATE users SET github_id = ?, updated_at = ? WHERE id = ?")
        .bind(extra.githubId, now, existing.id)
        .run();
      return { user: { ...existing, githubId: extra.githubId, updatedAt: now }, created: false };
    }
    return { user: existing, created: false };
  }
  const now = nowMs();
  const user: User = {
    id: newId(),
    email: normalized,
    githubId: extra.githubId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO users (id, email, github_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
    .bind(user.id, user.email, user.githubId, user.createdAt, user.updatedAt)
    .run();
  return { user, created: true };
}

/** The product tables that carry owner_id, children first. */
export const OWNED_TABLES = [
  "deletion_job_steps",
  "deletion_jobs",
  "invitation_approvals",
  "delivery_suppressions",
  "delivery_settings",
  "agent_prefs",
  "audit_events",
  "delivery_events",
  "recording_chunks",
  "capture_sessions",
  "usage_reservations",
  "chat_citations",
  "messages",
  "conversations",
  "action_items",
  "minutes",
  "transcript_segments",
  "transcripts",
  "inbound_messages",
  "recap_deliveries",
  "recap_versions",
  "meeting_guest_grants",
  "recipient_list_entries",
  "recipient_lists",
  "meeting_grants",
  "meetings",
  "meeting_occurrences",
  "meeting_events",
  "workspace_members",
  "workspaces",
  "organizer_policies",
  "agents",
] as const;

/** Delete the user and every row that references it (account deletion). */
export async function deleteUserCascade(db: D1Database, id: string): Promise<string | undefined> {
  const statements = OWNED_TABLES.map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_id = ?`).bind(id));
  statements.push(db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id));
  statements.push(db.prepare("DELETE FROM users WHERE id = ?").bind(id));
  // The agents_address_delete trigger retires the address in this same transaction.
  const [queued] = await db.batch<{ rule_id: string }>([enqueueOwnerRule(db, id, nowMs()), ...statements]);
  return queued?.results[0]?.rule_id;
}
