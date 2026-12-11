// The agent contract shared by the server and the browser. An agent belongs to one user; the
// repository filters by owner_id, so this DTO is the only shape that crosses the boundary.
import { z } from "zod";
import { EmailSchema } from "./auth.js";

/** The agent fields the API returns; owner_id and user_id stay in the repository. */
export const AgentDtoSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  address: z.string(),
  addressStatus: z.enum(["pending", "active"]).default("active"),
  status: z.string(),
  defaultWorkspaceId: z.string().nullable(),
  /** The default workspace name, so the Agent page can show it without a second read. */
  defaultWorkspaceName: z.string().nullable().optional(),
  organizerPolicyId: z.string().nullable(),
  revision: z.number(),
  /** Epoch ms; the Agent page shows when the address was created. */
  createdAt: z.number().optional(),
  /** The owner's recap failure email opt-in; absent or false is the default off state. */
  recapFailureEmail: z.boolean().optional(),
});
export type AgentDto = z.infer<typeof AgentDtoSchema>;

/** The account's notification switches, the shape GET /api/agent and PATCH /api/agent/prefs share. */
export const AgentPrefsDtoSchema = z.object({
  recapFailureEmail: z.boolean(),
});
export type AgentPrefsDto = z.infer<typeof AgentPrefsDtoSchema>;

export const AgentPrefsResponseSchema = z.object({ prefs: AgentPrefsDtoSchema });
export type AgentPrefsResponse = z.infer<typeof AgentPrefsResponseSchema>;

/** PATCH /api/agent/prefs: the recap failure email is a switch, so it is always a boolean. */
export const AgentPrefsPatchSchema = z.object({
  recapFailureEmail: z.boolean(),
});
export type AgentPrefsPatch = z.infer<typeof AgentPrefsPatchSchema>;

export const AgentResponseSchema = z.object({ agent: AgentDtoSchema });
export type AgentResponse = z.infer<typeof AgentResponseSchema>;

/** One approved organizer: approve automatically within the limits, or ask each time. */
export const OrganizerPolicyDtoSchema = z.object({
  id: z.string(),
  organizerEmail: z.string(),
  mode: z.enum(["auto", "ask"]),
  revision: z.number(),
});
export type OrganizerPolicyDto = z.infer<typeof OrganizerPolicyDtoSchema>;

export const OrganizersResponseSchema = z.object({ organizers: z.array(OrganizerPolicyDtoSchema) });
export type OrganizersResponse = z.infer<typeof OrganizersResponseSchema>;

/** PATCH /api/agent: rename the agent or change one organizer's standing policy. */
export const AgentPatchSchema = z
  .object({
    displayName: z.string().trim().min(1, "Name your agent.").max(60, "Use 60 characters or fewer.").optional(),
    organizerPolicy: z
      .object({
        organizerEmail: EmailSchema,
        mode: z.enum(["auto", "ask"]),
      })
      .optional(),
  })
  .refine((value) => value.displayName !== undefined || value.organizerPolicy !== undefined, {
    message: "Send a display name or an organizer policy.",
    path: ["displayName"],
  });
export type AgentPatch = z.infer<typeof AgentPatchSchema>;

/** POST /api/onboarding: the first workspace and the recording disclosure approval. */
export const OnboardingSchema = z.object({
  workspaceName: z.string().trim().min(1, "Name your first workspace.").max(60, "Use 60 characters or fewer."),
  consentVersion: z.string().trim().min(1, "Approve the recording disclosure.").max(64),
});
export type Onboarding = z.infer<typeof OnboardingSchema>;

export const OnboardingWorkspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  consentVersion: z.string().nullable(),
  createdAt: z.number(),
});
export type OnboardingWorkspace = z.infer<typeof OnboardingWorkspaceSchema>;

export const OnboardingResponseSchema = z.object({
  agent: AgentDtoSchema,
  workspace: OnboardingWorkspaceSchema,
});
export type OnboardingResponse = z.infer<typeof OnboardingResponseSchema>;
