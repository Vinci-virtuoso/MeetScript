// FR-10 guest access: a source link token resolves through the verified email to one scoped,
// per-meeting grant. The read-only answer carries the meeting, its latest cited minutes and the
// transcript, never audio, another meeting or a workspace membership. A lost, wrong, expired or
// revoked grant answers the same neutral 404, so a forwarded link confirms nothing.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMeeting,
  createMinutes,
  createTranscript,
  createTranscriptSegment,
  createWorkspace,
  findMeeting,
  findOrCreateUser,
  updateMeetingGuestGrant,
} from "../../src/db/index.js";
import { createGuestGrant, hashGuestGrantToken } from "../../src/db/guest-grants.js";
import { GUEST_COOKIE, resolveGuestLink } from "../../src/server/routes/guest.js";
import { ROUTES } from "../../src/server/openapi.js";
import { GuestMeetingResponseSchema } from "../../src/schemas/meeting-detail.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const DAY = 86_400_000;

async function call(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("Origin", ORIGIN);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  const request = new Request(`${ORIGIN}${path}`, { ...init, method, headers });
  const response = await worker.fetch(request, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function expectNeutralNotFound(body: Record<string, unknown>): void {
  expect(Object.keys(body).slice(0, 2)).toEqual(["error", "message"]);
  expect(body.error).toBe("not_found");
  expect(body.message).toBe("There is no meeting with this id.");
  expect(body).not.toHaveProperty("meeting");
  expect(body).not.toHaveProperty("minutes");
}

interface Actor {
  token: string;
  email: string;
  userId: string;
}

let counter = 0;

async function actor(prefix = "guest"): Promise<Actor> {
  counter += 1;
  const email = `${prefix}.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  return { token, email, userId: user.id };
}

let linkCounter = 0;

function meetCode(): string {
  linkCounter += 1;
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  return `gst-${alphabet[linkCounter % 26]}${alphabet[Math.floor(linkCounter / 26) % 26]}${alphabet[(linkCounter + 11) % 26]}x`;
}

const MINUTES_BODY = {
  summary: "The team approved the recap and kept the recording controls visible.",
  sections: [
    {
      kind: "Decisions",
      claims: [
        {
          text: "Keep the recording controls visible at the top of every meeting.",
          sources: [{ seconds: 204 }],
        },
      ],
    },
  ],
};

interface RecappedMeeting {
  meetingId: string;
  workspaceId: string;
  transcriptVersion: number;
  minutesVersion: number;
}

async function meeting(owner: Actor, title = "Product design review"): Promise<RecappedMeeting> {
  const workspace = await createWorkspace(env.DB, {
    ownerId: owner.userId,
    name: "Product team",
    consentVersion: "draft-1",
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: "draft-1",
  });
  const startsAt = Date.now() - 3_600_000;
  const row = await createMeeting(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    title,
    meetUrl: `https://meet.google.com/${meetCode()}`,
    status: "ready",
    access: "private",
    durationMinutes: 32,
    startsAt,
    endsAt: startsAt + 1_920_000,
  });
  const transcript = await createTranscript(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: row.id,
    version: 1,
    language: "en",
    model: "whisper",
  });
  await createTranscriptSegment(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: row.id,
    version: 1,
    sequence: 0,
    startsMs: 200_000,
    endsMs: 230_000,
    speaker: "Priya Raman",
    text: "We keep the recording controls visible at the top of the meeting.",
  });
  const minutes = await createMinutes(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: row.id,
    version: 1,
    transcriptVersion: 1,
    body: JSON.stringify(MINUTES_BODY),
  });
  return {
    meetingId: row.id,
    workspaceId: workspace.id,
    transcriptVersion: transcript.version,
    minutesVersion: minutes.version,
  };
}

interface GrantSeed extends RecappedMeeting {
  owner: Actor;
  guest: Actor;
  token: string;
  grantId: string;
}

