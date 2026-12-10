// OpenAPI 3.0 JSON generated from the zod schemas each route declares. zod 4 ships its own JSON
// Schema export, so no extra dependency; the registry below is the one list of API routes.
import { z } from "zod";
import { ActionPatchSchema, ActionResponseSchema, ActionsResponseSchema } from "../schemas/actions.js";
import { AgentPatchSchema, AgentPrefsPatchSchema, AgentPrefsResponseSchema, AgentResponseSchema, OnboardingResponseSchema, OnboardingSchema, OrganizersResponseSchema } from "../schemas/agent.js";
import { ChatRequestSchema, ChatStreamEventSchema, ConversationResponseSchema, ConversationsResponseSchema, CreateConversationSchema } from "../schemas/chat.js";
import { ClientErrorSchema, PublicUserSchema } from "../schemas/index.js";
import { CodeSendSchema, CodeVerifySchema, SessionListSchema, WebTokenSchema } from "../schemas/auth.js";
import { HomeSchema } from "../schemas/home.js";
import { InboxApproveSchema, InboxDecisionResponseSchema, InboxRejectSchema, InboxResponseSchema } from "../schemas/inbox.js";
import { JoinRequestSchema, JoinResponseSchema } from "../schemas/join.js";
import { MeetingsResponseSchema } from "../schemas/meetings.js";
import {
  GuestMeetingResponseSchema,
  MeetingDetailResponseSchema,
  RecapResendSchema,
  RecapsResponseSchema,
  StopResponseSchema,
  TranscriptResponseSchema,
} from "../schemas/meeting-detail.js";
import { ScheduledCancelSchema, ScheduledResponseSchema } from "../schemas/scheduled.js";
import { DeliveryPatchSchema, DeliveryResponseSchema } from "../schemas/delivery.js";
import { UsageResponseSchema } from "../schemas/usage.js";
import {
  DeletionResponseSchema,
  MembersResponseSchema,
  MembersWriteSchema,
  PrivacyPatchSchema,
  PrivacyResponseSchema,
  WorkspaceDeleteSchema,
  WorkspacePatchSchema,
  WorkspaceResponseSchema,
} from "../schemas/workspaces.js";

export const ErrorSchema = z
  .object({ error: z.string().describe("snake_case error code"), message: z.string().describe("one plain sentence") })
  .catchall(z.unknown())
  .describe("The one error envelope (loginbase's shape plus a message).");

export interface RouteDoc {
  method: "get" | "post" | "patch" | "delete";
  path: string;
  summary: string;
  tag: string;
  auth?: "bearer" | "cookie" | "signature";
  request?: z.ZodType;
  responses: Record<number, z.ZodType | "empty">;
}

const HealthSchema = z.object({ status: z.string(), version: z.string(), checks: z.object({ db: z.string() }).optional() });
const MeSchema = z.object({ user: PublicUserSchema });
const CodeSendResponseSchema = z.object({ cooldownSeconds: z.number() });
const AuthTokenResponseSchema = WebTokenSchema;
const RefreshTokenResponseSchema = z.object({ accessToken: z.string(), expiresIn: z.number() });
const OpenApiDocumentSchema = z
  .object({ openapi: z.string(), info: z.object({ title: z.string(), version: z.string() }) })
  .catchall(z.unknown());

