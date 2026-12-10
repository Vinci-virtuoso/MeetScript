// The delivery contract shared by the server and the browser (S-25). The policy is the owner's one
// row: who may receive a recap, the sender the transport uses, whether a recipient can open the
// meeting after an email code, and the suppressed addresses. The history is one row per recipient
// send of one recap version; a status is only the one the server observed. A definitive address
// failure is not retryable: the settings page offers Remove recipient instead of Retry send.
import { z } from "zod";

export const DELIVERY_SENDER_POLICIES = ["owner_approval", "approved"] as const;
export type DeliverySenderPolicy = (typeof DELIVERY_SENDER_POLICIES)[number];

export const DELIVERY_SENDER_STATUSES = ["waiting_owner_approval", "approved"] as const;

export const DELIVERY_STATUSES = ["queued", "accepted", "delivered", "failed", "suppressed"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DeliverySuppressionSchema = z.object({
  email: z.string(),
  reason: z.string().nullable(),
});
export type DeliverySuppressionDto = z.infer<typeof DeliverySuppressionSchema>;

export const DeliveryPolicyListSchema = z.object({
  id: z.string(),
  organizerEmail: z.string().nullable(),
  organizerName: z.string(),
  recipientCount: z.number().int().min(0),
  version: z.number().int().min(0),
  recipients: z.array(z.string()),
});
export type DeliveryPolicyListDto = z.infer<typeof DeliveryPolicyListSchema>;

export const DeliveryPolicySchema = z.object({
  senderPolicy: z.string(),
  senderStatus: z.string(),
  /** The address the email seam sends from, read from EMAIL_FROM. */
  senderFrom: z.string(),
  replyTo: z.string(),
  guestLinkAccess: z.boolean(),
  suppressionCount: z.number().int().min(0),
  suppressions: z.array(DeliverySuppressionSchema),
  recipientLists: z.array(DeliveryPolicyListSchema),
  revision: z.number().int().min(0),
});
export type DeliveryPolicyDto = z.infer<typeof DeliveryPolicySchema>;

export const DeliveryHistorySchema = z.object({
  id: z.string(),
  meetingId: z.string(),
  meetingTitle: z.string(),
  recipientEmail: z.string(),
  status: z.string(),
  attempts: z.number().int().min(0),
  lastError: z.string().nullable(),
  sentAt: z.number(),
  updatedAt: z.number(),
  /** False for a definitive failure the page answers with Remove recipient. */
  retryable: z.boolean(),
});
export type DeliveryHistoryDto = z.infer<typeof DeliveryHistorySchema>;

export const DeliveryResponseSchema = z.object({
  policy: DeliveryPolicySchema,
  history: z.array(DeliveryHistorySchema),
});
export type DeliveryResponse = z.infer<typeof DeliveryResponseSchema>;

export const DeliveryPatchSchema = z.object({
  senderPolicy: z.enum(DELIVERY_SENDER_POLICIES).optional(),
  guestLinkAccess: z.boolean().optional(),
  /** Remove recipient: suppress one address and its failed sends. */
  suppressRecipient: z.string().trim().min(3).max(320).optional(),
});
export type DeliveryPatch = z.infer<typeof DeliveryPatchSchema>;

/** A permanent SMTP address failure cannot be fixed by retrying: the recipient is removed instead. */
const PERMANENT_FAILURES = /\b(550|551|553)\b/;

export function deliveryRetryable(status: string, lastError: string | null): boolean {
  if (status !== "failed") return false;
  return !PERMANENT_FAILURES.test(lastError ?? "");
}

/** The sender status badge: the owner has not approved the sending domain yet. */
export function senderStatusOf(senderPolicy: string): string {
  return senderPolicy === "approved" ? "approved" : "waiting_owner_approval";
}

export function deliveryUrl(): string {
  return "/api/delivery";
}
