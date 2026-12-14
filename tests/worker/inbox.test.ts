// S-19 Inbox: the parse matrix, the fingerprint dedupe, the owner scope and the approval record.
// The parser is deterministic MIME/ICS normalization with no language model in the authority path:
// a malformed, ambiguous or untrusted invitation is held as needs approval (or invalid) and never
// joins. The approval route records the organizer identity, the workspace, the event revision, the
// consent policy and the recipient-list version, and binds the invitation to the chosen workspace.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createAgent,
  createOrganizerPolicy,
  createWorkspace,
  findInvitationApproval,
  findMeetingEvent,
  findOrCreateUser,
  ingestInvitation,
  listInboxInvitations,
  listMeetingOccurrences,
} from "../../src/db/index.js";
import { parseInvitation } from "../../src/lib/invitation-parse.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const AGENT_ADDRESS = "7k2q9f@agent.meetscript.app";
const ORGANIZER = "priya.raman@fennellabs.io";
const START = Date.parse("2026-12-09T14:00:00Z");
const END = Date.parse("2026-12-09T14:45:00Z");
const CALENDAR_UID = "4c1e9b2a-7f30-4a90-9f1c-4c1e9b2a90f@google.com";
const CONSENT_VERSION = "2026-12-01";

interface IcsOptions {
  uid?: string;
  sequence?: number;
  summary?: string;
  organizer?: string | null;
  attendees?: string[];
  meet?: string[];
  rrule?: string;
  attach?: string;
  method?: string;
}

function ics(options: IcsOptions = {}): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Google Inc//Google Calendar 70.9054//EN",
    `METHOD:${options.method ?? "REQUEST"}`,
    "BEGIN:VEVENT",
    `UID:${options.uid ?? CALENDAR_UID}`,
    `SEQUENCE:${options.sequence ?? 0}`,
    `SUMMARY:${options.summary ?? "Design crit: onboarding flow v3"}`,
    "DTSTART:20261209T140000Z",
    "DTEND:20261209T144500Z",
  ];
  if (options.organizer !== null) {
    lines.push(`ORGANIZER;CN=Priya Raman:mailto:${options.organizer ?? ORGANIZER}`);
  }
  for (const attendee of options.attendees ?? [AGENT_ADDRESS, "maya.okafor@fennellabs.io"]) {
    if (attendee === AGENT_ADDRESS) lines.push(`ATTENDEE;CN=MeetScript - recording:mailto:${attendee}`);
    else lines.push(`ATTENDEE;CN=Maya Okafor:mailto:${attendee}`);
  }
  for (const link of options.meet ?? ["https://meet.google.com/rbq-tyse-mvn"]) {
    lines.push(`X-GOOGLE-CONFERENCE:${link}`);
  }
  if (options.rrule) lines.push(`RRULE:${options.rrule}`);
  if (options.attach) lines.push(`ATTACH;FILENAME=notes.ics:${options.attach}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n");
}

interface MailOptions extends IcsOptions {
  from?: string;
  fromName?: string;
  subject?: string;
  body?: string;
  icsBody?: string | null;
  extraHeaders?: string[];
}

function mail(options: MailOptions = {}): string {
  const from = options.from ?? ORGANIZER;
  const headers = [
    `From: ${options.fromName ?? "Priya Raman"} <${from}>`,
    `To: MeetScript <${AGENT_ADDRESS}>`,
    `Subject: ${options.subject ?? "Invitation: Design crit: onboarding flow v3 @ Wed 9 Dec 2026 14:00 - 14:45 (GMT)"}`,
    "Date: Wed, 9 Dec 2026 09:12:00 +0000",
    "MIME-Version: 1.0",
    ...(options.extraHeaders ?? []),
  ];
  const calendar = options.icsBody === null ? null : (options.icsBody ?? ics(options));
  const body = options.body ?? `Invitation from ${from}`;
  if (calendar === null) {
    return [...headers, 'Content-Type: text/plain; charset="UTF-8"', "", body, ""].join("\r\n");
  }
  return [
    ...headers,
    'Content-Type: multipart/mixed; boundary="invitation-boundary"',
    "",
    "--invitation-boundary",
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    body,
    "",
    "--invitation-boundary",
    'Content-Type: text/calendar; charset="UTF-8"; method=REQUEST',
    "Content-Transfer-Encoding: base64",
    "",
    btoa(calendar),
    "",
    "--invitation-boundary--",
    "",
  ].join("\r\n");
}

async function callAndWait(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("Origin", ORIGIN);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  const request = new Request(`${ORIGIN}${path}`, { ...init, method, headers });
  const response = await worker.fetch(request, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

interface Actor {
  token: string;
  email: string;
  userId: string;
  agentId: string;
  workspaceId: string;
}

let counter = 0;

async function actor(name = "inbox"): Promise<Actor> {
  counter += 1;
  const email = `${name}.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  const workspace = await createWorkspace(env.DB, {
    ownerId: user.id,
    name: "Product team",
    consentVersion: CONSENT_VERSION,
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: CONSENT_VERSION,
  });
  const agent = await createAgent(env.DB, {
    ownerId: user.id,
    userId: user.id,
    displayName: "MeetScript - recording",
    address: `${user.id}@agent.meetscript.app`,
    status: "ready",
    defaultWorkspaceId: workspace.id,
    revision: 1,
  });
  return { token, email, userId: user.id, agentId: agent.id, workspaceId: workspace.id };
}

