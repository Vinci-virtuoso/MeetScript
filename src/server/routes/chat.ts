// The cited chat routes (S-16): the caller's conversations with their messages and receipt stubs,
// a new conversation for a scope, and POST /api/chat, which reauthorizes retrieval, abstains when
// there is no evidence and streams newline-delimited JSON (start, delta, sources, done). SQL stays
// in src/db/; every read and write is owner scoped and can("chat.ask") is checked at the boundary.
import { Hono } from "hono";
import {
  countMeetings,
  createChatCitation,
  createConversation,
  createMessage,
  findConversation,
  findMeeting,
  findTranscriptSegment,
  listCitationsForConversation,
  listConversationMessages,
  listConversations,
  listWorkspaces,
  updateConversation,
  type Conversation as ConversationRow,
  type Message,
} from "../../db/index.js";
import {
  ChatRequestSchema,
  ConversationResponseSchema,
  ConversationsResponseSchema,
  CreateConversationSchema,
  type ChatCandidate,
  type ChatMessage,
  type ChatSource,
  type Conversation,
} from "../../schemas/chat.js";
import { abstentionText, answerChunks, generateAnswer, retrieveEvidence } from "../chat.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { ApiError, jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";
import { parseBody } from "../validate.js";

export const chatRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const encoder = new TextEncoder();

function line(event: unknown): Uint8Array {
  return encoder.encode(`${JSON.stringify(event)}\n`);
}

async function sourceFromCitation(db: D1Database, ownerId: string, citation: { meetingId: string; segmentId: string }): Promise<ChatSource | null> {
  const segment = await findTranscriptSegment(db, ownerId, citation.segmentId);
  if (!segment) return null;
  const meeting = await findMeeting(db, ownerId, citation.meetingId);
  if (!meeting) return null;
  return {
    meetingId: meeting.id,
    meetingTitle: meeting.title,
    segmentId: segment.id,
    seconds: Math.floor(segment.startsMs / 1000),
    quote: segment.text,
    speaker: segment.speaker || null,
    date: meeting.startsAt ?? meeting.updatedAt,
  };
}

async function presentMessage(db: D1Database, ownerId: string, message: Message, sources: ChatSource[]): Promise<ChatMessage> {
  return {
    id: message.id,
    role: message.role === "assistant" ? "assistant" : "user",
    body: message.body,
    abstained: message.role === "assistant" && sources.length === 0,
    sources,
    candidates: [],
    createdAt: message.createdAt,
  };
}

async function presentConversation(db: D1Database, ownerId: string, conversation: ConversationRow): Promise<Conversation> {
  const messages = await listConversationMessages(db, ownerId, conversation.id, 100);
  const citations = await listCitationsForConversation(db, ownerId, conversation.id);
  const byMessage = new Map<string, ChatSource[]>();
  for (const citation of citations) {
    const source = await sourceFromCitation(db, ownerId, citation);
    if (!source) continue;
    const list = byMessage.get(citation.messageId) ?? [];
    if (!list.some((item) => item.segmentId === source.segmentId)) list.push(source);
    byMessage.set(citation.messageId, list);
  }
  const presented: ChatMessage[] = [];
  for (const message of messages) {
    presented.push(await presentMessage(db, ownerId, message, byMessage.get(message.id) ?? []));
  }
  return {
    id: conversation.id,
    scope: conversation.scope === "workspace" ? "workspace" : "all",
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    messages: presented,
  };
}

chatRoutes.get("/api/chat/conversations", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "chat.ask", { ownerId: user.id });
  const conversations = await listConversations(c.env.DB, user.id, 20);
  const meetingCount = await countMeetings(c.env.DB, user.id);
  const workspace = (await listWorkspaces(c.env.DB, user.id, 1))[0] ?? null;
  const presented: Conversation[] = [];
  for (const conversation of conversations) presented.push(await presentConversation(c.env.DB, user.id, conversation));
  return jsonResponse(ConversationsResponseSchema.parse({ conversations: presented, meetingCount, workspaceName: workspace?.name ?? null }));
});

chatRoutes.post("/api/chat/conversations", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "chat.ask", { ownerId: user.id });
  const body = await parseBody(c.req.raw, CreateConversationSchema);
  const workspace = (await listWorkspaces(c.env.DB, user.id, 1))[0];
  if (!workspace) {
    throw new ApiError(409, "workspace_required", "Create a workspace before asking about meetings.");
  }
  const conversation = await createConversation(c.env.DB, {
    ownerId: user.id,
    workspaceId: workspace.id,
    scope: body.scope,
    title: "New conversation",
  });
  return jsonResponse(
    ConversationResponseSchema.parse({
      conversation: {
        id: conversation.id,
        scope: conversation.scope,
        title: conversation.title,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
        messages: [],
      },
    }),
    201,
  );
});

chatRoutes.post("/api/chat", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "chat.ask", { ownerId: user.id });
  const body = await parseBody(c.req.raw, ChatRequestSchema);

  const db = c.env.DB;
  const conversation = await findConversation(db, user.id, body.conversationId);
  if (!conversation) {
    throw new ApiError(409, "conversation_unavailable", "This conversation is not available. Start a new one.");
  }

  await createMessage(db, {
    ownerId: user.id,
    workspaceId: conversation.workspaceId,
    conversationId: conversation.id,
    role: "user",
    body: body.question,
  });

  const evidence = await retrieveEvidence(db, user.id, conversation, body.question);
  const abstained = evidence.sources.length === 0;
  const answer = abstained
    ? abstentionText(evidence.terms, evidence.candidates)
    : await generateAnswer(c.env.AI, c.env.AI_MODEL, body.question, evidence.sources);

  const assistant = await createMessage(db, {
    ownerId: user.id,
    workspaceId: conversation.workspaceId,
    conversationId: conversation.id,
    role: "assistant",
    body: answer,
  });

  for (const source of evidence.sources) {
    await createChatCitation(db, {
      ownerId: user.id,
      workspaceId: conversation.workspaceId,
      conversationId: conversation.id,
      messageId: assistant.id,
      meetingId: source.meetingId,
      segmentId: source.segmentId,
      label: source.meetingTitle,
    });
  }

  if (conversation.title === "New conversation") {
    await updateConversation(db, user.id, conversation.id, { title: body.question.slice(0, 80) });
  }

  const chunks = answerChunks(answer);
  const candidates: ChatCandidate[] = evidence.candidates;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        line({
          type: "start",
          conversationId: conversation.id,
          messageId: assistant.id,
          searchedMeetings: evidence.searchedMeetings,
          foundMeetings: evidence.foundMeetings,
          reading: evidence.sources.length,
        }),
      );
      for (const chunk of chunks) controller.enqueue(line({ type: "delta", delta: chunk }));
      controller.enqueue(line({ type: "sources", sources: evidence.sources }));
      controller.enqueue(
        line({
          type: "done",
          messageId: assistant.id,
          abstained,
          searchedMeetings: evidence.searchedMeetings,
          foundMeetings: evidence.foundMeetings,
          candidates,
        }),
      );
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
});
