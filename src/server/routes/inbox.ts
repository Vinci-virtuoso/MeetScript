// /api/inbox, /api/inbox/:id/approve and /api/inbox/:id/reject: the agent inbox (S-19). The list is
// the caller's own deliveries, newest first. An approval records the organizer identity, the
// workspace, the event revision, the consent policy and the recipient-list version, binds the event
// to the workspace and schedules the occurrence. A malformed or ambiguous invitation is held and
// answers 409; nothing is scheduled without the owner. SQL stays in src/db/.
import { Hono } from "hono";
import { acceptChangeProposal } from "../../db/inbox.js";
import { approveInvitation } from "../../db/approveInvitation.js";
import {
  rejectInvitation,
  findInboxInvitation,
  findInvitationApproval,
  findMeetingOccurrenceByEvent,
  findWorkspace,
  listInboxInvitations,
  countInboxInvitations,
  type InboxInvitation,
  type InvitationApproval,
} from "../../db/index.js";
import {
  INBOX_PAGE_SIZE,
  INBOX_STATES,
  InboxApproveSchema,
  InboxQuerySchema,
  InboxRejectSchema,
  decodeInboxCursor,
  encodeInboxCursor,
  type InboxInvitationDto,
  type InboxOccurrenceDto,
  type InboxState,
} from "../../schemas/inbox.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { personName } from "../dto.js";
import { ApiError, jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";
import { parseBody, parseQuery } from "../validate.js";

export const inboxRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** The approval a second identical request reads back instead of scheduling twice. */
interface ApprovalState {
  approval: InvitationApproval;
  occurrence: InboxOccurrenceDto | null;
}

function domainOf(address: string | null | undefined): string | null {
  if (!address) return null;
  const at = address.lastIndexOf("@");
  return at === -1 ? null : address.slice(at + 1).toLowerCase();
}

/** One row the S-19 list and detail render. Another owner's row never reaches this function. */
function toDto(invitation: InboxInvitation, ownerEmail: string): InboxInvitationDto {
  const state = (INBOX_STATES as readonly string[]).includes(invitation.state) ? (invitation.state as InboxState) : "received";
  const fromDomain = domainOf(invitation.fromAddress);
  const ownerDomain = domainOf(ownerEmail);
  const approvedBy = invitation.approvedAt ? (personName(ownerEmail) ?? ownerEmail) : null;
  return {
    id: invitation.id,
    state,
    fromName: invitation.fromName ?? personName(invitation.fromAddress) ?? invitation.fromAddress,
    fromAddress: invitation.fromAddress,
    subject: invitation.subject,
    title: invitation.title,
    receivedAt: invitation.receivedAt,
    organizerEmail: invitation.organizerEmail,
    organizerDomain: invitation.organizerDomain,
    organizerSignedBy: null,
    changeProposal: invitation.changeProposal,
    newOrganizer: invitation.newOrganizer,
    external: fromDomain !== null && ownerDomain !== null && fromDomain !== ownerDomain,
    startsAtUtc: invitation.startsAtUtc,
    endsAtUtc: invitation.endsAtUtc,
    timezone: invitation.timezone,
    meetUrl: invitation.meetUrl,
    meetLinks: invitation.meetLinks,
    calendarUid: invitation.calendarUid,
    sequence: invitation.sequence,
    recipientCount: invitation.recipients.length,
    recipientListId: invitation.recipientListId,
    recipientListRevision: invitation.recipientListRevision,
    issue: invitation.issue,
    workspaceId: invitation.workspaceId,
    workspaceName: invitation.workspaceName,
    eventId: invitation.eventId,
    eventRevision: invitation.eventRevision,
    approvedAt: invitation.approvedAt,
    approvedBy,
    consentVersion: invitation.consentVersion,
  };
}

async function dtoFor(c: { env: Env }, ownerId: string, ownerEmail: string, id: string): Promise<InboxInvitationDto> {
  const invitation = await findInboxInvitation(c.env.DB, ownerId, id);
  if (!invitation) throw new ApiError(404, "not_found", "There is no invitation with this id.");
  return toDto(invitation, ownerEmail);
}

async function existingDecision(db: D1Database, ownerId: string, invitationId: string): Promise<ApprovalState | null> {
  const approval = await findInvitationApproval(db, ownerId, invitationId);
  if (!approval) return null;
  const occurrence = approval.eventId ? await findMeetingOccurrenceByEvent(db, ownerId, approval.eventId) : null;
  return {
    approval,
    occurrence: occurrence
      ? {
          id: occurrence.id,
          workspaceId: occurrence.workspaceId,
          eventId: occurrence.eventId,
          startsAtUtc: occurrence.startsAtUtc,
          endsAtUtc: occurrence.endsAtUtc,
          state: occurrence.state,
        }
      : null,
  };
}

inboxRoutes.get("/api/inbox", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "inbox.write", { ownerId: user.id });
  const query = parseQuery(c.req.raw, InboxQuerySchema);

  let offset = 0;
  if (query.cursor) {
    const decoded = decodeInboxCursor(query.cursor);
    if (decoded === null) {
      throw new ApiError(400, "validation_error", "The query is not valid.", {
        issues: [{ path: "cursor", message: "The page cursor is not valid." }],
      });
    }
    offset = decoded;
  }

  const rows = await listInboxInvitations(c.env.DB, user.id, INBOX_PAGE_SIZE, offset);
  const count = await countInboxInvitations(c.env.DB, user.id);
  const nextOffset = offset + rows.length;
  return jsonResponse({
    rows: rows.map((row) => toDto(row, user.email)),
    nextCursor: nextOffset < count ? encodeInboxCursor(nextOffset) : null,
  });
});

