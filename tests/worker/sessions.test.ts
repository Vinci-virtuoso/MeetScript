// The account sessions: GET /api/me/sessions lists only the caller's live sessions, and
// POST /auth/web/logout-all revokes every one of them (loginbase's DELETE /auth/sessions/all
// in-process) and clears the cookie. Another user's sessions never appear.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { createSession, verifyAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../src/server/app.js";
import { clearDevOutbox } from "../../src/email/dev.js";

const ORIGIN = "http://127.0.0.1:8787";
const SESSION_COOKIE = "MeetScript_session";
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let ipCounter = 0;
let ip = "203.0.113.1";

beforeEach(() => {
  ipCounter += 1;
  ip = `198.51.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  clearDevOutbox();
});

async function call(path: string, init: RequestInit = {}, clientIp = ip): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (init.method && init.method !== "GET" && !headers.has("Origin")) headers.set("Origin", ORIGIN);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", clientIp);
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, { ...init, headers }), env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const post = (path: string, body: unknown, init: RequestInit = {}, clientIp = ip) =>
  call(path, { ...init, method: "POST", body: JSON.stringify(body) }, clientIp);

function cookieOf(response: Response): string | null {
  const header = response.headers.get("Set-Cookie");
  return header ? (header.split(";")[0] ?? null) : null;
}

async function lastCode(to: string): Promise<string> {
  const response = await call(`/api/dev/mail?to=${encodeURIComponent(to)}`);
  expect(response.status).toBe(200);
  const { messages } = (await response.json()) as { messages: { text: string }[] };
  expect(messages.length).toBeGreaterThan(0);
  const match = /\b(\d{6})\b/.exec(messages[0]!.text);
  if (!match) throw new Error("no code in the mail");
  return match[1]!;
}

interface SignedIn {
  accessToken: string;
  userId: string;
  sessionId: string;
  cookie: string;
  email: string;
}

/** A full email-code sign-in through the web layer, on its own address and client IP. */
async function signIn(label: string, clientIp = ip): Promise<SignedIn> {
  const email = `${label}-${ipCounter}@example.com`;
  const sent = await post("/auth/web/code/send", { email }, {}, clientIp);
  if (sent.status !== 200) throw new Error(`code send failed: ${sent.status} ${await sent.text()}`);
  const code = await lastCode(email);
  const verified = await post("/auth/web/code/verify", { email, code }, {}, clientIp);
  expect(verified.status).toBe(200);
  const body = (await verified.json()) as { accessToken: string };
  const payload = await verifyAccessToken(env.JWT_SECRET as string, body.accessToken);
  return {
    accessToken: body.accessToken,
    userId: payload.sub,
    sessionId: payload.sid,
    cookie: cookieOf(verified)!,
    email,
  };
}

function bearer(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

interface SessionBody {
  sessions: Array<{
    id: string;
    createdAt: number;
    lastUsedAt: number;
    userAgent: string | null;
    current: boolean;
  }>;
}

async function listSessions(accessToken: string): Promise<Response> {
  return call("/api/me/sessions", { headers: bearer(accessToken) });
}

async function sessionRows(userId: string, ids: string[]) {
  const { results } = await env.DB.prepare(
    `SELECT id, user_id, revoked_at FROM sessions WHERE user_id = ? ORDER BY created_at`,
  )
    .bind(userId)
    .all<{ id: string; user_id: string; revoked_at: number | null }>();
  return results.filter((row) => ids.length === 0 || ids.includes(row.id));
}

describe("GET /api/me/sessions", () => {
  it("answers 401 without a token and for an invalid token, and returns nothing then", async () => {
    const none = await call("/api/me/sessions");
    expect(none.status).toBe(401);
    expect(((await none.json()) as { error: string }).error).toBe("unauthorized");

    const bad = await call("/api/me/sessions", { headers: bearer("x.y.z") });
    expect(bad.status).toBe(401);
    expect(((await bad.json()) as { error: string }).error).toBe("invalid_token");
  });

  it("lists the caller's live sessions, marks the current one and keeps another user's out", async () => {
    const ana = await signIn("sessions-ana");
    const phone = await createSession(env.DB, {
      userId: ana.userId,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1",
      expiresAt: Date.now() + REFRESH_TTL_MS,
    });

    const response = await listSessions(ana.accessToken);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const { sessions } = (await response.json()) as SessionBody;
    expect(sessions).toHaveLength(2);
    expect(sessions.map((session) => session.id).sort()).toEqual([ana.sessionId, phone.sessionId].sort());
    const current = sessions.filter((session) => session.current);
    expect(current).toHaveLength(1);
    expect(current[0]!.id).toBe(ana.sessionId);
    expect(current[0]!.createdAt).toBeGreaterThan(0);
    expect(current[0]!.lastUsedAt).toBeGreaterThan(0);
    expect(typeof current[0]!.userAgent === "string" || current[0]!.userAgent === null).toBe(true);
    expect(sessions.find((session) => session.id === phone.sessionId)?.current).toBe(false);

    // A different account signs in on its own IP and never sees Ana's rows.
    const bo = await signIn("sessions-bo");
    const other = (await (await listSessions(bo.accessToken)).json()) as SessionBody;
    expect(other.sessions).toHaveLength(1);
    expect(other.sessions[0]!.id).toBe(bo.sessionId);
    expect(other.sessions.some((session) => session.id === ana.sessionId)).toBe(false);
    expect(other.sessions.some((session) => session.id === phone.sessionId)).toBe(false);
  });

  it("leaves a revoked session out of the list", async () => {
    const ana = await signIn("sessions-revoked");
    const extra = await createSession(env.DB, { userId: ana.userId, userAgent: "curl/8.0" });
    const revoke = await call(`/auth/web/sessions/${extra.sessionId}/revoke`, {
      method: "POST",
      headers: bearer(ana.accessToken),
    });
    expect(revoke.status).toBe(204);
    const { sessions } = (await (await listSessions(ana.accessToken)).json()) as SessionBody;
    expect(sessions.map((session) => session.id)).toEqual([ana.sessionId]);
  });

  it("revokes only the caller's own session and 404s another user's row", async () => {
    const ana = await signIn("sessions-owner");
    const bo = await signIn("sessions-other");
    const foreign = await call(`/auth/web/sessions/${bo.sessionId}/revoke`, {
      method: "POST",
      headers: bearer(ana.accessToken),
    });
    expect(foreign.status).toBe(404);
    expect(((await foreign.json()) as { error: string }).error).toBe("not_found");
    const stillThere = (await (await listSessions(bo.accessToken)).json()) as SessionBody;
    expect(stillThere.sessions.map((session) => session.id)).toEqual([bo.sessionId]);
  });
});

describe("POST /auth/web/logout-all", () => {
  it("revokes every session of the user, clears the cookie and leaves other users alone", async () => {
    const ana = await signIn("sessions-all-ana");
    const second = await createSession(env.DB, { userId: ana.userId, userAgent: "Firefox on macOS" });
    const bo = await signIn("sessions-all-bo");

    const response = await call("/auth/web/logout-all", {
      method: "POST",
      headers: { ...bearer(ana.accessToken), Cookie: ana.cookie },
    });
    expect(response.status).toBe(204);
    const cleared = response.headers.get("Set-Cookie");
    expect(cleared).toMatch(/^MeetScript_session=;/);
    expect(cleared).toMatch(/Max-Age=0/i);

    const mine = await sessionRows(ana.userId, [ana.sessionId, second.sessionId]);
    expect(mine).toHaveLength(2);
    for (const row of mine) expect(row.revoked_at).not.toBeNull();

    const theirs = await sessionRows(bo.userId, [bo.sessionId]);
    expect(theirs).toHaveLength(1);
    expect(theirs[0]!.revoked_at).toBeNull();

    // Every session row is gone from the list, and the old refresh cookie is dead.
    const after = (await (await listSessions(ana.accessToken)).json()) as SessionBody;
    expect(after.sessions).toHaveLength(0);
    const replay = await call("/auth/web/refresh", { method: "POST", headers: { Cookie: ana.cookie } });
    expect(replay.status).toBe(401);
    expect(((await replay.json()) as { error: string }).error).toBe("invalid_refresh_token");
  });

  it("clears the cookie even when the request carries no bearer token", async () => {
    const response = await call("/auth/web/logout-all", { method: "POST" });
    expect(response.status).toBe(204);
    expect(response.headers.get("Set-Cookie")).toMatch(/^MeetScript_session=;.*Max-Age=0/i);
  });
});
