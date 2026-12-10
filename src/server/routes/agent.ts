// /api/agent, /api/agent/organizers and /api/onboarding: the user's agent identity. The repository
// filters every read by owner_id and can() decides the action at this boundary, so another user's
// agent is never addressable and answers 404 without leaking its address. SQL stays in src/db/.
import { Hono } from "hono";
import {
  createAgent,
  createOrganizerPolicy,
  createWorkspace,
  findAgentByUserId,
  findAgentPrefs,
  findOrganizerPolicyByEmail,
  findWorkspace,
  listOrganizerPolicies,
  listWorkspaces,
  updateAgent,
  updateOrganizerPolicy,
  upsertAgentPrefs,
  type Agent,
  type OrganizerPolicy,
  type Workspace,
} from "../../db/index.js";
import {
  AgentPatchSchema,
  AgentPrefsPatchSchema,
  OnboardingSchema,
  type AgentDto,
  type AgentPrefsDto,
  type OnboardingWorkspace,
  type OrganizerPolicyDto,
} from "../../schemas/agent.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { ApiError, jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";
import { parseBody } from "../validate.js";

export const agentRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** The participant name the agent joins with; the design's suffix is part of the identity. */
const DEFAULT_DISPLAY_NAME = "MeetScript - recording";
/** Every agent address lives on the product's agent domain, never on a user's own domain. */
const AGENT_DOMAIN = "agent.meetscript.app";
const ADDRESS_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

/** A short, unambiguous local part, e.g. 7k2q9f@agent.meetscript.app. */
function newAgentAddress(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const local = Array.from(bytes, (byte) => ADDRESS_ALPHABET[byte % ADDRESS_ALPHABET.length] ?? "2").join("");
  return `${local}@${AGENT_DOMAIN}`;
}

export function toAgentDto(agent: Agent, defaultWorkspaceName: string | null = null, recapFailureEmail = false): AgentDto {
  return {
    id: agent.id,
    displayName: agent.displayName,
    address: agent.address,
    status: agent.status,
    defaultWorkspaceId: agent.defaultWorkspaceId,
    defaultWorkspaceName,
    organizerPolicyId: agent.organizerPolicyId,
    revision: agent.revision,
    createdAt: agent.createdAt,
    recapFailureEmail,
  };
}

function toPrefsDto(recapFailureEmail: boolean): AgentPrefsDto {
  return { recapFailureEmail };
}

function toOrganizerDto(policy: OrganizerPolicy): OrganizerPolicyDto {
  return {
    id: policy.id,
    organizerEmail: policy.organizerEmail,
    mode: policy.scope === "auto" ? "auto" : "ask",
    revision: policy.revision,
  };
}

function toWorkspaceDto(workspace: Workspace): OnboardingWorkspace {
  return { id: workspace.id, name: workspace.name, consentVersion: workspace.consentVersion, createdAt: workspace.createdAt };
}

/** The agent with its default workspace name and the owner's switches, the shape both screens render. */
async function presentAgent(db: D1Database, ownerId: string, agent: Agent): Promise<AgentDto> {
  const workspace = agent.defaultWorkspaceId ? await findWorkspace(db, ownerId, agent.defaultWorkspaceId) : null;
  const prefs = await findAgentPrefs(db, ownerId);
  return toAgentDto(agent, workspace?.name ?? null, prefs?.recapFailureEmail ?? false);
}

/** The workspace an already onboarded user sees: the default one, else the oldest one they own. */
async function existingWorkspace(db: D1Database, ownerId: string, agent: Agent): Promise<Workspace | null> {
  if (agent.defaultWorkspaceId) {
    const workspace = await findWorkspace(db, ownerId, agent.defaultWorkspaceId);
    if (workspace) return workspace;
  }
  const workspaces = await listWorkspaces(db, ownerId);
  return workspaces[0] ?? null;
}

agentRoutes.get("/api/agent", requireUser(), async (c) => {
  const user = c.get("user");
  const agent = await findAgentByUserId(c.env.DB, user.id, user.id);
  if (!agent) throw new ApiError(404, "not_found", "There is no agent for this account.");
  requireCan(user, "agent.read", { ownerId: agent.ownerId });
  return jsonResponse({ agent: await presentAgent(c.env.DB, user.id, agent) });
});

agentRoutes.patch("/api/agent", requireUser(), async (c) => {
  const user = c.get("user");
  const agent = await findAgentByUserId(c.env.DB, user.id, user.id);
  if (!agent) throw new ApiError(404, "not_found", "There is no agent for this account.");
  requireCan(user, "agent.write", { ownerId: agent.ownerId });

  const patch = await parseBody(c.req.raw, AgentPatchSchema);
  let next = agent;
  if (patch.displayName !== undefined) {
    next = (await updateAgent(c.env.DB, user.id, agent.id, { displayName: patch.displayName, revision: agent.revision + 1 })) ?? agent;
  }
  if (patch.organizerPolicy) {
    const email = patch.organizerPolicy.organizerEmail;
    const mode = patch.organizerPolicy.mode;
    const existing = await findOrganizerPolicyByEmail(c.env.DB, user.id, agent.id, email);
    if (existing) {
      await updateOrganizerPolicy(c.env.DB, user.id, existing.id, { scope: mode, revision: existing.revision + 1 });
    } else {
      await createOrganizerPolicy(c.env.DB, {
        ownerId: user.id,
        agentId: agent.id,
        organizerEmail: email,
        scope: mode,
        recipientMode: "approved",
        revision: 1,
      });
    }
  }
  return jsonResponse({ agent: await presentAgent(c.env.DB, user.id, next) });
});

