// The Inbox contract shared by the server and the browser (S-19). One row is one received
// invitation with its parsed fields and the owner's decision; the list is newest delivery first and
// page-cursored. The approval names the workspace and the recipient-list version the owner reviewed.
import { z } from "zod";

/** The fixed page size of the inbox list. */
export const INBOX_PAGE_SIZE = 25;

export const INBOX_STATES = ["received", "needs_approval", "accepted", "rejected", "invalid", "cancelled", "ignored"] as const;
export type InboxState = (typeof INBOX_STATES)[number];

/** GET /api/inbox?cursor= */
export const InboxQuerySchema = z.object({
  cursor: z.string().max(200, "The page cursor is not valid.").optional(),
});
export type InboxQuery = z.infer<typeof InboxQuerySchema>;

const InboxCursorSchema = z.object({ offset: z.number().int().min(0).max(1_000_000) });

function toBase64Url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string | null {
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    return atob(padded);
  } catch {
    return null;
  }
}

export function encodeInboxCursor(offset: number): string {
  return toBase64Url(JSON.stringify({ offset }));
}

/** The decoded offset, or null for a cursor this build did not produce. */
export function decodeInboxCursor(value: string): number | null {
  const raw = fromBase64Url(value);
  if (!raw) return null;
  try {
    const parsed = InboxCursorSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.offset : null;
  } catch {
    return null;
  }
}

/** One invitation: the delivery, the parsed event, the binding and the owner's approval. */
export const InboxInvitationSchema = z.object({
  id: z.string(),
  state: z.enum(INBOX_STATES),
  fromName: z.string(),
  fromAddress: z.string(),
  subject: z.string(),
  title: z.string(),
  receivedAt: z.number(),
  organizerEmail: z.string().nullable(),
  organizerDomain: z.string().nullable(),
  organizerSignedBy: z.string().nullable(),
  changeProposal: z.boolean().optional(),
  newOrganizer: z.boolean(),
  external: z.boolean(),
  startsAtUtc: z.number().nullable(),
  endsAtUtc: z.number().nullable(),
  timezone: z.string().nullable(),
  meetUrl: z.string().nullable(),
  meetLinks: z.array(z.string()),
  calendarUid: z.string().nullable(),
  sequence: z.number().nullable(),
  recipientCount: z.number(),
  recipientListId: z.string().nullable(),
  recipientListRevision: z.number(),
  issue: z.string().nullable(),
  workspaceId: z.string().nullable(),
  workspaceName: z.string().nullable(),
  eventId: z.string().nullable(),
  eventRevision: z.number().nullable(),
  approvedAt: z.number().nullable(),
  approvedBy: z.string().nullable(),
  consentVersion: z.string().nullable(),
});
export type InboxInvitationDto = z.infer<typeof InboxInvitationSchema>;

export const InboxResponseSchema = z.object({
  rows: z.array(InboxInvitationSchema),
  nextCursor: z.string().nullable(),
});
export type InboxResponse = z.infer<typeof InboxResponseSchema>;

/** POST /api/inbox/:id/approve */
export const InboxApproveSchema = z.object({
  workspaceId: z.string().trim().min(1, "Choose the workspace this invitation belongs to.").max(64),
  recipientListRevision: z
    .number()
    .int("Send the recipient-list version you reviewed.")
    .min(1, "Send the recipient-list version you reviewed.")
    .max(10_000),
});
export type InboxApprove = z.infer<typeof InboxApproveSchema>;

/** POST /api/inbox/:id/reject: the body is present so every write parses one. */
export const InboxRejectSchema = z.object({
  reason: z.string().trim().max(200, "Use 200 characters or fewer.").optional(),
});
export type InboxReject = z.infer<typeof InboxRejectSchema>;

/** The scheduled occurrence a successful approval creates. */
export const InboxOccurrenceSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  eventId: z.string(),
  startsAtUtc: z.number(),
  endsAtUtc: z.number(),
  state: z.string(),
});
export type InboxOccurrenceDto = z.infer<typeof InboxOccurrenceSchema>;

export const InboxDecisionResponseSchema = z.object({
  invitation: InboxInvitationSchema,
  occurrence: InboxOccurrenceSchema.nullable(),
});
export type InboxDecisionResponse = z.infer<typeof InboxDecisionResponseSchema>;

export function inboxUrl(cursor?: string): string {
  return cursor ? `/api/inbox?cursor=${encodeURIComponent(cursor)}` : "/api/inbox";
}

export function inboxApproveUrl(id: string): string {
  return `/api/inbox/${encodeURIComponent(id)}/approve`;
}

export function inboxRejectUrl(id: string): string {
  return `/api/inbox/${encodeURIComponent(id)}/reject`;
}
