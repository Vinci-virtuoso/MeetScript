// S-17 Actions: the API behind the page. GET /api/actions lists the caller's actions filtered to
// open, mine or unassigned, with the owner, the due date, the status and the source offset the
// minutes gave it. PATCH /api/actions/:id validates the fields, writes only when the client's
// revision matches the row and answers 409 conflict with both versions when someone else saved
// first. Every read and write is owner scoped: another user's action answers 404 and never lists.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createActionItem,
  createMeeting,
  createMinutes,
  createWorkspace,
  findAction,
  findOrCreateUser,
} from "../../src/db/index.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const DAY = 86_400_000;
const DUE_MAYA = Date.parse("2026-12-11T00:00:00Z");
const DUE_DMITRI = Date.parse("2026-12-14T00:00:00Z");

async function callAndWait(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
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

function expectEnvelope(body: Record<string, unknown>, code: string): void {
  expect(Object.keys(body).slice(0, 2)).toEqual(["error", "message"]);
  expect(body.error).toBe(code);
  expect(typeof body.message).toBe("string");
}

interface Actor {
  token: string;
  email: string;
  userId: string;
}

let counter = 0;

async function actor(name = "actions"): Promise<Actor> {
  counter += 1;
  const email = `${name}.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  return { token, email, userId: user.id };
}

interface Row {
  id: string;
  title: string;
  ownerId: string | null;
  ownerName: string | null;
  dueDate: number | null;
  status: string;
  meetingId: string;
  meetingTitle: string;
  seconds: number | null;
  revision: number;
  updatedAt: number;
}

interface ListBody {
  rows: Row[];
  nextCursor: string | null;
}

interface Seeds {
  owner: Actor;
  maya: Actor;
  dmitri: Actor;
  workspaceId: string;
  meetingId: string;
  openMaya: string;
  openDmitri: string;
  openUnassigned: string;
  doneMaya: string;
}

const MINUTES = {
  summary: "The team split the follow-up work for the next recording controls iteration.",
  draft: true,
  sections: [
    {
      kind: "Actions",
      claims: [
        { text: "Test the source links with five participants.", owner: "Maya Okafor", sources: [{ seconds: 668 }] },
        { text: "Review the partial recording recovery flow.", owner: "Dmitri Volkov", sources: [{ seconds: 1335 }] },
        { text: "Share the updated recording controls prototype.", owner: null, sources: [{ seconds: 221 }] },
        { text: "Draft the retention notice for recap emails.", owner: null, sources: [] },
      ],
    },
  ],
};

async function seed(): Promise<Seeds> {
  const owner = await actor("maya.okafor");
  const maya = owner;
  const dmitri = await actor("dmitri.volkov");
  const workspace = await createWorkspace(env.DB, {
    ownerId: owner.userId,
    name: "Product team",
    privacyAudioDays: 30,
    privacyContentDays: 365,
  });
  const meeting = await createMeeting(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    title: "Product design review",
    meetUrl: "https://meet.google.com/act-defg-hij",
    status: "ready",
    access: "private",
    durationMinutes: 32,
    startsAt: Date.now() - DAY,
  });
  await createMinutes(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 1,
    transcriptVersion: 1,
    body: JSON.stringify(MINUTES),
  });

  const make = async (title: string, assigneeId: string | null, dueDate: number | null, status = "open") =>
    (
      await createActionItem(env.DB, {
        ownerId: owner.userId,
        workspaceId: workspace.id,
        meetingId: meeting.id,
        title,
        assigneeId,
        dueDate,
        status,
        revision: 1,
      })
    ).id;

  const openMaya = await make("Test the source links with five participants.", maya.userId, DUE_MAYA);
  const openDmitri = await make("Review the partial recording recovery flow.", dmitri.userId, DUE_DMITRI);
  const openUnassigned = await make("Share the updated recording controls prototype.", null, null);
  const doneMaya = await make("Draft the retention notice for recap emails.", maya.userId, null, "done");

  // Another owner's action must never appear in the first owner's list and must answer 404.
  const stranger = await actor();
  const strangerWorkspace = await createWorkspace(env.DB, {
    ownerId: stranger.userId,
    name: "Elsewhere",
    privacyAudioDays: 30,
    privacyContentDays: 365,
  });
  await createActionItem(env.DB, {
    ownerId: stranger.userId,
    workspaceId: strangerWorkspace.id,
    meetingId: `meeting-${stranger.userId}`,
    title: "A private action",
    status: "open",
    revision: 1,
  });

  return { owner, maya, dmitri, workspaceId: workspace.id, meetingId: meeting.id, openMaya, openDmitri, openUnassigned, doneMaya };
}

async function list(token: string, query = ""): Promise<ListBody> {
  const response = await callAndWait(`/api/actions${query}`, {}, token);
  expect(response.status).toBe(200);
  return json<ListBody>(response);
}

function byId(rows: Row[], id: string): Row | undefined {
  return rows.find((row) => row.id === id);
}

describe("GET /api/actions", () => {
  let seeds: Seeds;

  beforeEach(async () => {
    seeds = await seed();
  });

  it("lists the caller's actions filtered to open, with owner, due date, status and source", async () => {
    const body = await list(seeds.owner.token, "?status=open");
    expect(body.nextCursor).toBeNull();
    expect(body.rows.map((row) => row.id)).toEqual([seeds.openMaya, seeds.openDmitri, seeds.openUnassigned]);
    expect(body.rows.every((row) => row.status === "open")).toBe(true);

    const first = byId(body.rows, seeds.openMaya)!;
    expect(first.title).toBe("Test the source links with five participants.");
    expect(first.ownerId).toBe(seeds.maya.userId);
    expect(first.ownerName).toBeTruthy();
    expect(first.ownerName).not.toBe(seeds.maya.email);
    expect(first.dueDate).toBe(DUE_MAYA);
    expect(first.status).toBe("open");
    expect(first.meetingId).toBe(seeds.meetingId);
    expect(first.meetingTitle).toBe("Product design review");
    expect(first.seconds).toBe(668);
    expect(first.revision).toBe(1);
    expect(typeof first.updatedAt).toBe("number");

    const unassigned = byId(body.rows, seeds.openUnassigned)!;
    expect(unassigned.ownerId).toBeNull();
    expect(unassigned.ownerName).toBeNull();
    expect(unassigned.dueDate).toBeNull();
    expect(unassigned.seconds).toBe(221);
  });

  it("filters by done, mine and unassigned without leaking the other owner's row", async () => {
    const all = await list(seeds.owner.token);
    expect(all.rows).toHaveLength(4);
    expect(byId(all.rows, seeds.doneMaya)?.status).toBe("done");

    const done = await list(seeds.owner.token, "?status=done");
    expect(done.rows.map((row) => row.id)).toEqual([seeds.doneMaya]);

    const mine = await list(seeds.owner.token, "?owner=me&status=open");
    expect(mine.rows.map((row) => row.id)).toEqual([seeds.openMaya]);

    const unassigned = await list(seeds.owner.token, "?owner=unassigned");
    expect(unassigned.rows.map((row) => row.id)).toEqual([seeds.openUnassigned]);

    const both = await list(seeds.owner.token, "?status=done&owner=unassigned");
    expect(both.rows).toEqual([]);

    expect(all.rows.some((row) => row.title === "A private action")).toBe(false);
  });

  it("requires a signed-in user and validates the query", async () => {
    const unauthorized = await callAndWait("/api/actions");
    expect(unauthorized.status).toBe(401);
    expectEnvelope(await json(unauthorized), "unauthorized");

    const invalid = await callAndWait("/api/actions?status=bogus", {}, seeds.owner.token);
    expect(invalid.status).toBe(400);
    const body = await json<Record<string, unknown>>(invalid);
    expectEnvelope(body, "validation_error");
    expect(Array.isArray(body.issues)).toBe(true);
  });
});

describe("PATCH /api/actions/:id", () => {
  let seeds: Seeds;

  beforeEach(async () => {
    seeds = await seed();
  });

  async function patch(id: string, body: unknown, token = seeds.owner.token): Promise<Response> {
    return callAndWait(`/api/actions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }, token);
  }

  it("validates every field and writes nothing on a bad body", async () => {
    const cases: Array<{ body: Record<string, unknown>; path: string }> = [
      { body: { title: "   ", revision: 1 }, path: "title" },
      { body: { title: "Kept", status: "later", revision: 1 }, path: "status" },
      { body: { title: "Kept", dueDate: "2026-12-11", revision: 1 }, path: "dueDate" },
      { body: { title: "Kept", revision: 0 }, path: "revision" },
      { body: { title: "Kept" }, path: "revision" },
      { body: { revision: 1 }, path: "" },
    ];
    for (const item of cases) {
      const response = await patch(seeds.openMaya, item.body);
      expect(response.status, JSON.stringify(item.body)).toBe(400);
      const body = await json<{ error: string; issues: Array<{ path: string }> }>(response);
      expectEnvelope(body, "validation_error");
      expect(body.issues.map((issue) => issue.path)).toContain(item.path);
    }
    const unchanged = await findAction(env.DB, seeds.owner.userId, seeds.openMaya);
    expect(unchanged?.title).toBe("Test the source links with five participants.");
    expect(unchanged?.revision).toBe(1);
  });

  it("validates a new owner and only writes a real user", async () => {
    const response = await patch(seeds.openMaya, { ownerId: "not-a-user", revision: 1 });
    expect(response.status).toBe(400);
    const body = await json<{ error: string; issues: Array<{ path: string }> }>(response);
    expectEnvelope(body, "validation_error");
    expect(body.issues.map((issue) => issue.path)).toContain("ownerId");
  });

  it("saves the edit, bumps the revision and persists a completed action", async () => {
    const response = await patch(seeds.openMaya, {
      title: "Test the source links with six participants",
      ownerId: seeds.dmitri.userId,
      dueDate: DUE_DMITRI,
      status: "done",
      revision: 1,
    });
    expect(response.status).toBe(200);
    const body = await json<{ action: Row }>(response);
    expect(body.action.title).toBe("Test the source links with six participants");
    expect(body.action.ownerId).toBe(seeds.dmitri.userId);
    expect(body.action.ownerName).toBeTruthy();
    expect(body.action.dueDate).toBe(DUE_DMITRI);
    expect(body.action.status).toBe("done");
    expect(body.action.revision).toBe(2);

    const stored = await findAction(env.DB, seeds.owner.userId, seeds.openMaya);
    expect(stored?.status).toBe("done");
    expect(stored?.revision).toBe(2);

    const open = await list(seeds.owner.token, "?status=open");
    expect(byId(open.rows, seeds.openMaya)).toBeUndefined();
    const done = await list(seeds.owner.token, "?status=done");
    expect(byId(done.rows, seeds.openMaya)?.status).toBe("done");
  });

  it("answers 409 conflict with both versions and leaves the row untouched", async () => {
    const first = await patch(seeds.openMaya, { title: "Mine, edited first", revision: 1 });
    expect(first.status).toBe(200);

    const stale = await patch(seeds.openMaya, {
      title: "Mine, edited twice",
      ownerId: seeds.maya.userId,
      dueDate: DUE_MAYA,
      revision: 1,
    });
    expect(stale.status).toBe(409);
    const body = await json<{ error: string; current: Row; yours: Row }>(stale);
    expectEnvelope(body, "conflict");
    expect(body.current.id).toBe(seeds.openMaya);
    expect(body.current.title).toBe("Mine, edited first");
    expect(body.current.revision).toBe(2);
    expect(body.yours.title).toBe("Mine, edited twice");
    expect(body.yours.revision).toBe(1);
    expect(body.yours.ownerId).toBe(seeds.maya.userId);

    const stored = await findAction(env.DB, seeds.owner.userId, seeds.openMaya);
    expect(stored?.title).toBe("Mine, edited first");
    expect(stored?.revision).toBe(2);

    const keep = await patch(seeds.openMaya, {
      title: "Mine, edited twice",
      ownerId: seeds.maya.userId,
      dueDate: DUE_MAYA,
      revision: body.current.revision,
    });
    expect(keep.status).toBe(200);
    expect((await json<{ action: Row }>(keep)).action.title).toBe("Mine, edited twice");
  });

  it("answers 404 for another user's action and 401 without a session", async () => {
    const stranger = await actor();
    const response = await patch(seeds.openMaya, { title: "Hijacked", revision: 1 }, stranger.token);
    expect(response.status).toBe(404);
    expectEnvelope(await json(response), "not_found");

    const unknown = await patch("missing-action", { title: "Hijacked", revision: 1 });
    expect(unknown.status).toBe(404);

    const unauthorized = await callAndWait(`/api/actions/${seeds.openMaya}`, {
      method: "PATCH",
      body: JSON.stringify({ title: "Hijacked", revision: 1 }),
    });
    expect(unauthorized.status).toBe(401);

    const stored = await findAction(env.DB, seeds.owner.userId, seeds.openMaya);
    expect(stored?.title).toBe("Test the source links with five participants.");
  });
});
