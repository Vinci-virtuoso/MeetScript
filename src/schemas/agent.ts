import { z } from "zod";

/** The agent fields the API returns; owner_id and user_id stay in the repository. */
export const AgentDtoSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  address: z.string(),
  status: z.string(),
  defaultWorkspaceId: z.string().nullable(),
  organizerPolicyId: z.string().nullable(),
  revision: z.number(),
});
export type AgentDto = z.infer<typeof AgentDtoSchema>;

export const AgentResponseSchema = z.object({ agent: AgentDtoSchema });