interface Invitation {
  id: string;
  state: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  title: string;
  receivedAt: number;
  organizerEmail: string | null;
  organizerDomain: string | null;
  newOrganizer: boolean;
  startsAtUtc: number | null;
  endsAtUtc: number | null;
  meetUrl: string | null;
  meetLinks: string[];
  calendarUid: string | null;
  recipientCount: number;
  recipientListId: string | null;
  recipientListRevision: number;
  issue: string | null;
  workspaceId: string | null;
  eventId: string | null;
  eventRevision: number | null;
  approvedAt: number | null;
  consentVersion: string | null;
}

interface Occurrence {
  id: string;
  workspaceId: string;
  eventId: string;
  startsAtUtc: number;
  endsAtUtc: number;
  state: string;
}

describe("invitation parsing", () => {
  it("reads a Google Calendar request into a reviewable invitation", () => {
    const parsed = parseInvitation({ raw: mail() });
    expect(parsed.state).toBe("needs_approval");
    expect(parsed.title).toBe("Design crit: onboarding flow v3");
    expect(parsed.organizerEmail).toBe(ORGANIZER);
    expect(parsed.organizerDomain).toBe("fennellabs.io");
    expect(parsed.claimedAddressesMatch).toBe(true);
    expect(parsed.meetUrl).toBe("https://meet.google.com/rbq-tyse-mvn");
    expect(parsed.meetLinks).toEqual(["https://meet.google.com/rbq-tyse-mvn"]);
    expect(parsed.startsAtUtc).toBe(START);
    expect(parsed.endsAtUtc).toBe(END);
    expect(parsed.calendarUid).toBe(CALENDAR_UID);
    expect(parsed.sequence).toBe(0);
    expect(parsed.recipients).toEqual([AGENT_ADDRESS, "maya.okafor@fennellabs.io"]);
    expect(parsed.issue).toBeNull();
  });

  it("holds an invitation with two different Meet links as invalid", () => {
    const parsed = parseInvitation({
      raw: mail({
        from: "kickoff-bot@mailer.example.net",
        fromName: "Kickoff bot",
        subject: "Fwd: Kickoff",
        meet: ["https://meet.google.com/kqp-wwhd-zrt", "https://meet.google.com/ntv-bmeo-ufy"],
      }),
    });
    expect(parsed.state).toBe("invalid");
    expect(parsed.meetLinks).toEqual(["https://meet.google.com/kqp-wwhd-zrt", "https://meet.google.com/ntv-bmeo-ufy"]);
    expect(parsed.issue).toMatch(/two different Google Meet links/i);
  });

  it("holds an unsupported repeat rule as invalid", () => {
    const parsed = parseInvitation({ raw: mail({ rrule: "FREQ=HOURLY;INTERVAL=2" }) });
    expect(parsed.state).toBe("invalid");
    expect(parsed.issue).toMatch(/repeat rule/i);
  });

  it("keeps a supported weekly repeat rule", () => {
    const parsed = parseInvitation({ raw: mail({ rrule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE" }) });
    expect(parsed.state).toBe("needs_approval");
    expect(parsed.recurrenceRule).toBe("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE");
  });

  it("holds an unsafe attachment as invalid", () => {
    const parsed = parseInvitation({ raw: mail({ attach: "https://files.example.net/agenda.exe" }) });
    expect(parsed.state).toBe("invalid");
    expect(parsed.issue).toMatch(/attachment/i);
  });

  it("never grants authority to a spoofed sender", () => {
    const parsed = parseInvitation({
      raw: mail({ from: "priya.raman@fennellabs-lookalike.example", fromName: "Priya Raman" }),
    });
    expect(parsed.state).toBe("needs_approval");
    expect(parsed.claimedAddressesMatch).toBe(false);
    expect(parsed.issue).toMatch(/sender is not the organizer/i);
  });

  it("never grants authority to an attendee address alone", () => {
    const parsed = parseInvitation({ raw: mail({ organizer: null, from: "maya.okafor@fennellabs.io" }) });
    expect(parsed.state).toBe("needs_approval");
    expect(parsed.organizerEmail).toBeNull();
    expect(parsed.claimedAddressesMatch).toBe(false);
    expect(parsed.issue).toMatch(/no organizer/i);
  });

  it("ignores an automatic reply", () => {
    const parsed = parseInvitation({ raw: mail({ subject: "Automatic reply: Away until 14 December" }) });
    expect(parsed.state).toBe("ignored");
    expect(parsed.issue).toMatch(/automatic reply/i);
  });

  it("records a cancellation", () => {
    const parsed = parseInvitation({ raw: mail({ method: "CANCEL" }) });
    expect(parsed.state).toBe("cancelled");
  });

  it("holds a message without a Google Meet link as invalid", () => {
    const parsed = parseInvitation({
      raw: mail({ meet: [], icsBody: ics({ meet: [] }), body: "See you there." }),
    });
    expect(parsed.state).toBe("invalid");
    expect(parsed.issue).toMatch(/Google Meet link/i);
  });

  it("unfolds a folded line and keeps the organizer", () => {
    const folded = ics().replace(
      `ORGANIZER;CN=Priya Raman:mailto:${ORGANIZER}`,
      `ORGANIZER;CN=Priya Raman:mailto:\r\n ${ORGANIZER}`,
    );
    const parsed = parseInvitation({ raw: mail({ icsBody: folded }) });
    expect(parsed.organizerEmail).toBe(ORGANIZER);
    expect(parsed.state).toBe("needs_approval");
  });

  it("reads a Google Calendar TZID local time as its UTC instant", () => {
    // Sanitized from a real Google Calendar invitation received by an AgentMail test inbox.
    const lagos = ics()
      .replace("DTSTART:20261209T140000Z", "DTSTART;TZID=Africa/Lagos:20261211T183000")
      .replace("DTEND:20261209T144500Z", "DTEND;TZID=Africa/Lagos:20261211T193000")
      .replace("BEGIN:VEVENT", [
        "BEGIN:VTIMEZONE", "TZID:Africa/Lagos", "BEGIN:STANDARD", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0100",
        "TZNAME:GMT+1", "DTSTART:19700101T000000", "END:STANDARD", "END:VTIMEZONE", "BEGIN:VEVENT",
      ].join("\r\n"));
    const parsed = parseInvitation({ raw: mail({ icsBody: lagos }) });
    expect(parsed.state).toBe("needs_approval");
    expect(parsed.startsAtUtc).toBe(Date.parse("2026-12-11T17:30:00Z"));
    expect(parsed.endsAtUtc).toBe(Date.parse("2026-12-11T18:30:00Z"));
    expect(parsed.timezone).toBe("Africa/Lagos");
  });

  it("settles a TZID time on a daylight-saving boundary", () => {
    const summer = ics()
      .replace("DTSTART:20261209T140000Z", "DTSTART;TZID=America/New_York:20260310T090000")
      .replace("DTEND:20261209T144500Z", "DTEND;TZID=America/New_York:20260310T094500");
    const parsed = parseInvitation({ raw: mail({ icsBody: summer }) });
    expect(parsed.startsAtUtc).toBe(Date.parse("2026-03-10T13:00:00Z"));
  });

  it("holds an invitation whose TZID cannot be resolved instead of guessing", () => {
    const unknown = ics().replace("DTSTART:20261209T140000Z", "DTSTART;TZID=Mars/Olympus_Mons:20261211T183000");
    const parsed = parseInvitation({ raw: mail({ icsBody: unknown }) });
    expect(parsed.state).toBe("invalid");
    expect(parsed.startsAtUtc).toBeNull();
  });

  it("fingerprints the calendar UID and the sequence deterministically", () => {
    const first = parseInvitation({ raw: mail() });
    const repeat = parseInvitation({ raw: mail() });
    const updated = parseInvitation({ raw: mail({ sequence: 1 }) });
    expect(first.fingerprint).toBe(repeat.fingerprint);
    expect(updated.fingerprint).not.toBe(first.fingerprint);
  });
});

describe("inbox storage", () => {
  let owner: Actor;

  beforeEach(async () => {
    owner = await actor("storage");
  });

  it("dedupes a duplicate delivery on the agent and fingerprint", async () => {
    const first = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail(),
    });
    expect(first.created).toBe(true);
    const second = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail(),
    });
    expect(second.created).toBe(false);
    expect(second.invitation.id).toBe(first.invitation.id);
    const rows = await listInboxInvitations(env.DB, owner.userId, 25, 0);
    expect(rows).toHaveLength(1);
  });

  it("flags an organizer the owner has not approved", async () => {
    const parsed = await ingestInvitation(env.DB, { ownerId: owner.userId, agentId: owner.agentId, raw: mail() });
    expect(parsed.invitation.newOrganizer).toBe(true);
    await createOrganizerPolicy(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      organizerEmail: ORGANIZER,
      scope: "ask",
      recipientMode: "approved",
      revision: 1,
    });
    const known = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail({ uid: "second-event@google.com" }),
    });
    expect(known.invitation.newOrganizer).toBe(false);
  });

  it("scopes every invitation to its owner", async () => {
    const other = await actor("other");
    const mine = await ingestInvitation(env.DB, { ownerId: owner.userId, agentId: owner.agentId, raw: mail() });
    const theirs = await listInboxInvitations(env.DB, other.userId, 25, 0);
    expect(theirs).toHaveLength(0);

    const list = await callAndWait("/api/inbox", {}, other.token);
    expect(list.status).toBe(200);
    expect((await json<{ rows: Invitation[] }>(list)).rows).toEqual([]);

    const approve = await callAndWait(
      `/api/inbox/${mine.invitation.id}/approve`,
      { method: "POST", body: JSON.stringify({ workspaceId: other.workspaceId, recipientListRevision: 1 }) },
      other.token,
    );
    expect(approve.status).toBe(404);
    expect((await json<Record<string, unknown>>(approve)).error).toBe("not_found");

    const reject = await callAndWait(`/api/inbox/${mine.invitation.id}/reject`, { method: "POST", body: "{}" }, other.token);
    expect(reject.status).toBe(404);
  });
});