inboxRoutes.post("/api/inbox/:id/approve", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "inbox.write", { ownerId: user.id });
  const id = c.req.param("id");
  const body = await parseBody(c.req.raw, InboxApproveSchema);
  const db = c.env.DB;

  const invitation = await findInboxInvitation(db, user.id, id);
  if (!invitation) throw new ApiError(404, "not_found", "There is no invitation with this id.");

  const workspace = await findWorkspace(db, user.id, body.workspaceId);
  if (!workspace) throw new ApiError(404, "not_found", "There is no workspace with this id.");

  if (workspace.deletedAt !== null) {
    throw new ApiError(409, "conflict", "This workspace was deleted.", { current: toDto(invitation, user.email) });
  }
  if (invitation.changeProposal) {
    const updated = await acceptChangeProposal(db, user.id, id, body.recipientListRevision, workspace.id);
    if (!updated) throw new ApiError(409, "conflict", "This change cannot be accepted as reviewed.");
    return jsonResponse({ invitation: toDto(updated, user.email), occurrence: null });
  }
  if (invitation.state === "needs_approval" || invitation.state === "received") {
    await approveInvitation(db, user.id, invitation, workspace.id, body.recipientListRevision,
      workspace.consentVersion ?? c.env.CONSENT_VERSION ?? "1");
  }
  const decided = await existingDecision(db, user.id, id);
  const current = await dtoFor(c, user.id, user.email, id);
  if (current.state === "accepted" && current.workspaceId === workspace.id && current.recipientListRevision === body.recipientListRevision &&
      decided?.approval.recipientListId === current.recipientListId && decided?.occurrence) {
    return jsonResponse({ invitation: current, occurrence: decided.occurrence });
  }
  throw new ApiError(409, "conflict", "This invitation cannot be approved as reviewed. Check the current details and workspace.", { current });
});

inboxRoutes.post("/api/inbox/:id/reject", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "inbox.write", { ownerId: user.id });
  const id = c.req.param("id");
  await parseBody(c.req.raw, InboxRejectSchema);

  const next = await rejectInvitation(c.env.DB, user.id, id);
  if (!next) throw new ApiError(404, "not_found", "There is no invitation with this id.");
  if (next.state === "accepted") {
    throw new ApiError(409, "conflict", "This invitation is already approved. Cancel the meeting instead.");
  }

  return jsonResponse({ invitation: toDto(next, user.email), occurrence: null });
});
