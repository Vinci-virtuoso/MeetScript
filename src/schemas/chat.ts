// The cited chat contract shared by the server and the browser (S-16). A conversation is a scope
// plus its messages; an assistant message carries the receipt stubs that support it and abstains
// when no passage answers the question. The stream is newline-delimited JSON: a start event, delta
// events, one sources event and one done event. Nothing is shown before the server sends it.
import { z } from "zod";

export const CHAT_SCOPES = ["all", "workspace"] as const;
export type ChatScope = (typeof CHAT_SCOPES)[number];

export const ChatScopeSchema = z.enum(CHAT_SCOPES, { message: "Choose all meetings or this workspace." });

/** One receipt stub target: the meeting, the exact transcript segment and its quote. */
export const ChatSourceSchema = z.object({
  meetingId: z.string(),
  meetingTitle: z.string(),
  segmentId: z.string(),
  seconds: z.number().int().min(0),
  quote: z.string(),
  speaker: z.string().nullable(),
  date: z.number().int().nullable(),
});
export type ChatSource = z.infer<typeof ChatSourceSchema>;

/** A meeting a question mentioned without a passage that answers it, for the near-miss link. */
export const ChatCandidateSchema = z.object({
  meetingId: z.string(),
  meetingTitle: z.string(),
});
export type ChatCandidate = z.infer<typeof ChatCandidateSchema>;

export const CHAT_ROLES = ["user", "assistant"] as const;

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(CHAT_ROLES),
  body: z.string(),
  /** True only when the server found no evidence and said so instead of guessing. */
  abstained: z.boolean(),
  sources: z.array(ChatSourceSchema),
  candidates: z.array(ChatCandidateSchema),
  createdAt: z.number().int(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ConversationSchema = z.object({
  id: z.string(),
  scope: ChatScopeSchema,
  title: z.string(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  messages: z.array(ChatMessageSchema),
});
export type Conversation = z.infer<typeof ConversationSchema>;

/** GET /api/chat/conversations */
export const ConversationsResponseSchema = z.object({
  conversations: z.array(ConversationSchema),
  /** How many meetings the scope covers, for the "All N meetings" control. */
  meetingCount: z.number().int().min(0),
  workspaceName: z.string().nullable(),
});
export type ConversationsResponse = z.infer<typeof ConversationsResponseSchema>;

/** POST /api/chat/conversations */
export const CreateConversationSchema = z.object({
  scope: ChatScopeSchema.default("all"),
});
export type CreateConversation = z.infer<typeof CreateConversationSchema>;

export const ConversationResponseSchema = z.object({ conversation: ConversationSchema });
export type ConversationResponse = z.infer<typeof ConversationResponseSchema>;

/** POST /api/chat: the question and the thread it belongs to. */
export const ChatRequestSchema = z.object({
  conversationId: z.string().min(1, "Choose a conversation."),
  question: z.string().trim().min(3, "Ask a question with at least 3 characters.").max(1000, "Use 1000 characters or fewer."),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

const ChatStartEventSchema = z.object({
  type: z.literal("start"),
  conversationId: z.string(),
  messageId: z.string(),
  searchedMeetings: z.number().int().min(0),
  foundMeetings: z.number().int().min(0),
  reading: z.number().int().min(0),
});

const ChatDeltaEventSchema = z.object({
  type: z.literal("delta"),
  delta: z.string(),
});

const ChatSourcesEventSchema = z.object({
  type: z.literal("sources"),
  sources: z.array(ChatSourceSchema),
});

const ChatDoneEventSchema = z.object({
  type: z.literal("done"),
  messageId: z.string(),
  abstained: z.boolean(),
  searchedMeetings: z.number().int().min(0),
  foundMeetings: z.number().int().min(0),
  candidates: z.array(ChatCandidateSchema),
});

export const ChatStreamEventSchema = z.discriminatedUnion("type", [
  ChatStartEventSchema,
  ChatDeltaEventSchema,
  ChatSourcesEventSchema,
  ChatDoneEventSchema,
]);
export type ChatStreamEvent = z.infer<typeof ChatStreamEventSchema>;
