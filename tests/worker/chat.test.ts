// S-16 Chat: the cited answer route behind requireUser() and can("chat.ask"). The tests cover owner
// scope, the abstention when no passage answers the question, the stream contract (NDJSON start,
// delta, sources and done events), the persistence of the assistant message and its citations, and
// the validation envelope. Retrieval reauthorizes every candidate against D1, so another user's
// transcript can never become a source.
import { env } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createMeeting,
  createTranscript,
  createTranscriptSegment,
  createWorkspace,
  findOrCreateUser,
  listChatCitations,
  listConversationMessages,
} from "../../src/db/index.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";

async function call(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("Origin", ORIGIN);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  return worker.fetch(new Request(`${ORIGIN}${path}`, { ...init, method, headers }), env as never, {
    waitUntil() {},
    passThroughOnException() {},
  } as never);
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
  const email = `chat-${counter}-${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  return { token, email, userId: user.id };
}

let linkCounter = 0;

async function workspace(owner: Actor) {
  return createWorkspace(env.DB, {
    ownerId: owner.userId,
    name: "Product team",
    consentVersion: "draft-1",
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: "draft-1",
  });
}

interface SeedSegment {
  text: string;
  seconds: number;
  speaker?: string;
}

/** One ready meeting, its transcript and the passages the question may cite. */
async function seedMeeting(owner: Actor, title: string, segments: SeedSegment[], workspaceId?: string) {
  linkCounter += 1;
  const ws = workspaceId ? { id: workspaceId } : await workspace(owner);
  const meeting = await createMeeting(env.DB, {
    ownerId: owner.userId,
    workspaceId: ws.id,
    title,
    meetUrl: `https://meet.google.com/cha-t${String(linkCounter).padStart(3, "0")}-xyz`,
    status: "ready",
    access: "private",
    durationMinutes: 30,
    startsAt: Date.parse("2026-12-07T10:00:00Z"),
    endsAt: Date.parse("2026-12-07T10:30:00Z"),
  });
  await createTranscript(env.DB, {
    ownerId: owner.userId,
    workspaceId: ws.id,
    meetingId: meeting.id,
    version: 1,
    language: "en",
    model: "whisper",
  });
  for (const [index, segment] of segments.entries()) {
    await createTranscriptSegment(env.DB, {
      ownerId: owner.userId,
      workspaceId: ws.id,
      meetingId: meeting.id,
      version: 1,
      sequence: index,
      startsMs: segment.seconds * 1000,
      endsMs: segment.seconds * 1000 + 6_000,
      speaker: segment.speaker ?? "Unknown speaker",
      text: segment.text,
    });
  }
  return { meeting, workspaceId: ws.id };
}

async function createConversation(token: string, scope = "all"): Promise<string> {
  const response = await call("/api/chat/conversations", { method: "POST", body: JSON.stringify({ scope }) }, token);
  expect(response.status).toBe(201);
  const body = await json<{ conversation: { id: string } }>(response);
  return body.conversation.id;
}

interface StreamEvent {
  type: string;
  delta?: string;
  sources?: Array<{ meetingId: string; segmentId: string; quote: string; seconds: number }>;
  abstained?: boolean;
  searchedMeetings?: number;
  foundMeetings?: number;
  candidates?: Array<{ meetingId: string; meetingTitle: string }>;
  messageId?: string;
}

function streamEvents(text: string): StreamEvent[] {
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as StreamEvent);
}

