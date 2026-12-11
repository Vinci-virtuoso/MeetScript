// /api/inbox, /api/inbox/:id/approve and /api/inbox/:id/reject: the agent inbox (S-19). The list is
// the caller's own deliveries, newest first. An approval records the organizer identity, the
// workspace, the event revision, the consent policy and the recipient-list version, binds the event
// to the workspace and schedules the occurrence. A malformed or ambiguous invitation is held and
// answers 409; nothing is scheduled without the owner. SQL stays in src/db/.
import { Hono } from "hono";
import {
  createInvitationApproval,
  createMeetingEvent,
  updateMeetingEvent,
  createMeetingOccurrence,
  createRecipientList,
  createRecipientListEntry,
  decideInvitation,
  findAgentByUserId,
  findInboxInvitation,
  findInvitationApproval,
  findMeetingEventByUid,
  findMeetingOccurrenceByEvent,
  findWorkspace,
  hashAddress,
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
    organizerSignedBy: invitation.organizerSignedBy,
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

  // The same decision repeated returns what the first one recorded; a different one is a conflict.
  const decided = await existingDecision(db, user.id, id);
  if (decided) {
    if (decided.approval.workspaceId === workspace.id && decided.approval.recipientListRevision === body.recipientListRevision) {
      return jsonResponse({ invitation: await dtoFor(c, user.id, user.email, id), occurrence: decided.occurrence });
    }
    throw new ApiError(409, "conflict", "This invitation was already approved with another binding.");
  }

  if (invitation.state !== "needs_approval" && invitation.state !== "received") {
    throw new ApiError(409, "conflict", "This invitation cannot be approved. Review it or reject it.");
  }
  if (invitation.startsAtUtc === null) {
    throw new ApiError(409, "conflict", "This invitation has no start time the agent can schedule.");
  }

  const agent = await findAgentByUserId(db, user.id, user.id);
  if (!agent) throw new ApiError(404, "not_found", "There is no agent for this account.");

  const startsAtUtc = invitation.startsAtUtc;
  const endsAtUtc = invitation.endsAtUtc ?? startsAtUtc + 45 * 60_000;
  const timezone = invitation.timezone ?? "UTC";
  const calendarUid = invitation.calendarUid ?? invitation.id;

  let event = await findMeetingEventByUid(db, user.id, workspace.id, calendarUid);
  if (event && (event.organizerEmail !== invitation.organizerEmail || event.agentId !== agent.id)) {
    throw new ApiError(409, "conflict", "This calendar event belongs to a different organizer or agent.");
  }
  if (invitation.recipientListRevision > 0 && invitation.recipientListRevision !== body.recipientListRevision) {
    throw new ApiError(409, "conflict", "Review the updated invitation before approving it.");
  }
  if (event && event.id === invitation.eventId) {
    event = await updateMeetingEvent(db, user.id, event.id, {
      title: invitation.title, startsAtUtc, endsAtUtc, timezone, recurrenceRule: invitation.recurrenceRule,
      revision: event.revision + 1,
    });
  }
  if (!event) {
    event = await createMeetingEvent(db, {
      ownerId: user.id,
      workspaceId: workspace.id,
      agentId: agent.id,
      calendarUid,
      organizerEmail: invitation.organizerEmail,
      source: "inbox",
      title: invitation.title,
      timezone,
      startsAtUtc,
      endsAtUtc,
      recurrenceRule: invitation.recurrenceRule,
      revision: 1,
    });
  }

  const consentVersion = workspace.consentVersion ?? (c.env as unknown as { CONSENT_VERSION?: string }).CONSENT_VERSION ?? "1";
  const fingerprint = hashAddress(`${event.id}|${invitation.recipients.join(",")}`);
  const list = await createRecipientList(db, {
    ownerId: user.id,
    workspaceId: workspace.id,
    meetingId: event.id,
    revision: body.recipientListRevision,
    fingerprint,
  });
  for (const recipient of invitation.recipients) {
    await createRecipientListEntry(db, {
      ownerId: user.id,
      listId: list.id,
      addressHash: hashAddress(recipient),
      email: recipient,
    });
  }

  const approval = await createInvitationApproval(db, {
    ownerId: user.id,
    invitationId: invitation.id,
    agentId: agent.id,
    workspaceId: workspace.id,
    organizerEmail: invitation.organizerEmail ?? invitation.fromAddress,
    eventId: event.id,
    eventRevision: event.revision,
    consentVersion,
    recipientListId: list.id,
    recipientListRevision: list.revision,
    decision: "approved",
    decidedAt: Date.now(),
  });

  const occurrence = await createMeetingOccurrence(db, {
    ownerId: user.id,
    workspaceId: workspace.id,
    eventId: event.id,
    agentId: agent.id,
    recurrenceKey: new Date(startsAtUtc).toISOString(),
    startsAtUtc,
    endsAtUtc,
    state: "scheduled",
    revision: 1,
    eventRevision: event.revision,
    consentVersion,
    meetUrl: invitation.meetUrl,
  });

  const next = await decideInvitation(db, user.id, invitation.id, "accepted", {
    workspaceId: workspace.id,
    eventId: event.id,
    recipientListId: list.id,
    recipientListRevision: list.revision,
  });
  if (!next) throw new ApiError(404, "not_found", "There is no invitation with this id.");

  return jsonResponse({
    invitation: toDto(next, user.email),
    occurrence: {
      id: occurrence.id,
      workspaceId: occurrence.workspaceId,
      eventId: occurrence.eventId,
      startsAtUtc: occurrence.startsAtUtc,
      endsAtUtc: occurrence.endsAtUtc,
      state: occurrence.state,
    },
  });
});

inboxRoutes.post("/api/inbox/:id/reject", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "inbox.write", { ownerId: user.id });
  const id = c.req.param("id");
  await parseBody(c.req.raw, InboxRejectSchema);

  const invitation = await findInboxInvitation(c.env.DB, user.id, id);
  if (!invitation) throw new ApiError(404, "not_found", "There is no invitation with this id.");
  if (invitation.state === "accepted") {
    throw new ApiError(409, "conflict", "This invitation is already approved. Cancel the meeting instead.");
  }

  const next = await decideInvitation(c.env.DB, user.id, invitation.id, "rejected");
  if (!next) throw new ApiError(404, "not_found", "There is no invitation with this id.");
  return jsonResponse({ invitation: toDto(next, user.email), occurrence: null });
});