async function granted(expiresAt = Date.now() + 7 * DAY): Promise<GrantSeed> {
  const owner = await actor("owner");
  const guest = await actor("recipient");
  const seeded = await meeting(owner);
  const { grant, token } = await createGuestGrant(env.DB, {
    ownerId: owner.userId,
    workspaceId: seeded.workspaceId,
    meetingId: seeded.meetingId,
    email: guest.email,
    expiresAt,
    permissions: "read",
  });
  return { ...seeded, owner, guest, token, grantId: grant.id };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/guest/meetings/:id", () => {
  it("answers the one meeting read-only for a verified recipient with an unexpired grant", async () => {
    const seed = await granted();
    const response = await call(`/api/guest/meetings/${seed.meetingId}?grant=${encodeURIComponent(seed.token)}`, {}, seed.guest.token);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(response.headers.get("set-cookie")).toContain(`${GUEST_COOKIE}=`);

    const body = GuestMeetingResponseSchema.parse(await json(response));
    expect(Object.keys(body).sort()).toEqual(
      ["canReadTranscript", "meeting", "minutes", "sharedBy", "transcript", "viewerEmail"].sort(),
    );
    expect(body.meeting.id).toBe(seed.meetingId);
    expect(body.meeting.title).toBe("Product design review");
    expect(body.viewerEmail).toBe(seed.guest.email);
    expect(body.sharedBy).toMatch(/^Owner/);
    expect(body.canReadTranscript).toBe(true);
    expect(body.minutes?.version).toBe(seed.minutesVersion);
    expect(body.minutes?.body.sections[0]?.claims[0]?.sources[0]?.segmentId).toBeTruthy();
    expect(body.transcript?.transcript.version).toBe(seed.transcriptVersion);
    expect(body.transcript?.segments).toHaveLength(1);

    // No audio URL, no workspace membership and no second meeting ever leaves this route.
    const serialised = JSON.stringify(body).toLowerCase();
    for (const forbidden of ["audio", "r2key", "workspaceid", "membership", "meeturl", "listing"]) {
      expect(serialised).not.toContain(forbidden);
    }
  });

  it("keeps the grant in an HttpOnly cookie, so the next read needs no bearer token", async () => {
    const seed = await granted();
    const first = await call(`/api/guest/meetings/${seed.meetingId}?grant=${encodeURIComponent(seed.token)}`, {}, seed.guest.token);
    expect(first.status).toBe(200);

    const cookie = first.headers.get("set-cookie") ?? "";
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(cookie).toContain("Path=/api/guest");

    const value = new RegExp(`${GUEST_COOKIE}=([^;]+)`).exec(cookie)?.[1];
    expect(value).toBeTruthy();
    const second = await call(`/api/guest/meetings/${seed.meetingId}`, {
      headers: { Cookie: `${GUEST_COOKIE}=${value}` },
    });
    expect(second.status).toBe(200);
    expect((await json<{ meeting: { id: string } }>(second)).meeting.id).toBe(seed.meetingId);
  });

  it("answers a neutral 404 for a wrong email, a lost token, an expired grant and a revoked grant", async () => {
    const seed = await granted();
    const someoneElse = await actor("other");

    const wrongEmail = await call(`/api/guest/meetings/${seed.meetingId}?grant=${encodeURIComponent(seed.token)}`, {}, someoneElse.token);
    expect(wrongEmail.status).toBe(404);
    expectNeutralNotFound(await json<Record<string, unknown>>(wrongEmail));

    const lost = await call(`/api/guest/meetings/${seed.meetingId}?grant=${encodeURIComponent("no-such-token")}`, {}, seed.guest.token);
    expect(lost.status).toBe(404);
    expectNeutralNotFound(await json<Record<string, unknown>>(lost));

    const expiredSeed = await granted(Date.now() - 1_000);
    const expired = await call(`/api/guest/meetings/${expiredSeed.meetingId}?grant=${encodeURIComponent(expiredSeed.token)}`, {}, expiredSeed.guest.token);
    expect(expired.status).toBe(404);
    expectNeutralNotFound(await json<Record<string, unknown>>(expired));

    const revokedSeed = await granted();
    await updateMeetingGuestGrant(env.DB, revokedSeed.owner.userId, revokedSeed.grantId, { revokedAt: Date.now() });
    const revoked = await call(`/api/guest/meetings/${revokedSeed.meetingId}?grant=${encodeURIComponent(revokedSeed.token)}`, {}, revokedSeed.guest.token);
    expect(revoked.status).toBe(404);
    expectNeutralNotFound(await json<Record<string, unknown>>(revoked));

    // A revocation blocks the already issued cookie at once, not only the link.
    const cookieResponse = await call(`/api/guest/meetings/${revokedSeed.meetingId}?grant=${encodeURIComponent(revokedSeed.token)}`, {}, revokedSeed.guest.token);
    expect(cookieResponse.status).toBe(404);
  });

  it("does not answer another meeting with a valid token, and requires a verified identity", async () => {
    const seed = await granted();
    const otherMeeting = await meeting(seed.owner, "Someone else's review");

    const crossMeeting = await call(`/api/guest/meetings/${otherMeeting.meetingId}?grant=${encodeURIComponent(seed.token)}`, {}, seed.guest.token);
    expect(crossMeeting.status).toBe(404);
    expectNeutralNotFound(await json<Record<string, unknown>>(crossMeeting));

    const anonymous = await call(`/api/guest/meetings/${seed.meetingId}?grant=${encodeURIComponent(seed.token)}`);
    expect(anonymous.status).toBe(401);
    expect(Object.keys(await json<Record<string, unknown>>(anonymous)).slice(0, 2)).toEqual(["error", "message"]);

    // The token hash is what the unique index stores; the raw token never reaches the row.
    const grant = await resolveGuestLink(env.DB, seed.token);
    expect(grant?.meeting.id).toBe(seed.meetingId);
    const raw = await env.DB.prepare("SELECT grant_token_hash FROM meeting_guest_grants WHERE id = ?").bind(seed.grantId).first<{ grant_token_hash: string }>();
    expect(raw?.grant_token_hash).toBe(await hashGuestGrantToken(seed.token));
    expect(raw?.grant_token_hash).not.toBe(seed.token);
  });

  it("is listed in the OpenAPI route registry behind the grant cookie", () => {
    const route = ROUTES.find((item) => item.method === "get" && item.path === "/api/guest/meetings/{id}");
    expect(route).toBeDefined();
    expect(route?.tag).toBe("guest");
    expect(route?.auth).toBe("cookie");
    expect(route?.responses[200]).toBeDefined();
    expect(route?.responses[401]).toBeDefined();
    expect(route?.responses[403]).toBeDefined();
    expect(route?.responses[404]).toBeDefined();
  });
});