export const ROUTES: RouteDoc[] = [
  { method: "get", path: "/healthz", summary: "Liveness with a D1 check", tag: "system", responses: { 200: HealthSchema, 503: HealthSchema } },
  { method: "get", path: "/api/health", summary: "Liveness (v1 contract)", tag: "system", responses: { 200: HealthSchema } },
  {
    method: "post",
    path: "/api/client-errors",
    summary: "Browser error boundary report",
    tag: "system",
    request: ClientErrorSchema,
    responses: { 204: "empty", 400: ErrorSchema, 429: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/agent",
    summary: "The signed-in user's agent",
    tag: "agent",
    auth: "bearer",
    responses: { 200: AgentResponseSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "patch",
    path: "/api/agent",
    summary: "Rename the agent or change one organizer's standing policy",
    tag: "agent",
    auth: "bearer",
    request: AgentPatchSchema,
    responses: { 200: AgentResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/agent/organizers",
    summary: "The agent's approved organizers",
    tag: "agent",
    auth: "bearer",
    responses: { 200: OrganizersResponseSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "patch",
    path: "/api/agent/prefs",
    summary: "Turn the recap failure email notification on or off",
    tag: "agent",
    auth: "bearer",
    request: AgentPrefsPatchSchema,
    responses: { 200: AgentPrefsResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/onboarding",
    summary: "Create the first workspace, the agent and the consent record",
    tag: "agent",
    auth: "bearer",
    request: OnboardingSchema,
    responses: { 200: OnboardingResponseSchema, 201: OnboardingResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/home",
    summary: "The home overview: continue card, recent minutes, open actions, next occurrence and usage",
    tag: "home",
    auth: "bearer",
    responses: { 200: HomeSchema, 401: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/meetings",
    summary: "The caller's meetings newest first, 25 a page with a count",
    tag: "meetings",
    auth: "bearer",
    responses: { 200: MeetingsResponseSchema, 400: ErrorSchema, 401: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/meetings",
    summary: "Join a pasted Google Meet link now or schedule one occurrence",
    tag: "meetings",
    auth: "bearer",
    request: JoinRequestSchema,
    responses: { 200: JoinResponseSchema, 201: JoinResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 409: ErrorSchema, 429: ErrorSchema, 503: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/meetings/{id}",
    summary: "One meeting with its cited minutes, actions, audio state and capture stages",
    tag: "meetings",
    auth: "bearer",
    responses: { 200: MeetingDetailResponseSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "delete",
    path: "/api/meetings/{id}",
    summary: "Delete one meeting the caller owns",
    tag: "meetings",
    auth: "bearer",
    responses: { 204: "empty", 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/meetings/{id}/transcript",
    summary: "One transcript version with the highlighted segment",
    tag: "meetings",
    auth: "bearer",
    responses: { 200: TranscriptResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/meetings/{id}/recaps",
    summary: "Each recipient's recap delivery state",
    tag: "meetings",
    auth: "bearer",
    responses: { 200: RecapsResponseSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/meetings/{id}/recaps",
    summary: "Retry the failed recap sends of a meeting",
    tag: "meetings",
    auth: "bearer",
    request: RecapResendSchema,
    responses: { 200: RecapsResponseSchema, 401: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/meetings/{id}/stop",
    summary: "Stop a recording through the capture lifecycle",
    tag: "meetings",
    auth: "bearer",
    responses: { 200: StopResponseSchema, 401: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/meetings/{id}/audio",
    summary: "Authorized audio playback for a meeting, or the retention reason",
    tag: "meetings",
    auth: "bearer",
    responses: { 401: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema, 410: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/actions",
    summary: "The caller's actions filtered by status and owner scope, with their source",
    tag: "actions",
    auth: "bearer",
    responses: { 200: ActionsResponseSchema, 400: ErrorSchema, 401: ErrorSchema },
  },
  {
    method: "patch",
    path: "/api/actions/{id}",
    summary: "Edit, reassign or complete one action by revision",
    tag: "actions",
    auth: "bearer",
    request: ActionPatchSchema,
    responses: { 200: ActionResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/chat/conversations",
    summary: "The caller's cited chat threads with their messages and sources",
    tag: "chat",
    auth: "bearer",
    responses: { 200: ConversationsResponseSchema, 401: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/chat/conversations",
    summary: "Start a cited chat thread for all meetings or this workspace",
    tag: "chat",
    auth: "bearer",
    request: CreateConversationSchema,
    responses: { 201: ConversationResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/chat",
    summary: "Ask a question and stream a cited answer or an explicit abstention",
    tag: "chat",
    auth: "bearer",
    request: ChatRequestSchema,
    responses: { 200: ChatStreamEventSchema, 400: ErrorSchema, 401: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/guest/meetings/{id}",
    summary: "The one meeting a verified recap recipient may read under a scoped guest grant",
    tag: "guest",
    auth: "cookie",
    responses: { 200: GuestMeetingResponseSchema, 401: ErrorSchema, 403: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/usage",
    summary: "The pilot's operational limits and the capture gate",
    tag: "usage",
    auth: "bearer",
    responses: { 200: UsageResponseSchema, 401: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/me",
    summary: "The signed-in user",
    tag: "auth",
    auth: "bearer",
    responses: { 200: MeSchema, 401: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/inbox",
    summary: "The invitations the agent received, with their states",
    tag: "inbox",
    auth: "bearer",
    responses: { 200: InboxResponseSchema, 400: ErrorSchema, 401: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/inbox/{id}/approve",
    summary: "Approve an invitation into a workspace and schedule its occurrence",
    tag: "inbox",
    auth: "bearer",
    request: InboxApproveSchema,
    responses: { 200: InboxDecisionResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/inbox/{id}/reject",
    summary: "Reject an invitation so the agent never joins it",
    tag: "inbox",
    auth: "bearer",
    request: InboxRejectSchema,
    responses: { 200: InboxDecisionResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/scheduled",
    summary: "The user's upcoming occurrences by day in their time zone",
    tag: "scheduled",
    auth: "bearer",
    responses: { 200: ScheduledResponseSchema, 400: ErrorSchema, 401: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/delivery",
    summary: "The owner's recap delivery policy and history",
    tag: "delivery",
    auth: "bearer",
    responses: { 200: DeliveryResponseSchema, 401: ErrorSchema },
  },
  {
    method: "patch",
    path: "/api/delivery",
    summary: "Change the sender policy or guest link access, or suppress one recipient",
    tag: "delivery",
    auth: "bearer",
    request: DeliveryPatchSchema,
    responses: { 200: DeliveryResponseSchema, 400: ErrorSchema, 401: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/scheduled/{id}/cancel",
    summary: "Cancel one occurrence and release its unused reservation",
    tag: "scheduled",
    auth: "bearer",
    request: ScheduledCancelSchema,
    responses: { 204: "empty", 400: ErrorSchema, 401: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/workspaces",
    summary: "The workspace the caller owns or belongs to, with the caller's role and any deletion",
    tag: "workspaces",
    auth: "bearer",
    responses: { 200: WorkspaceResponseSchema, 401: ErrorSchema },
  },
  {
    method: "patch",
    path: "/api/workspaces",
    summary: "Rename the workspace or change its default time zone",
    tag: "workspaces",
    auth: "bearer",
    request: WorkspacePatchSchema,
    responses: { 200: WorkspaceResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 403: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/workspaces/members",
    summary: "The workspace's verified members and pending invitations",
    tag: "workspaces",
    auth: "bearer",
    responses: { 200: MembersResponseSchema, 401: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/workspaces/members",
    summary: "Invite one address or revoke one membership",
    tag: "workspaces",
    auth: "bearer",
    request: MembersWriteSchema,
    responses: { 200: MembersResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 403: ErrorSchema, 404: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/workspaces/privacy",
    summary: "The retention periods, the approved disclosure and the deletion state",
    tag: "workspaces",
    auth: "bearer",
    responses: { 200: PrivacyResponseSchema, 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "patch",
    path: "/api/workspaces/privacy",
    summary: "Change the retention periods or approve the recording disclosure",
    tag: "workspaces",
    auth: "bearer",
    request: PrivacyPatchSchema,
    responses: { 200: PrivacyResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 403: ErrorSchema, 409: ErrorSchema },
  },
  {
    method: "post",
    path: "/api/workspaces/delete",
    summary: "Tombstone the workspace and run its cleanup steps behind the typed name",
    tag: "workspaces",
    auth: "bearer",
    request: WorkspaceDeleteSchema,
    responses: { 202: DeletionResponseSchema, 400: ErrorSchema, 401: ErrorSchema, 403: ErrorSchema },
  },
  {
    method: "post",
    path: "/auth/web/code/send",
    summary: "Send a six-digit sign-in code",
    tag: "auth",
    request: CodeSendSchema,
    responses: { 200: CodeSendResponseSchema, 400: ErrorSchema, 429: ErrorSchema },
  },
  {
    method: "post",
    path: "/auth/web/code/verify",
    summary: "Verify the code, set the refresh cookie and return the access token",
    tag: "auth",
    request: CodeVerifySchema,
    responses: { 200: AuthTokenResponseSchema, 400: ErrorSchema, 429: ErrorSchema },
  },
  {
    method: "post",
    path: "/auth/web/refresh",
    summary: "Rotate the refresh cookie and return a new access token",
    tag: "auth",
    auth: "cookie",
    responses: { 200: RefreshTokenResponseSchema, 204: "empty", 401: ErrorSchema },
  },
  {
    method: "post",
    path: "/auth/web/logout",
    summary: "Revoke this device and clear the refresh cookie",
    tag: "auth",
    auth: "cookie",
    responses: { 204: "empty" },
  },
  {
    method: "get",
    path: "/auth/web/github/start",
    summary: "Start GitHub sign-in",
    tag: "auth",
    responses: { 302: "empty", 404: ErrorSchema },
  },
  {
    method: "get",
    path: "/auth/web/github/done",
    summary: "Finish GitHub sign-in and set the refresh cookie",
    tag: "auth",
    responses: { 302: "empty" },
  },
  {
    method: "get",
    path: "/auth/web/google/start",
    summary: "Start Google sign-in with PKCE",
    tag: "auth",
    responses: { 302: "empty", 404: ErrorSchema },
  },
  {
    method: "get",
    path: "/auth/web/google/done",
    summary: "Finish Google sign-in and set the refresh cookie",
    tag: "auth",
    responses: { 302: "empty" },
  },
  {
    method: "get",
    path: "/api/me/sessions",
    summary: "The signed-in user's live sessions",
    tag: "auth",
    auth: "bearer",
    responses: { 200: SessionListSchema, 401: ErrorSchema },
  },
  {
    method: "post",
    path: "/auth/web/logout-all",
    summary: "Revoke every session of the signed-in user and clear the cookie",
    tag: "auth",
    auth: "cookie",
    responses: { 204: "empty", 403: ErrorSchema },
  },
  {
    method: "post",
    path: "/auth/web/sessions/{id}/revoke",
    summary: "Revoke one of the signed-in user's sessions",
    tag: "auth",
    auth: "bearer",
    responses: { 204: "empty", 401: ErrorSchema, 404: ErrorSchema },
  },
  {
    method: "get",
    path: "/api/openapi.json",
    summary: "This OpenAPI document",
    tag: "system",
    responses: { 200: OpenApiDocumentSchema },
  },
];

function jsonSchema(schema: z.ZodType, io: "input" | "output"): Record<string, unknown> {
  return z.toJSONSchema(schema, { target: "openapi-3.0", io, unrepresentable: "any" }) as Record<string, unknown>;
}

export function buildOpenApi(version: string, serverUrl: string): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of ROUTES) {
    const operation: Record<string, unknown> = {
      summary: route.summary,
      tags: [route.tag],
      operationId: `${route.method}_${route.path.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "")}`,
      responses: Object.fromEntries(
        Object.entries(route.responses).map(([status, schema]) => [
          status,
          schema === "empty"
            ? { description: "No content" }
            : { description: Number(status) < 400 ? "OK" : "Error", content: { "application/json": { schema: jsonSchema(schema, "output") } } },
        ]),
      ),
    };
    const params = [...route.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    if (params.length) operation.parameters = params;
    if (route.request) operation.requestBody = { required: true, content: { "application/json": { schema: jsonSchema(route.request, "input") } } };
    if (route.auth === "bearer") operation.security = [{ bearerAuth: [] }];
    if (route.auth === "cookie") operation.security = [{ sessionCookie: [] }];
    if (route.auth === "signature") operation.security = [{ signature: [] }];
    paths[route.path] ??= {};
    paths[route.path]![route.method] = operation;
  }
  return {
    openapi: "3.0.3",
    info: {
      title: "MeetScript API",
      version,
      description: "Every error answers { error: <code>, message, ...fields }. Every response carries X-Request-Id.",
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        sessionCookie: { type: "apiKey", in: "cookie", name: "MeetScript_session" },
        signature: { type: "apiKey", in: "header", name: "X-Signature" },
      },
      schemas: { Error: jsonSchema(ErrorSchema, "output") },
    },
    paths,
  };
}