agentRoutes.get("/api/agent/organizers", requireUser(), async (c) => {
  const user = c.get("user");
  const agent = await findAgentByUserId(c.env.DB, user.id, user.id);
  if (!agent) throw new ApiError(404, "not_found", "There is no agent for this account.");
  requireCan(user, "agent.read", { ownerId: agent.ownerId });
  const policies = await listOrganizerPolicies(c.env.DB, user.id);
  const organizers = policies.filter((policy) => policy.agentId === agent.id && policy.revokedAt === null).map(toOrganizerDto);
  return jsonResponse({ organizers });
});

// The recap failure email opt-in. One row per account and off for a new account; the write is
// owner scoped by the token and can() decides it on the loaded agent, so another account's switch is
// never addressable and answers 404.
agentRoutes.patch("/api/agent/prefs", requireUser(), async (c) => {
  const user = c.get("user");
  const agent = await findAgentByUserId(c.env.DB, user.id, user.id);
  if (!agent) throw new ApiError(404, "not_found", "There is no agent for this account.");
  requireCan(user, "agent.write", { ownerId: agent.ownerId });

  const patch = await parseBody(c.req.raw, AgentPrefsPatchSchema);
  const prefs = await upsertAgentPrefs(c.env.DB, user.id, { recapFailureEmail: patch.recapFailureEmail });
  return jsonResponse({ prefs: toPrefsDto(prefs.recapFailureEmail) });
});

agentRoutes.post("/api/onboarding", requireUser(), async (c) => {
  const user = c.get("user");
  const body = await parseBody(c.req.raw, OnboardingSchema);
  const currentVersion = (c.env as unknown as { CONSENT_VERSION?: string }).CONSENT_VERSION;
  if (currentVersion && body.consentVersion !== currentVersion) {
    throw new ApiError(400, "validation_error", "Approve the current recording disclosure.", {
      issues: [{ path: "consentVersion", message: "Approve the current recording disclosure." }],
    });
  }

  // One agent per user: a second attempt answers the existing agent instead of creating another.
  const existing = await findAgentByUserId(c.env.DB, user.id, user.id);
  if (existing) {
    let workspace = await existingWorkspace(c.env.DB, user.id, existing);
    let agent = existing;
    if (!workspace) {
      workspace = await createWorkspace(c.env.DB, {
        ownerId: user.id,
        name: body.workspaceName,
        consentVersion: body.consentVersion,
        privacyAudioDays: 30,
        privacyContentDays: 90,
        disclosureVersion: body.consentVersion,
      });
      agent = (await updateAgent(c.env.DB, user.id, existing.id, { defaultWorkspaceId: workspace.id, revision: existing.revision + 1 })) ?? existing;
    }
    return jsonResponse({ agent: await presentAgent(c.env.DB, user.id, agent), workspace: toWorkspaceDto(workspace) });
  }

  const workspace = await createWorkspace(c.env.DB, {
    ownerId: user.id,
    name: body.workspaceName,
    consentVersion: body.consentVersion,
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: body.consentVersion,
  });

  let agent: Agent;
  try {
    agent = await createAgent(c.env.DB, {
      ownerId: user.id,
      userId: user.id,
      displayName: DEFAULT_DISPLAY_NAME,
      address: newAgentAddress(),
      status: "ready",
      defaultWorkspaceId: workspace.id,
      revision: 1,
    });
  } catch (error) {
    // The unique index on agents.user_id is the one-agent invariant: a racing attempt reads the
    // agent the other request created instead of surfacing a database error.
    const raced = await findAgentByUserId(c.env.DB, user.id, user.id);
    if (!raced) throw error;
    return jsonResponse({ agent: await presentAgent(c.env.DB, user.id, raced), workspace: toWorkspaceDto(workspace) });
  }

  return jsonResponse({ agent: await presentAgent(c.env.DB, user.id, agent), workspace: toWorkspaceDto(workspace) }, 201);
});

// @public: a wrong method is answered 405 before any row is read, so no token is needed here.
agentRoutes.on(["POST", "PUT", "DELETE", "OPTIONS"], "/api/agent", () => {
  throw new ApiError(405, "method_not_allowed", "Use GET or PATCH for this route.", {}, { Allow: "GET, PATCH" });
});

// @public: the same guard for the organizer list.
agentRoutes.on(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"], "/api/agent/organizers", () => {
  throw new ApiError(405, "method_not_allowed", "Use GET for this route.", {}, { Allow: "GET" });
});

// @public: the prefs route is a PATCH only; another method answers 405 before any row is read.
agentRoutes.on(["GET", "POST", "PUT", "DELETE", "OPTIONS"], "/api/agent/prefs", () => {
  throw new ApiError(405, "method_not_allowed", "Use PATCH for this route.", {}, { Allow: "PATCH" });
});

// @public: onboarding is a POST only; a GET answers 405 before any row is read.
agentRoutes.on(["GET", "PUT", "PATCH", "DELETE", "OPTIONS"], "/api/onboarding", () => {
  throw new ApiError(405, "method_not_allowed", "Use POST for this route.", {}, { Allow: "POST" });
});