describe("S-16 cited chat", () => {
  let owner: Actor;

  beforeEach(async () => {
    owner = await actor();
    await workspace(owner);
  });

  it("lists only the caller's conversations and rejects another owner's thread", async () => {
    const other = await actor();
    await workspace(other);
    const mine = await createConversation(owner.token);
    const theirs = await createConversation(other.token);

    const response = await call("/api/chat/conversations", {}, owner.token);
    expect(response.status).toBe(200);
    const body = await json<{ conversations: Array<{ id: string }>; meetingCount: number }>(response);
    const ids = body.conversations.map((conversation) => conversation.id);
    expect(ids).toContain(mine);
    expect(ids).not.toContain(theirs);
    expect(body.meetingCount).toBeGreaterThanOrEqual(0);

    const cross = await call("/api/chat", { method: "POST", body: JSON.stringify({ conversationId: theirs, question: "What did we decide?" }) }, owner.token);
    expect(cross.status).toBe(409);
    const envelope = await json<Record<string, unknown>>(cross);
    expectEnvelope(envelope, "conversation_unavailable");
  });

  it("streams a cited answer from the caller's own transcript only", async () => {
    const seeded = await seedMeeting(owner, "Product design review", [
      { text: "We decided to keep the recording controls at the top of the meeting on mobile.", seconds: 204, speaker: "Priya Raman" },
      { text: "Lunch is at noon on Friday.", seconds: 900, speaker: "Dmitri Volkov" },
    ]);
    const stranger = await actor();
    const strangerMeeting = await seedMeeting(stranger, "Customer research debrief", [
      { text: "We decided to keep the recording controls at the top of the meeting on mobile.", seconds: 42, speaker: "Ana Sofia" },
    ]);

    const conversationId = await createConversation(owner.token);
    const response = await call(
      "/api/chat",
      { method: "POST", body: JSON.stringify({ conversationId, question: "What did we decide about recording controls on mobile?" }) },
      owner.token,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson");
    const events = streamEvents(await response.text());
    expect(events[0]?.type).toBe("start");
    expect(events.at(-1)?.type).toBe("done");

    const deltas = events.filter((event) => event.type === "delta").map((event) => event.delta ?? "").join("");
    expect(deltas).toContain("recording controls");
    const sourcesEvent = events.find((event) => event.type === "sources");
    expect(sourcesEvent?.sources?.length).toBeGreaterThan(0);
    expect(sourcesEvent?.sources?.every((source) => source.meetingId === seeded.meeting.id)).toBe(true);
    expect(sourcesEvent?.sources?.some((source) => source.meetingId === strangerMeeting.meeting.id)).toBe(false);
    expect(sourcesEvent?.sources?.[0]?.quote).toContain("recording controls");
    expect(sourcesEvent?.sources?.[0]?.seconds).toBe(204);

    const done = events.at(-1);
    expect(done?.abstained).toBe(false);
    expect(done?.searchedMeetings).toBeGreaterThanOrEqual(1);
    expect(done?.foundMeetings).toBeGreaterThanOrEqual(1);
    expect(done?.messageId).toBeTruthy();

    const messages = await listConversationMessages(env.DB, owner.userId, conversationId);
    expect(messages.map((message) => message.role)).toEqual(["user", "assistant"]);
    expect(messages[1]?.body.trim()).toBe(deltas.trim());
    const citations = await listChatCitations(env.DB, owner.userId);
    const saved = citations.filter((citation) => citation.messageId === done?.messageId);
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.every((citation) => citation.ownerId === owner.userId)).toBe(true);
    expect(saved.every((citation) => citation.meetingId === seeded.meeting.id)).toBe(true);
  });

  it("abstains instead of guessing when no passage answers the question", async () => {
    await seedMeeting(owner, "Product design review", [
      { text: "We decided to keep the recording controls at the top of the meeting on mobile.", seconds: 204 },
    ]);
    const conversationId = await createConversation(owner.token);
    const response = await call(
      "/api/chat",
      { method: "POST", body: JSON.stringify({ conversationId, question: "What did the board decide about quantum bananas?" }) },
      owner.token,
    );

    expect(response.status).toBe(200);
    const events = streamEvents(await response.text());
    const deltas = events.filter((event) => event.type === "delta").map((event) => event.delta ?? "").join("");
    expect(deltas).toContain("No meeting you can open answers this.");
    const sources = events.find((event) => event.type === "sources");
    expect(sources?.sources).toEqual([]);
    const done = events.at(-1);
    expect(done?.type).toBe("done");
    expect(done?.abstained).toBe(true);

    const messages = await listConversationMessages(env.DB, owner.userId, conversationId);
    expect(messages).toHaveLength(2);
    expect(messages[1]?.body).toContain("No meeting you can open answers this.");
    const citations = (await listChatCitations(env.DB, owner.userId)).filter((citation) => citation.messageId === done?.messageId);
    expect(citations).toEqual([]);
  });

  it("answers 401 without a token and 400 for an invalid question", async () => {
    const signedOut = await call("/api/chat/conversations");
    expect(signedOut.status).toBe(401);
    expectEnvelope(await json<Record<string, unknown>>(signedOut), "unauthorized");

    const conversationId = await createConversation(owner.token);
    const invalid = await call("/api/chat", { method: "POST", body: JSON.stringify({ conversationId, question: "" }) }, owner.token);
    expect(invalid.status).toBe(400);
    const body = await json<Record<string, unknown>>(invalid);
    expectEnvelope(body, "validation_error");
    expect(Array.isArray(body.issues)).toBe(true);
    expect((body.issues as Array<{ path: string }>)[0]?.path).toBe("question");

    const badScope = await call("/api/chat/conversations", { method: "POST", body: JSON.stringify({ scope: "everything" }) }, owner.token);
    expect(badScope.status).toBe(400);
    expectEnvelope(await json<Record<string, unknown>>(badScope), "validation_error");
  });
});
