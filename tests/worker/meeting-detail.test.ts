// S-14 meeting detail: the versioned reads behind the page. GET /api/meetings/:id answers the
// lifecycle, the latest cited minutes with a resolved source segment, the actions and the audio
// retention, GET /api/meetings/:id/transcript answers one transcript version plus the highlighted
// segment, GET /api/meetings/:id/recaps answers each recipient's delivery state, and POST
// /api/meetings/:id/stop moves a recording to stopping. Every read is owner scoped: another user's
// meeting answers 404 on every route and never leaks a row. Retention expires the audio while the
// transcript stays readable.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createActionItem,
  createCaptureSession,
  createMeeting,
  createMinutes,
  createRecapDelivery,
  createRecordingChunk,
  createTranscript,
  createTranscriptSegment,
  createWorkspace,
  findMeeting,
  findOrCreateUser,
} from "../../src/db/index.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const DAY = 86_400_000;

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

async function actor(): Promise<Actor> {
  counter += 1;
  const email = `detail-${counter}-${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  return { token, email, userId: user.id };
}

let linkCounter = 0;

function meetCode(): string {
  linkCounter += 1;
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  return `det-${alphabet[linkCounter % 26]}${alphabet[Math.floor(linkCounter / 26) % 26]}${alphabet[(linkCounter + 7) % 26]}x`;
}

interface SeedOptions {
  title?: string;
  status?: string;
  startsAt?: number;
  audioDays?: number;
  capture?: boolean;
}

interface Seeds {
  meetingId: string;
  workspaceId: string;
  transcriptV2Id: string;
  segmentV2Cited: string;
  segmentV1Id: string;
  recordingMeetingId: string;
}

const MINUTES_BODY = {
  summary: "The team agreed to keep recording controls visible at the top of every meeting screen.",
  draft: true,
  sections: [
    {
      kind: "Decisions",
      claims: [
        {
          text: "Keep recording controls at the top of the meeting, including on mobile.",
          sources: [{ seconds: 204 }],
        },
        {
          text: "Show Unknown speaker until the audio supports a name.",
          sources: [{ seconds: 472 }, { seconds: 490 }],
        },
      ],
    },
    {
      kind: "Actions",
      claims: [
        {
          text: "Share the updated recording controls prototype.",
          owner: null,
          due: null,
          sources: [{ seconds: 221 }],
        },
      ],
    },
    { kind: "Risks", claims: [] },
  ],
};

/** A seeded meeting with two transcript versions, two minutes versions, one action and one send. */
async function seed(owner: Actor, options: SeedOptions = {}): Promise<Seeds> {
  const workspace = await createWorkspace(env.DB, {
    ownerId: owner.userId,
    name: "Product team",
    consentVersion: "draft-1",
    privacyAudioDays: options.audioDays ?? 30,
    privacyContentDays: 90,
    disclosureVersion: "draft-1",
  });
  const startsAt = options.startsAt ?? Date.now() - 3_600_000;
  const meeting = await createMeeting(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    title: options.title ?? "Product design review",
    meetUrl: `https://meet.google.com/${meetCode()}`,
    status: options.status ?? "processing",
    access: "private",
    durationMinutes: 32,
    startsAt,
    endsAt: startsAt + 1_920_000,
  });

  const transcriptV1 = await createTranscript(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 1,
    language: "en",
    model: "whisper",
  });
  const segmentV1 = await createTranscriptSegment(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 1,
    sequence: 0,
    startsMs: 3_000,
    endsMs: 12_000,
    speaker: "Priya Raman",
    text: "First pass of the transcript.",
  });

  const transcriptV2 = await createTranscript(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 2,
    language: "en",
    model: "whisper",
  });
  const cited = await createTranscriptSegment(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 2,
    sequence: 0,
    startsMs: 200_000,
    endsMs: 230_000,
    speaker: "Unknown speaker",
    text: "We agreed to put recording controls at the top of the meeting. Stop should always be visible.",
  });
  await createTranscriptSegment(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 2,
    sequence: 1,
    startsMs: 466_000,
    endsMs: 480_000,
    speaker: "Dmitri Volkov",
    text: "Until we can tell voices apart, we label them Unknown speaker.",
  });

  await createMinutes(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 1,
    transcriptVersion: 1,
    body: JSON.stringify({ ...MINUTES_BODY, summary: "First draft." }),
  });
  await createMinutes(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    version: 2,
    transcriptVersion: 2,
    body: JSON.stringify(MINUTES_BODY),
  });

  await createActionItem(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    title: "Share the updated recording controls prototype.",
    status: "open",
    revision: 1,
  });

  await createCaptureSession(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    state: options.status ?? "processing",
    startedAt: startsAt,
    endedAt: startsAt + 1_920_000,
    heartbeatAt: startsAt + 1_920_000,
  });
  await createRecordingChunk(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    sequence: 0,
    r2Key: `recordings/${meeting.id}/0.webm`,
    bytes: 1024,
    durationMs: 1_920_000,
  });

  await createRecapDelivery(env.DB, {
    ownerId: owner.userId,
    workspaceId: workspace.id,
    meetingId: meeting.id,
    recapVersion: 1,
    recipientEmail: "priya.raman@fennellabs.io",
    sendIntentId: `intent-${meeting.id}`,
    status: "failed",
    attempts: 1,
    availableAt: Date.now(),
    lastError: "Mailbox full (552).",
  });

  let recordingMeetingId = "";
  if (options.capture) {
    const recording = await createMeeting(env.DB, {
      ownerId: owner.userId,
      workspaceId: workspace.id,
      title: "Design crit: onboarding flow v3",
      meetUrl: `https://meet.google.com/${meetCode()}`,
      status: "recording",
      access: "private",
      durationMinutes: 60,
      startsAt: Date.now() - 768_000,
    });
    recordingMeetingId = recording.id;
  }

  return {
    meetingId: meeting.id,
    workspaceId: workspace.id,
    transcriptV2Id: transcriptV2.id,
    segmentV2Cited: cited.id,
    segmentV1Id: segmentV1.id,
    recordingMeetingId,
  };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the meeting detail read", () => {
  it("answers 401 on every detail route without a token", async () => {
    for (const path of ["/api/meetings/m-1", "/api/meetings/m-1/transcript", "/api/meetings/m-1/recaps"]) {
      const response = await callAndWait(path);
      expect(response.status).toBe(401);
      expectEnvelope(await json<Record<string, unknown>>(response), "unauthorized");
    }
    const stop = await callAndWait("/api/meetings/m-1/stop", { method: "POST", body: "{}" });
    expect(stop.status).toBe(401);
  });

  it("returns the lifecycle, the latest minutes with a resolved source and the action sources", async () => {
    const owner = await actor();
    const seeded = await seed(owner);

    const response = await callAndWait(`/api/meetings/${seeded.meetingId}`, {}, owner.token);
    expect(response.status).toBe(200);
    const body = await json<{
      meeting: { id: string; title: string; status: string };
      status: string;
      minutes: {
        version: number;
        transcriptVersion: number;
        body: { summary: string; sections: { kind: string; claims: { text: string; sources: { seconds: number; segmentId: string | null }[] }[] }[] };
        createdAt: number;
      } | null;
      actions: { id: string; title: string; ownerName: string | null; dueDate: number | null; status: string; seconds: number | null }[];
      audio: { state: string; expiresAt: number | null; authorized: boolean };
      capture: { state: string; elapsedSeconds: number | null; stages: { label: string; state: string }[] } | null;
      partial: unknown;
    }>(response);

    expect(body.meeting.id).toBe(seeded.meetingId);
    expect(body.status).toBe("processing");
    expect(body.minutes?.version).toBe(2);
    expect(body.minutes?.transcriptVersion).toBe(2);
    expect(body.minutes?.body.summary).toContain("recording controls visible");
    const decision = body.minutes?.body.sections[0]?.claims[0];
    expect(decision?.sources[0]).toEqual({ seconds: 204, segmentId: seeded.segmentV2Cited });
    expect(body.minutes?.body.sections.find((section) => section.kind === "Risks")).toEqual({ kind: "Risks", claims: [] });
    expect(body.actions).toHaveLength(1);
    expect(body.actions[0]).toMatchObject({ title: "Share the updated recording controls prototype.", ownerName: null, seconds: 221, status: "open" });
    expect(body.audio.state).toBe("ready");
    expect(body.audio.authorized).toBe(true);
    expect(body.capture?.state).toBe("processing");
    expect(body.capture?.stages.map((stage) => stage.label)).toContain("Writing the transcript");
    expect(body.capture?.stages.find((stage) => stage.label === "Writing the transcript")?.state).toBe("done");
  });

  it("keeps the versioned transcript reads exact and highlights the requested segment", async () => {
    const owner = await actor();
    const seeded = await seed(owner);

    const latest = await callAndWait(`/api/meetings/${seeded.meetingId}/transcript`, {}, owner.token);
    expect(latest.status).toBe(200);
    const latestBody = await json<{
      transcript: { version: number; language: string; model: string; createdAt: number };
      segments: { id: string; sequence: number; startsMs: number; endsMs: number; speaker: string; text: string }[];
      highlight: { segmentId: string; startsMs: number } | null;
    }>(latest);
    expect(latestBody.transcript.version).toBe(2);
    expect(latestBody.segments.map((segment) => segment.id)).toEqual([seeded.segmentV2Cited, expect.any(String)]);
    expect(latestBody.segments[0]?.speaker).toBe("Unknown speaker");
    expect(latestBody.highlight).toBeNull();

    const first = await callAndWait(`/api/meetings/${seeded.meetingId}/transcript?version=1`, {}, owner.token);
    const firstBody = await json<{ transcript: { version: number }; segments: { id: string }[] }>(first);
    expect(firstBody.transcript.version).toBe(1);
    expect(firstBody.segments.map((segment) => segment.id)).toEqual([seeded.segmentV1Id]);

    const cited = await callAndWait(`/api/meetings/${seeded.meetingId}/transcript?version=2&segment=204`, {}, owner.token);
    const citedBody = await json<{ highlight: { segmentId: string; startsMs: number } | null }>(cited);
    expect(citedBody.highlight).toEqual({ segmentId: seeded.segmentV2Cited, startsMs: 200_000 });

    const missing = await callAndWait(`/api/meetings/${seeded.meetingId}/transcript?version=9`, {}, owner.token);
    expect(missing.status).toBe(404);
    expectEnvelope(await json<Record<string, unknown>>(missing), "not_found");
  });

  it("returns each recipient's delivery state and requeues a failed send on retry", async () => {
    const owner = await actor();
    const seeded = await seed(owner);

    const response = await callAndWait(`/api/meetings/${seeded.meetingId}/recaps`, {}, owner.token);
    expect(response.status).toBe(200);
    const body = await json<{
      recap: { version: number; recipientListVersion: number | null } | null;
      deliveries: { id: string; recipientEmail: string; recipientName: string | null; status: string; attempts: number; lastError: string | null }[];
    }>(response);
    expect(body.deliveries).toHaveLength(1);
    expect(body.deliveries[0]).toMatchObject({
      recipientEmail: "priya.raman@fennellabs.io",
      recipientName: "Priya Raman",
      status: "failed",
      attempts: 1,
      lastError: "Mailbox full (552).",
    });

    const retry = await callAndWait(
      `/api/meetings/${seeded.meetingId}/recaps`,
      { method: "POST", body: JSON.stringify({ resend: true }) },
      owner.token,
    );
    expect(retry.status).toBe(200);
    const retried = await json<{ deliveries: { status: string; attempts: number }[] }>(retry);
    expect(retried.deliveries[0]?.status).toBe("queued");
    expect(retried.deliveries[0]?.attempts).toBe(1);
  });

  it("stops a recording through the lifecycle and refuses an illegal transition", async () => {
    const owner = await actor();
    const seeded = await seed(owner, { capture: true });

    const stop = await callAndWait(`/api/meetings/${seeded.recordingMeetingId}/stop`, { method: "POST", body: "{}" }, owner.token);
    expect(stop.status).toBe(200);
    const stopped = await json<{ status: string }>(stop);
    expect(stopped.status).toBe("stopping");
    const row = await findMeeting(env.DB, owner.userId, seeded.recordingMeetingId);
    expect(row?.status).toBe("stopping");

    const again = await callAndWait(`/api/meetings/${seeded.recordingMeetingId}/stop`, { method: "POST", body: "{}" }, owner.token);
    expect(again.status).toBe(409);
    const conflict = await json<Record<string, unknown>>(again);
    expectEnvelope(conflict, "not_recording");
  });

  it("answers 404 for another owner's meeting on every route and changes nothing", async () => {
    const owner = await actor();
    const stranger = await actor();
    const seeded = await seed(owner, { capture: true });

    for (const [path, init] of [
      [`/api/meetings/${seeded.meetingId}`, {}],
      [`/api/meetings/${seeded.meetingId}/transcript`, {}],
      [`/api/meetings/${seeded.meetingId}/recaps`, {}],
      [`/api/meetings/${seeded.meetingId}/recaps`, { method: "POST", body: JSON.stringify({ resend: true }) }],
      [`/api/meetings/${seeded.meetingId}/stop`, { method: "POST", body: "{}" }],
    ] as const) {
      const response = await callAndWait(path, init, stranger.token);
      expect(response.status, path).toBe(404);
      expectEnvelope(await json<Record<string, unknown>>(response), "not_found");
    }

    const still = await findMeeting(env.DB, owner.userId, seeded.meetingId);
    expect(still?.status).toBe("processing");
  });

  it("says the audio expired under retention while the transcript stays readable", async () => {
    const owner = await actor();
    const seeded = await seed(owner, { startsAt: Date.now() - 45 * DAY, status: "ready", audioDays: 30 });

    const detail = await callAndWait(`/api/meetings/${seeded.meetingId}`, {}, owner.token);
    const body = await json<{ audio: { state: string; expiresAt: number | null }; minutes: { version: number } | null }>(detail);
    expect(body.audio.state).toBe("expired");
    expect(body.audio.expiresAt).toBeLessThan(Date.now());
    expect(body.minutes?.version).toBe(2);

    const transcript = await callAndWait(`/api/meetings/${seeded.meetingId}/transcript`, {}, owner.token);
    expect(transcript.status).toBe(200);
  });
});
