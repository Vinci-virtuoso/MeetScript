// /api/agent: the signed-in user's agent. The repository filters by owner_id and can() decides the
// read, so another user's agent is never addressable here.
import { Hono } from "hono";
import { findAgentByUserId, type Agent } from "../../db/index.js";
import type { AgentDto } from "../../schemas/agent.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { ApiError, jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";

export const agentRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

export function toAgentDto(agent: Agent): AgentDto {
  return {
    id: agent.id,
    displayName: agent.displayName,
    address: agent.address,
    status: agent.status,
    defaultWorkspaceId: agent.defaultWorkspaceId,
    organizerPolicyId: agent.organizerPolicyId,
    revision: agent.revision,
  };
}

agentRoutes.get("/api/agent", requireUser(), async (c) => {
  const user = c.get("user");
  const agent = await findAgentByUserId(c.env.DB, user.id, user.id);
  if (!agent) throw new ApiError(404, "not_found", "There is no agent for this account.");
  requireCan(user, "agent.read", { ownerId: agent.ownerId });
  return jsonResponse({ agent: toAgentDto(agent) });
});

// @public: a wrong method is answered 405 before any row is read, so no token is needed here.
agentRoutes.on(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"], "/api/agent", () => {
  throw new ApiError(405, "method_not_allowed", "Use GET for this route.", {}, { Allow: "GET" });
});
