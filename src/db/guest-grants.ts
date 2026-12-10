// The guest grant capability: a source link carries a random token exactly once, the database keeps
// only its SHA-256 hash, and a grant is scoped to one meeting, one verified email and an expiry.
// The unique token index is the lookup; revocation and expiry are checked on every read, so a
// removed grant blocks the next request with the same cookie.
import { createMeetingGuestGrant, type MeetingGuestGrant, type MeetingGuestGrantRow } from "./meeting-guest-grants.js";

/** The only permission a source link grants in milestone 1: read one meeting. */
export const GUEST_GRANT_PERMISSIONS = "read";

export interface NewGuestGrantInput {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  email: string;
  expiresAt: number;
  permissions?: string;
  revokedAt?: number | null;
}

export interface GuestGrantIssued {
  grant: MeetingGuestGrant;
  /** The raw token for the source link. It is never stored; only its hash is. */
  token: string;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A 256-bit capability token, URL safe and unguessable. */
export function newGuestGrantToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The SHA-256 hex digest the unique grant_token_hash index stores. */
export async function hashGuestGrantToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Issue a grant and return its raw token once, for the recap email's source link. */
export async function createGuestGrant(db: D1Database, input: NewGuestGrantInput): Promise<GuestGrantIssued> {
  const token = newGuestGrantToken();
  const grant = await createMeetingGuestGrant(db, {
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    email: input.email,
    grantTokenHash: await hashGuestGrantToken(token),
    permissions: input.permissions ?? GUEST_GRANT_PERMISSIONS,
    expiresAt: input.expiresAt,
    revokedAt: input.revokedAt ?? null,
  });
  return { grant, token };
}

/** The grant row for a raw link token, whatever its state; the route applies expiry and revocation. */
export async function findGuestGrantByToken(db: D1Database, token: string): Promise<MeetingGuestGrant | null> {
  const hash = await hashGuestGrantToken(token);
  // @system guest grant lookup by the unique token hash: the capability is the authorization, and can() checks the verified email, expiry and revocation.
  const row = await db.prepare("SELECT * FROM meeting_guest_grants WHERE grant_token_hash = ?").bind(hash).first<MeetingGuestGrantRow>(); // @system the unique token hash is the capability; can() checks the verified email, expiry and revocation
  if (!row) return null;
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    email: row.email,
    grantTokenHash: row.grant_token_hash,
    permissions: row.permissions,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The live grant for a source link, or null when it is unknown, expired or revoked. */
export async function resolveGuestGrant(db: D1Database, token: string, now = Date.now()): Promise<MeetingGuestGrant | null> {
  const grant = await findGuestGrantByToken(db, token);
  if (!grant) return null;
  if (grant.revokedAt !== null) return null;
  if (grant.expiresAt <= now) return null;
  return grant;
}
