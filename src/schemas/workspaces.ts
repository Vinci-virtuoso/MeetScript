// The workspace control schemas shared by the server and the browser (S-21 to S-24): the workspace
// itself, its members and their roles, the privacy retention and disclosure, the typed deletion and
// its cleanup steps, and the usage limits with no paid plan. The server parses every write with these
// and the page parses every response, so one shape describes the contract on both sides.
import { z } from "zod";
import { isValidTimeZone } from "./join.js";

export const WorkspaceRoleSchema = z.enum(["owner", "member", "viewer"]);
export type WorkspaceRole = z.infer<typeof WorkspaceRoleSchema>;

export const MemberStateSchema = z.enum(["active", "invited"]);
export const DeletionStepStateSchema = z.enum(["pending", "running", "done", "failed"]);
export const DeletionJobStateSchema = z.enum(["running", "failed", "complete"]);

/** The retention periods the select offers, in days. The audio never outlives the transcripts. */
export const AUDIO_RETENTION_DAYS = [7, 30, 90, 180, 365] as const;
export const CONTENT_RETENTION_DAYS = [30, 90, 180, 365] as const;

/** The disclosure versions a workspace may approve; "2" is the current copy. */
export const DISCLOSURE_VERSIONS = ["draft-1", "1", "2"] as const;
export const CURRENT_DISCLOSURE_VERSION = "2";

export function retentionLabel(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/**
 * The workspace's default time zones with a fixed short label, so the select is deterministic in
 * every viewer's locale. An unknown stored zone is still shown by its IANA name.
 */
export const WORKSPACE_TIME_ZONES: Array<{ value: string; label: string }> = [
  { value: "Europe/London", label: "Europe/London (GMT)" },
  { value: "Europe/Berlin", label: "Europe/Berlin (CET)" },
  { value: "Europe/Madrid", label: "Europe/Madrid (CET)" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Chicago", label: "America/Chicago (CT)" },
  { value: "America/Denver", label: "America/Denver (MT)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (JST)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT)" },
  { value: "Australia/Sydney", label: "Australia/Sydney (AEST)" },
  { value: "UTC", label: "UTC (UTC)" },
];

export function timeZoneLabel(zone: string): string {
  return WORKSPACE_TIME_ZONES.find((item) => item.value === zone)?.label ?? zone;
}

/** The current zone when the workspace has never stored one: the browser's, if it is a real zone. */
export function defaultTimeZone(): string {
  if (typeof Intl === "undefined") return "Europe/London";
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isValidTimeZone(zone) ? zone : "Europe/London";
}

export const DeletionStepSchema = z.object({
  key: z.string(),
  label: z.string(),
  state: DeletionStepStateSchema,
  message: z.string(),
  detail: z.string().nullable(),
});
export type DeletionStepDto = z.infer<typeof DeletionStepSchema>;

export const DeletionJobSchema = z.object({
  id: z.string(),
  state: DeletionJobStateSchema,
  complete: z.boolean(),
  startedAt: z.number(),
  completedAt: z.number().nullable(),
  requestedBy: z.string().nullable(),
  steps: z.array(DeletionStepSchema),
});
export type DeletionJobDto = z.infer<typeof DeletionJobSchema>;

export const WorkspaceSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  role: WorkspaceRoleSchema,
  canWrite: z.boolean(),
  meetingCount: z.number(),
});
export type WorkspaceSummary = z.infer<typeof WorkspaceSummarySchema>;

export const WorkspaceSettingsSchema = z.object({
  id: z.string(),
  name: z.string(),
  timeZone: z.string().nullable(),
  createdAt: z.number(),
  ownerNames: z.array(z.string()),
  role: WorkspaceRoleSchema,
  canWrite: z.boolean(),
  meetingCount: z.number(),
  memberCount: z.number(),
  deletion: DeletionJobSchema.nullable(),
});
export type WorkspaceSettings = z.infer<typeof WorkspaceSettingsSchema>;

export const WorkspaceResponseSchema = z.object({ workspace: WorkspaceSettingsSchema.nullable() });
export type WorkspaceResponse = z.infer<typeof WorkspaceResponseSchema>;

export const WorkspacePatchSchema = z
  .object({
    name: z.string().trim().min(1, "Name the workspace.").max(80, "Use 80 characters or fewer.").optional(),
    timeZone: z
      .string()
      .max(64)
      .refine(isValidTimeZone, "Choose a time zone such as Europe/London.")
      .optional(),
  })
  .refine((value) => value.name !== undefined || value.timeZone !== undefined, {
    message: "Send a workspace setting to change.",
    path: ["name"],
  });