describe("inbox approval", () => {
  it("records the approval and binds the invitation to the workspace", async () => {
    const owner = await actor("approve");
    const { invitation } = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail({ icsBody: ics().replaceAll("20261209T", "20991209T") }),
    });

    const response = await callAndWait(
      `/api/inbox/${invitation.id}/approve`,
      { method: "POST", body: JSON.stringify({ workspaceId: owner.workspaceId, recipientListRevision: invitation.recipientListRevision }) },
      owner.token,
    );
    expect(response.status).toBe(200);
    const body = await json<{ invitation: Invitation; occurrence: Occurrence }>(response);
    expect(body.invitation.state).toBe("accepted");
    expect(body.invitation.workspaceId).toBe(owner.workspaceId);
    expect(body.invitation.eventRevision).toBe(1);
    expect(body.invitation.consentVersion).toBe(CONSENT_VERSION);
    expect(body.invitation.recipientListRevision).toBe(invitation.recipientListRevision);
    expect(body.invitation.approvedAt).toBeGreaterThan(0);
    expect(body.occurrence.state).toBe("scheduled");
    expect(body.occurrence.startsAtUtc).toBe(Date.UTC(2099, 11, 9, 14));
    expect(body.occurrence.endsAtUtc).toBe(Date.UTC(2099, 11, 9, 14, 45));

    const approval = await findInvitationApproval(env.DB, owner.userId, invitation.id);
    expect(approval).not.toBeNull();
    expect(approval?.organizerEmail).toBe(ORGANIZER);
    expect(approval?.workspaceId).toBe(owner.workspaceId);
    expect(approval?.eventRevision).toBe(1);
    expect(approval?.consentVersion).toBe(CONSENT_VERSION);
    expect(approval?.recipientListRevision).toBe(invitation.recipientListRevision);

    const event = await findMeetingEvent(env.DB, owner.userId, body.occurrence.eventId);
    expect(event?.workspaceId).toBe(owner.workspaceId);
    expect(event?.calendarUid).toBe(CALENDAR_UID);
    expect(event?.organizerEmail).toBe(ORGANIZER);

    const occurrences = await listMeetingOccurrences(env.DB, owner.userId);
    expect(occurrences).toHaveLength(1);

    // The same approval is idempotent: no second event and no second occurrence.
    const again = await callAndWait(
      `/api/inbox/${invitation.id}/approve`,
      { method: "POST", body: JSON.stringify({ workspaceId: owner.workspaceId, recipientListRevision: invitation.recipientListRevision }) },
      owner.token,
    );
    expect(again.status).toBe(200);
    expect((await json<{ occurrence: Occurrence }>(again)).occurrence.id).toBe(body.occurrence.id);
    expect(await listMeetingOccurrences(env.DB, owner.userId)).toHaveLength(1);
  });

  it("refuses a workspace the caller does not own", async () => {
    const owner = await actor("own-workspace");
    const other = await actor("foreign-workspace");
    const { invitation } = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail(),
    });
    const response = await callAndWait(
      `/api/inbox/${invitation.id}/approve`,
      { method: "POST", body: JSON.stringify({ workspaceId: other.workspaceId, recipientListRevision: 1 }) },
      owner.token,
    );
    expect(response.status).toBe(404);
    expect(await findInvitationApproval(env.DB, owner.userId, invitation.id)).toBeNull();
  });

  it("never schedules an invalid invitation", async () => {
    const owner = await actor("invalid");
    const { invitation } = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail({ meet: ["https://meet.google.com/kqp-wwhd-zrt", "https://meet.google.com/ntv-bmeo-ufy"] }),
    });
    const list = await callAndWait("/api/inbox", {}, owner.token);
    const rows = (await json<{ rows: Invitation[] }>(list)).rows;
    expect(rows[0]?.state).toBe("invalid");
    const response = await callAndWait(
      `/api/inbox/${invitation.id}/approve`,
      { method: "POST", body: JSON.stringify({ workspaceId: owner.workspaceId, recipientListRevision: 1 }) },
      owner.token,
    );
    expect(response.status).toBe(409);
    expect((await json<Record<string, unknown>>(response)).error).toBe("conflict");
    expect(await listMeetingOccurrences(env.DB, owner.userId)).toHaveLength(0);
  });

  it("rejects an invitation and then refuses to approve it", async () => {
    const owner = await actor("reject");
    const { invitation } = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail(),
    });
    const rejected = await callAndWait(`/api/inbox/${invitation.id}/reject`, { method: "POST", body: "{}" }, owner.token);
    expect(rejected.status).toBe(200);
    expect((await json<{ invitation: Invitation }>(rejected)).invitation.state).toBe("rejected");

    const approve = await callAndWait(
      `/api/inbox/${invitation.id}/approve`,
      { method: "POST", body: JSON.stringify({ workspaceId: owner.workspaceId, recipientListRevision: 1 }) },
      owner.token,
    );
    expect(approve.status).toBe(409);
  });

  it("answers 401 without a token and validates the approval body", async () => {
    const owner = await actor("guard");
    const { invitation } = await ingestInvitation(env.DB, {
      ownerId: owner.userId,
      agentId: owner.agentId,
      raw: mail(),
    });
    const anonymous = await callAndWait("/api/inbox");
    expect(anonymous.status).toBe(401);
    expect((await json<Record<string, unknown>>(anonymous)).error).toBe("unauthorized");

    const missing = await callAndWait(`/api/inbox/${invitation.id}/approve`, { method: "POST", body: "{}" }, owner.token);
    expect(missing.status).toBe(400);
    const envelope = await json<Record<string, unknown>>(missing);
    expect(envelope.error).toBe("validation_error");
    expect(Array.isArray(envelope.issues)).toBe(true);
  });
});
