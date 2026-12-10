// GET /api/guest/meetings/:id: the read-only view a verified recap recipient reaches from a source
// link. The link carries a grant token; the database holds only its hash. The token resolves once
// to one meeting, then can("guest.read") checks the verified email, the expiry and the revocation
// stamp. The grant then lives in an HttpOnly cookie scoped to /api/guest. The answer never carries
// audio, a workspace membership or any other meeting, and every refusal is the same neutral 404.
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { SignJWT, jwtVerify } from "jose";
import { verifyAccessToken } from "loginbase";
import {
  findLatestMinutes,
  findLatestTranscript,
  findMeeting,
  findTranscriptVersion,
  findUserById,
  listSegments,
} from "../../db/index.js";
import { resolveGuestGrant } from "../../db/guest-grants.js";
import type { Meeting } from "../../db/meetings.js";
import type { MeetingGuestGrant } from "../../db/meeting-guest-grants.js";
import type { User } from "../../db/users.js";
import { GuestMeetingResponseSchema } from "../../schemas/meeting-detail.js";
import { personName, toMeetingRow } from "../dto.js";
import { ApiError, jsonResponse } from "../http.js";
import { log } from "../log.js";
import { toMeetingMinutes, toTranscriptDto, toTranscriptSegments } from "../meeting-detail.js";
import { requireCan } from "../policy.js";

/** The grant capability cookie. It is HttpOnly and only sent to the guest read route. */
export const GUEST_COOKIE = "MeetScript_guest";
const GUEST_COOKIE_PATH = "/api/guest";

const NOT_FOUND = "There is no meeting with this id.";

export interface GuestLink {
  grant: MeetingGuestGrant;
  meeting: Meeting;
  ownerEmail: string | null;
}

/**
 * Resolve a source-link token to its live grant and the one meeting it opens. Unknown, expired and
 * revoked tokens all answer null, so the caller cannot tell those cases apart from a lost link.
 */
export async function resolveGuestLink(db: D1Database, token: string, now = Date.now()): Promise<GuestLink | null> {
  const grant = await resolveGuestGrant(db, token, now);
  if (!grant) return null;
  const [meeting, owner] = await Promise.all([
    findMeeting(db, grant.ownerId, grant.meetingId),
    findUserById(db, grant.ownerId),
  ]);
  if (!meeting) return null;
  return { grant, meeting, ownerEmail: owner?.email ?? null };
}

/** The verified recipient from the access token the email-code sign-in issued. */
async function verifiedGuest(c: { env: Env; req: { header(name: string): string | undefined } }): Promise<User> {
  const header = c.req.header("Authorization");
  if (!header?.startsWith("Bearer ")) {
    throw new ApiError(401, "unauthorized", "Verify your email to open this meeting.");
  }
  if (!c.env.JWT_SECRET) throw new ApiError(500, "misconfigured", "JWT_SECRET is not set.");
  let payload: { sub?: string };
  try {
    payload = await verifyAccessToken(c.env.JWT_SECRET, header.slice(7));
  } catch {
    throw new ApiError(401, "invalid_token", "Your email verification expired. Sign in again.");
  }
  const user = payload.sub ? await findUserById(c.env.DB, payload.sub) : null;
  if (!user) throw new ApiError(401, "invalid_token", "This account no longer exists. Sign in again.");
  return user;
}

interface GuestCookieClaims {
  tok: string;
  email: string;
  meetingId: string;
}

function cookieKey(env: Env): Uint8Array {
  if (!env.JWT_SECRET) throw new ApiError(500, "misconfigured", "JWT_SECRET is not set.");
  return new TextEncoder().encode(env.JWT_SECRET);
}

/** The cookie is a signed grant capability, so a raw link token cannot be sent as a cookie. */
async function signGrantCookie(env: Env, token: string, email: string, meetingId: string, expiresAt: number): Promise<string> {
  return new SignJWT({ tok: token, email, meetingId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .sign(cookieKey(env));
}

async function readGrantCookie(c: { env: Env }, value: string): Promise<GuestCookieClaims | null> {
  try {
    const { payload } = await jwtVerify(value, cookieKey(c.env));
    if (typeof payload.tok !== "string" || typeof payload.email !== "string" || typeof payload.meetingId !== "string") return null;
    return { tok: payload.tok, email: payload.email, meetingId: payload.meetingId };
  } catch {
    return null;
  }
}

async function setGrantCookie(
  c: Parameters<typeof setCookie>[0],
  env: Env,
  token: string,
  email: string,
  meetingId: string,
  expiresAt: number,
): Promise<void> {
  const value = await signGrantCookie(env, token, email, meetingId, expiresAt);
  setCookie(c, GUEST_COOKIE, value, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: GUEST_COOKIE_PATH,
    maxAge: Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)),
  });
}

export const guestRoutes = new Hono<{ Bindings: Env; Variables: { user?: User } }>();

guestRoutes.get("/api/guest/meetings/:id", async (c) => {
  const id = c.req.param("id");
  const queryToken = c.req.query("grant");
  const cookieValue = getCookie(c, GUEST_COOKIE);
  const cookie = cookieValue ? await readGrantCookie(c, cookieValue) : null;
  const token = queryToken || cookie?.tok;
  if (!token) throw new ApiError(404, "not_found", NOT_FOUND);

  const link = await resolveGuestLink(c.env.DB, token);
  if (!link || link.meeting.id !== id || (cookie && cookie.meetingId !== id)) {
    throw new ApiError(404, "not_found", NOT_FOUND);
  }

  const header = c.req.header("Authorization");
  let viewerId = "";
  let viewerEmail: string;
  if (header) {
    const user = await verifiedGuest(c);
    viewerId = user.id;
    viewerEmail = user.email;
  } else if (cookie) {
    viewerEmail = cookie.email;
  } else {
    throw new ApiError(401, "unauthorized", "Verify your email to open this meeting.");
  }

  requireCan({ id: viewerId, email: viewerEmail } as User, "guest.read", {
    ownerId: link.grant.ownerId,
    guestEmail: link.grant.email,
    expiresAt: link.grant.expiresAt,
    revokedAt: link.grant.revokedAt,
  });

  if (queryToken) await setGrantCookie(c, c.env, token, viewerEmail, link.meeting.id, link.grant.expiresAt);

  const db = c.env.DB;
  const minutes = await findLatestMinutes(db, link.grant.ownerId, link.meeting.id);
  const transcript = minutes
    ? await findTranscriptVersion(db, link.grant.ownerId, link.meeting.id, minutes.transcriptVersion)
    : await findLatestTranscript(db, link.grant.ownerId, link.meeting.id);
  const segments = transcript ? await listSegments(db, link.grant.ownerId, link.meeting.id, transcript.version) : [];

  const body = GuestMeetingResponseSchema.parse({
    meeting: toMeetingRow(link.meeting),
    minutes: minutes ? toMeetingMinutes(minutes, segments) : null,
    transcript: transcript ? { transcript: toTranscriptDto(transcript), segments: toTranscriptSegments(segments), highlight: null } : null,
    viewerEmail,
    sharedBy: personName(link.ownerEmail),
    canReadTranscript: link.grant.permissions.split(",").map((part) => part.trim()).includes("read"),
  });

  log("info", "guest_grant_checked", { meetingId: link.meeting.id, grantId: link.grant.id, allowed: true });
  return jsonResponse(body, 200, c.res.headers);
});