export type WorkspacePatch = z.infer<typeof WorkspacePatchSchema>;

export const MemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: WorkspaceRoleSchema,
  state: MemberStateSchema,
  verified: z.boolean(),
  invitedAt: z.number(),
  expiresAt: z.number().nullable(),
  isYou: z.boolean(),
});
export type MemberDto = z.infer<typeof MemberSchema>;

export const MembersResponseSchema = z.object({
  members: z.array(MemberSchema),
  workspace: WorkspaceSummarySchema.nullable(),
});
export type MembersResponse = z.infer<typeof MembersResponseSchema>;

export const MemberInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Use an email address such as name@company.com.").max(254),
  role: WorkspaceRoleSchema,
});
export type MemberInvite = z.infer<typeof MemberInviteSchema>;

export const MemberRevokeSchema = z.object({ memberId: z.string().min(1), revoke: z.literal(true) });
export type MemberRevoke = z.infer<typeof MemberRevokeSchema>;

/** One route for both membership writes: an invite carries email and role, a revoke carries an id. */
export const MembersWriteSchema = z.union([MemberRevokeSchema, MemberInviteSchema]);
export type MembersWrite = z.infer<typeof MembersWriteSchema>;

export const PrivacySchema = z.object({
  audioDays: z.number(),
  contentDays: z.number(),
  disclosureVersion: z.string().nullable(),
  disclosureText: z.string(),
  disclosureApprovedBy: z.string().nullable(),
  disclosureApprovedAt: z.number().nullable(),
  meetingCount: z.number(),
  memberCount: z.number(),
  deletion: DeletionJobSchema.nullable(),
});
export type PrivacyDto = z.infer<typeof PrivacySchema>;

export const PrivacyResponseSchema = z.object({
  privacy: PrivacySchema,
  workspace: WorkspaceSummarySchema.nullable(),
});
export type PrivacyResponse = z.infer<typeof PrivacyResponseSchema>;

export const PrivacyPatchSchema = z
  .object({
    audioDays: z.number().int().optional(),
    contentDays: z.number().int().optional(),
    disclosureVersion: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.audioDays === undefined && value.contentDays === undefined && value.disclosureVersion === undefined) {
      ctx.addIssue({ code: "custom", path: ["audioDays"], message: "Send a privacy setting to change." });
      return;
    }
    if (value.audioDays !== undefined && !(AUDIO_RETENTION_DAYS as readonly number[]).includes(value.audioDays)) {
      ctx.addIssue({ code: "custom", path: ["audioDays"], message: "Keep audio for 7, 30, 90, 180 or 365 days." });
    }
    if (value.contentDays !== undefined && !(CONTENT_RETENTION_DAYS as readonly number[]).includes(value.contentDays)) {
      ctx.addIssue({
        code: "custom",
        path: ["contentDays"],
        message: "Keep transcripts and minutes for 30, 90, 180 or 365 days.",
      });
    }
    if (
      value.audioDays !== undefined &&
      value.contentDays !== undefined &&
      value.contentDays < value.audioDays
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["contentDays"],
        message: "Keep transcripts and minutes at least as long as the audio.",
      });
    }
    if (
      value.disclosureVersion !== undefined &&
      !(DISCLOSURE_VERSIONS as readonly string[]).includes(value.disclosureVersion)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["disclosureVersion"],
        message: "Approve the current recording disclosure.",
      });
    }
  });
export type PrivacyPatch = z.infer<typeof PrivacyPatchSchema>;

export const WorkspaceDeleteSchema = z.object({
  workspaceName: z.string().trim().min(1, "Type the workspace name to confirm.").max(80),
});
export type WorkspaceDelete = z.infer<typeof WorkspaceDeleteSchema>;

export const DeletionResponseSchema = z.object({
  deletionJob: DeletionJobSchema,
  workspace: WorkspaceSummarySchema,
});
export type DeletionResponse = z.infer<typeof DeletionResponseSchema>;

/** The deletion step labels a workspace purge reports, in the order it runs them. */
export const DELETION_STEP_LABELS: Array<{ key: string; label: string }> = [
  { key: "access", label: "Access" },
  { key: "scheduled", label: "Scheduled joins" },
  { key: "audio", label: "Audio" },
  { key: "content", label: "Transcripts and minutes" },
  { key: "index", label: "Search indexes" },
];
