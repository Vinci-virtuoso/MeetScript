// The repository layer against the real D1 schema (migrations applied in tests/setup.ts).
import { applyD1Migrations, env, type D1Migration } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import * as db from "../../src/db/index.js";

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

let seq = 0;
async function twoUsers() {
  seq += 1;
  const a = await db.findOrCreateUser(env.DB, `scope-a-${seq}@example.com`);
  const b = await db.findOrCreateUser(env.DB, `scope-b-${seq}@example.com`);
  return { a: a.user.id, b: b.user.id };
}

interface RepoCase {
  name: string;
  list: (d: D1Database, ownerId: string) => Promise<{ id: string }[]>;
  count: (d: D1Database, ownerId: string) => Promise<number>;
  find: (d: D1Database, ownerId: string, id: string) => Promise<{ id: string } | null>;
  create: (d: D1Database, ownerId: string) => Promise<{ id: string }>;
  update: (d: D1Database, ownerId: string, id: string) => Promise<{ id: string } | null>;
  remove: (d: D1Database, ownerId: string, id: string) => Promise<boolean>;
}

const cases: RepoCase[] = [
  {
    name: "agents",
    list: db.listAgents,
    count: db.countAgents,
    find: db.findAgent,
    update: (d, o, id) => db.updateAgent(d, o, id, {}),
    remove: db.deleteAgent,
    create: (d, ownerId) =>
      db.createAgent(d, {
        ownerId,
        userId: ownerId,
        displayName: "Agent",
        address: `agent-${ownerId}@example.com`,
        status: "active",
        revision: 1,
      }),
  },
  {
    name: "organizer_policies",
    list: db.listOrganizerPolicies,
    count: db.countOrganizerPolicies,
    find: db.findOrganizerPolicy,
    update: (d, o, id) => db.updateOrganizerPolicy(d, o, id, {}),
    remove: db.deleteOrganizerPolicy,
    create: (d, ownerId) =>
      db.createOrganizerPolicy(d, {
        ownerId,
        agentId: `agent-${ownerId}`,
        organizerEmail: `organizer-${ownerId}@example.com`,
        scope: "workspace",
        recipientMode: "approved",
        revision: 1,
      }),
  },
  {
    name: "workspaces",
    list: db.listWorkspaces,
    count: db.countWorkspaces,
    find: db.findWorkspace,
    update: (d, o, id) => db.updateWorkspace(d, o, id, {}),
    remove: db.deleteWorkspace,
    create: (d, ownerId) =>
      db.createWorkspace(d, {
        ownerId,
        name: `Workspace ${ownerId}`,
        privacyAudioDays: 30,
        privacyContentDays: 365,
      }),
  },
  {
    name: "workspace_members",
    list: db.listWorkspaceMembers,
    count: db.countWorkspaceMembers,
    find: db.findWorkspaceMember,
    update: (d, o, id) => db.updateWorkspaceMember(d, o, id, {}),
    remove: db.deleteWorkspaceMember,
    create: (d, ownerId) =>
      db.createWorkspaceMember(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        email: `member-${ownerId}@example.com`,
        role: "owner",
      }),
  },
  {
    name: "meeting_events",
    list: db.listMeetingEvents,
    count: db.countMeetingEvents,
    find: db.findMeetingEvent,
    update: (d, o, id) => db.updateMeetingEvent(d, o, id, {}),
    remove: db.deleteMeetingEvent,
    create: (d, ownerId) =>
      db.createMeetingEvent(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        agentId: `agent-${ownerId}`,
        calendarUid: `uid-${ownerId}`,
        source: "email",
        title: "Event",
        timezone: "UTC",
        startsAtUtc: 1,
        endsAtUtc: 2,
        revision: 1,
      }),
  },
  {
    name: "meeting_occurrences",
    list: db.listMeetingOccurrences,
    count: db.countMeetingOccurrences,
    find: db.findMeetingOccurrence,
    update: (d, o, id) => db.updateMeetingOccurrence(d, o, id, {}),
    remove: db.deleteMeetingOccurrence,
    create: (d, ownerId) =>
      db.createMeetingOccurrence(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        eventId: `event-${ownerId}`,
        agentId: `agent-${ownerId}`,
        recurrenceKey: `rec-${ownerId}`,
        startsAtUtc: 1,
        endsAtUtc: 2,
        state: "scheduled",
        revision: 1,
      }),
  },
  {
    name: "meetings",
    list: db.listMeetings,
    count: db.countMeetings,
    find: db.findMeeting,
    update: (d, o, id) => db.updateMeeting(d, o, id, {}),
    remove: db.deleteMeeting,
    create: (d, ownerId) =>
      db.createMeeting(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        title: "Meeting",
        meetUrl: `https://meet.google.com/meet-${ownerId}`,
        status: "scheduled",
        access: "workspace",
        durationMinutes: 30,
      }),
  },
  {
    name: "meeting_grants",
    list: db.listMeetingGrants,
    count: db.countMeetingGrants,
    find: db.findMeetingGrant,
    update: (d, o, id) => db.updateMeetingGrant(d, o, id, {}),
    remove: db.deleteMeetingGrant,
    create: (d, ownerId) =>
      db.createMeetingGrant(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        userId: ownerId,
        role: "owner",
      }),
  },
  {
    name: "recipient_lists",
    list: db.listRecipientLists,
    count: db.countRecipientLists,
    find: db.findRecipientList,
    update: (d, o, id) => db.updateRecipientList(d, o, id, {}),
    remove: db.deleteRecipientList,
    create: (d, ownerId) =>
      db.createRecipientList(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        revision: 1,
        fingerprint: `fp-${ownerId}`,
      }),
  },
  {
    name: "recipient_list_entries",
    list: db.listRecipientListEntries,
    count: db.countRecipientListEntries,
    find: db.findRecipientListEntry,
    update: (d, o, id) => db.updateRecipientListEntry(d, o, id, {}),
    remove: db.deleteRecipientListEntry,
    create: (d, ownerId) =>
      db.createRecipientListEntry(d, {
        ownerId,
        listId: `list-${ownerId}`,
        addressHash: `hash-${ownerId}`,
        email: `recipient-${ownerId}@example.com`,
      }),
  },
  {
    name: "meeting_guest_grants",
    list: db.listMeetingGuestGrants,
    count: db.countMeetingGuestGrants,
    find: db.findMeetingGuestGrant,
    update: (d, o, id) => db.updateMeetingGuestGrant(d, o, id, {}),
    remove: db.deleteMeetingGuestGrant,
    create: (d, ownerId) =>
      db.createMeetingGuestGrant(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        email: `guest-${ownerId}@example.com`,
        grantTokenHash: `token-${ownerId}`,
        permissions: "minutes",
        expiresAt: 9,
      }),
  },
  {
    name: "recap_versions",
    list: db.listRecapVersions,
    count: db.countRecapVersions,
    find: db.findRecapVersion,
    update: (d, o, id) => db.updateRecapVersion(d, o, id, {}),
    remove: db.deleteRecapVersion,
    create: (d, ownerId) =>
      db.createRecapVersion(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        version: 1,
        minutesVersion: 1,
        transcriptVersion: 1,
        completeness: "complete",
        artifactHash: `hash-${ownerId}`,
      }),
  },
  {
    name: "recap_deliveries",
    list: db.listRecapDeliveries,
    count: db.countRecapDeliveries,
    find: db.findRecapDelivery,
    update: (d, o, id) => db.updateRecapDelivery(d, o, id, {}),
    remove: db.deleteRecapDelivery,
    create: (d, ownerId) =>
      db.createRecapDelivery(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        recapVersion: 1,
        recipientEmail: `recipient-${ownerId}@example.com`,
        sendIntentId: `intent-${ownerId}`,
        status: "queued",
        attempts: 0,
        availableAt: 1,
      }),
  },
  {
    name: "inbound_messages",
    list: db.listInboundMessages,
    count: db.countInboundMessages,
    find: db.findInboundMessage,
    update: (d, o, id) => db.updateInboundMessage(d, o, id, {}),
    remove: db.deleteInboundMessage,
    create: (d, ownerId) =>
      db.createInboundMessage(d, {
        ownerId,
        agentId: `agent-${ownerId}`,
        fingerprint: `fp-${ownerId}`,
        receivedAt: 1,
        fromAddress: `from-${ownerId}@example.com`,
        subject: "Invitation",
        parseState: "parsed",
      }),
  },
  {
    name: "transcripts",
    list: db.listTranscripts,
    count: db.countTranscripts,
    find: db.findTranscript,
    update: (d, o, id) => db.updateTranscript(d, o, id, {}),
    remove: db.deleteTranscript,
    create: (d, ownerId) =>
      db.createTranscript(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        version: 1,
        language: "en",
        model: "test",
      }),
  },
  {
    name: "transcript_segments",
    list: db.listTranscriptSegments,
    count: db.countTranscriptSegments,
    find: db.findTranscriptSegment,
    update: (d, o, id) => db.updateTranscriptSegment(d, o, id, {}),
    remove: db.deleteTranscriptSegment,
    create: (d, ownerId) =>
      db.createTranscriptSegment(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        version: 1,
        sequence: 1,
        startsMs: 0,
        endsMs: 1000,
        speaker: "A",
        text: "Hello",
      }),
  },
  {
    name: "minutes",
    list: db.listMinutes,
    count: db.countMinutes,
    find: db.findMinutes,
    update: (d, o, id) => db.updateMinutes(d, o, id, {}),
    remove: db.deleteMinutes,
    create: (d, ownerId) =>
      db.createMinutes(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        version: 1,
        transcriptVersion: 1,
        body: "Minutes",
      }),
  },
  {
    name: "action_items",
    list: db.listActionItems,
    count: db.countActionItems,
    find: db.findActionItem,
    update: (d, o, id) => db.updateActionItem(d, o, id, {}),
    remove: db.deleteActionItem,
    create: (d, ownerId) =>
      db.createActionItem(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        title: "Do it",
        status: "open",
        revision: 1,
      }),
  },
  {
    name: "conversations",
    list: db.listConversations,
    count: db.countConversations,
    find: db.findConversation,
    update: (d, o, id) => db.updateConversation(d, o, id, {}),
    remove: db.deleteConversation,
    create: (d, ownerId) =>
      db.createConversation(d, { ownerId, workspaceId: `ws-${ownerId}`, scope: "workspace", title: "Chat" }),
  },
  {
    name: "messages",
    list: db.listMessages,
    count: db.countMessages,
    find: db.findMessage,
    update: (d, o, id) => db.updateMessage(d, o, id, {}),
    remove: db.deleteMessage,
    create: (d, ownerId) =>
      db.createMessage(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        conversationId: `conv-${ownerId}`,
        role: "user",
        body: "Question",
      }),
  },
  {
    name: "chat_citations",
    list: db.listChatCitations,
    count: db.countChatCitations,
    find: db.findChatCitation,
    update: (d, o, id) => db.updateChatCitation(d, o, id, {}),
    remove: db.deleteChatCitation,
    create: (d, ownerId) =>
      db.createChatCitation(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        conversationId: `conv-${ownerId}`,
        messageId: `message-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        segmentId: `segment-${ownerId}`,
        label: "00:01",
      }),
  },
  {
    name: "usage_reservations",
    list: db.listUsageReservations,
    count: db.countUsageReservations,
    find: db.findUsageReservation,
    update: (d, o, id) => db.updateUsageReservation(d, o, id, {}),
    remove: db.deleteUsageReservation,
    create: (d, ownerId) =>
      db.createUsageReservation(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        dispatchKey: `dispatch-${ownerId}`,
        reservedSeconds: 60,
        state: "reserved",
      }),
  },
  {
    name: "capture_sessions",
    list: db.listCaptureSessions,
    count: db.countCaptureSessions,
    find: db.findCaptureSession,
    update: (d, o, id) => db.updateCaptureSession(d, o, id, {}),
    remove: db.deleteCaptureSession,
    create: (d, ownerId) =>
      db.createCaptureSession(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        state: "waiting",
      }),
  },
  {
    name: "recording_chunks",
    list: db.listRecordingChunks,
    count: db.countRecordingChunks,
    find: db.findRecordingChunk,
    update: (d, o, id) => db.updateRecordingChunk(d, o, id, {}),
    remove: db.deleteRecordingChunk,
    create: (d, ownerId) =>
      db.createRecordingChunk(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        meetingId: `meeting-${ownerId}`,
        sequence: 1,
        r2Key: `r2-${ownerId}/0`,
        bytes: 10,
        durationMs: 1000,
      }),
  },
  {
    name: "delivery_events",
    list: db.listDeliveryEvents,
    count: db.countDeliveryEvents,
    find: db.findDeliveryEvent,
    update: (d, o, id) => db.updateDeliveryEvent(d, o, id, {}),
    remove: db.deleteDeliveryEvent,
    create: (d, ownerId) =>
      db.createDeliveryEvent(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        deliveryId: `delivery-${ownerId}`,
        kind: "accepted",
        occurredAt: 1,
        payload: "{}",
      }),
  },
  {
    name: "audit_events",
    list: db.listAuditEvents,
    count: db.countAuditEvents,
    find: db.findAuditEvent,
    update: (d, o, id) => db.updateAuditEvent(d, o, id, {}),
    remove: db.deleteAuditEvent,
    create: (d, ownerId) =>
      db.createAuditEvent(d, {
        ownerId,
        workspaceId: `ws-${ownerId}`,
        kind: "workspace_deleted",
        subject: "workspace",
        detail: "{}",
      }),
  },
  {
    name: "deletion_jobs",
    list: db.listDeletionJobs,
    count: db.countDeletionJobs,
    find: db.findDeletionJob,
    update: (d, o, id) => db.updateDeletionJob(d, o, id, {}),
    remove: db.deleteDeletionJob,
    create: (d, ownerId) =>
      db.createDeletionJob(d, { ownerId, workspaceId: `ws-${ownerId}`, state: "pending", requestedAt: 1 }),
  },
];

describe("users", () => {
  it("creates once per normalized email and reports created", async () => {
    const a = await db.findOrCreateUser(env.DB, "  Ana@Example.COM ");
    expect(a.created).toBe(true);
    expect(a.user.id).toMatch(ULID);
    expect(a.user.email).toBe("ana@example.com");
    const b = await db.findOrCreateUser(env.DB, "ana@example.com", { githubId: "42" });
    expect(b.created).toBe(false);
    expect(b.user.id).toBe(a.user.id);
    expect(b.user.githubId).toBe("42");
    expect((await db.findUserByEmail(env.DB, "ANA@example.com"))?.githubId).toBe("42");
    expect((await db.findUserById(env.DB, a.user.id))?.email).toBe("ana@example.com");
    expect(await db.findUserByEmail(env.DB, "nobody@example.com")).toBeNull();
  });

  it("deletes a user with every owned row", async () => {
    const { user } = await db.findOrCreateUser(env.DB, "gone@example.com");
    await db.createWorkspace(env.DB, {
      ownerId: user.id,
      name: "Gone",
      privacyAudioDays: 30,
      privacyContentDays: 365,
    });
    await db.createAgent(env.DB, {
      ownerId: user.id,
      userId: user.id,
      displayName: "Agent",
      address: `gone-${user.id}@example.com`,
      status: "active",
      revision: 1,
    });
    await db.deleteUserCascade(env.DB, user.id);
    expect(await db.findUserByEmail(env.DB, "gone@example.com")).toBeNull();
    expect(await db.countWorkspaces(env.DB, user.id)).toBe(0);
    expect(await db.countAgents(env.DB, user.id)).toBe(0);
  });
});

describe("the owner scope of every repository", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s touches only the caller's rows", async (_name, c) => {
    const { a, b } = await twoUsers();
    const aRow = await c.create(env.DB, a);
    const bRow = await c.create(env.DB, b);
    expect(aRow.id).toMatch(ULID);
    expect(bRow.id).toMatch(ULID);

    expect((await c.list(env.DB, a)).map((row) => row.id)).toEqual([aRow.id]);
    expect((await c.list(env.DB, b)).map((row) => row.id)).toEqual([bRow.id]);
    expect(await c.count(env.DB, a)).toBe(1);
    expect(await c.find(env.DB, a, aRow.id)).not.toBeNull();
    expect(await c.find(env.DB, a, bRow.id)).toBeNull();
    expect(await c.update(env.DB, a, bRow.id)).toBeNull();
    expect((await c.update(env.DB, a, aRow.id))?.id).toBe(aRow.id);
    expect(await c.remove(env.DB, a, bRow.id)).toBe(false);
    expect(await c.remove(env.DB, a, aRow.id)).toBe(true);
    expect(await c.count(env.DB, a)).toBe(0);
    expect(await c.find(env.DB, b, bRow.id)).not.toBeNull();
    expect(await c.remove(env.DB, b, bRow.id)).toBe(true);
  });
});

describe("invariants", () => {
  it("allows one agent per user", async () => {
    const { user } = await db.findOrCreateUser(env.DB, "one-agent@example.com");
    const input = {
      ownerId: user.id,
      userId: user.id,
      displayName: "Agent",
      address: `one-${user.id}@example.com`,
      status: "active",
      revision: 1,
    };
    const agent = await db.createAgent(env.DB, input);
    expect((await db.findAgentByUserId(env.DB, user.id, user.id))?.id).toBe(agent.id);
    await expect(db.createAgent(env.DB, input)).rejects.toThrow();
  });

  it("dedupes an active meet code and allows many null codes", async () => {
    const { a, b } = await twoUsers();
    const base = {
      workspaceId: `ws-${a}`,
      title: "Meeting",
      status: "scheduled",
      access: "workspace",
      durationMinutes: 30,
    };
    const one = await db.createMeeting(env.DB, {
      ownerId: a,
      ...base,
      meetUrl: "https://meet.google.com/aaa-bbbb-ccc",
      meetCode: "aaa-bbbb-ccc",
    });
    await expect(
      db.createMeeting(env.DB, {
        ownerId: a,
        ...base,
        meetUrl: "https://meet.google.com/aaa-bbbb-ccc",
        meetCode: "aaa-bbbb-ccc",
      }),
    ).rejects.toThrow();
    await db.createMeeting(env.DB, { ownerId: a, ...base, meetUrl: `https://meet.google.com/one-${a}` });
    await db.createMeeting(env.DB, { ownerId: a, ...base, meetUrl: `https://meet.google.com/two-${a}` });
    const other = await db.createMeeting(env.DB, {
      ownerId: b,
      workspaceId: `ws-${b}`,
      title: "Other",
      status: "scheduled",
      access: "workspace",
      durationMinutes: 30,
      meetUrl: "https://meet.google.com/ddd-eeee-fff",
      meetCode: "ddd-eeee-fff",
    });
    expect(other.id).toMatch(ULID);
    await expect(
      db.createMeeting(env.DB, {
        ownerId: b,
        workspaceId: `ws-${b}`,
        title: "Copy",
        status: "scheduled",
        access: "workspace",
        durationMinutes: 30,
        meetUrl: "https://meet.google.com/aaa-bbbb-ccc",
        meetCode: "aaa-bbbb-ccc",
      }),
    ).rejects.toThrow();
    expect((await db.findMeeting(env.DB, a, one.id))?.meetCode).toBe("aaa-bbbb-ccc");
    expect(await db.countMeetings(env.DB, a)).toBe(3);
  });
});

describe("the schema", () => {
  const tables = [
    "users",
    "sessions",
    "auth_events",
    "events",
    "install_first_seen",
    "install_identity",
    "daily_rollup",
    "dim_identity_daily",
    "ingest_quota",
    "ingest_drops",
    "agents",
    "organizer_policies",
    "workspaces",
    "workspace_members",
    "meeting_events",
    "meeting_occurrences",
    "meetings",
    "meeting_grants",
    "recipient_lists",
    "recipient_list_entries",
    "meeting_guest_grants",
    "recap_versions",
    "recap_deliveries",
    "inbound_messages",
    "transcripts",
    "transcript_segments",
    "minutes",
    "action_items",
    "conversations",
    "messages",
    "chat_citations",
    "usage_reservations",
    "capture_sessions",
    "recording_chunks",
    "delivery_events",
    "audit_events",
    "deletion_jobs",
  ];

  const indexes = [
    "idx_agents_user_id",
    "idx_organizer_policies_agent_id",
    "idx_meeting_events_workspace_uid",
    "idx_meeting_events_agent",
    "idx_occurrences_due",
    "idx_occurrences_agent",
    "idx_meetings_cursor",
    "idx_meetings_meet_code",
    "idx_recipient_entries_list",
    "idx_guest_grants_token",
    "idx_guest_grants_meeting",
    "idx_deliveries_retry",
    "idx_deliveries_meeting",
    "idx_inbound_fingerprint",
    "idx_inbound_agent",
    "idx_transcripts_meeting_version",
    "idx_actions_owner",
    "idx_actions_meeting",
    "idx_messages_conversation",
    "idx_chunks_r2_key",
    "idx_delivery_events_delivery",
    "idx_audit_workspace",
    "idx_deletion_status",
  ];

  it("has every table and index, and every index is named idx_", async () => {
    const tableRows = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
    const names = new Set(tableRows.results.map((row) => row.name));
    for (const table of tables) expect(names.has(table), table).toBe(true);
    const indexRows = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'",
    ).all<{ name: string }>();
    for (const row of indexRows.results) expect(row.name.startsWith("idx_"), row.name).toBe(true);
    const indexNames = new Set(indexRows.results.map((row) => row.name));
    for (const index of indexes) expect(indexNames.has(index), index).toBe(true);
  });

  it("applies every migration twice without changing anything", async () => {
    const count = async () =>
      (await env.DB.prepare("SELECT COUNT(*) AS n FROM d1_migrations").first<{ n: number }>())?.n ?? 0;
    const before = await count();
    expect(before).toBeGreaterThanOrEqual(30);
    const migrations = (env as unknown as { TEST_MIGRATIONS: D1Migration[] }).TEST_MIGRATIONS;
    await applyD1Migrations(env.DB, migrations);
    expect(await count()).toBe(before);
    const tableRows = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
    expect(tableRows.results.some((row) => row.name === "agents")).toBe(true);
  });
});

describe("the meeting read paths", () => {
  it("finds transcript and minutes versions and their segments inside the owner scope", async () => {
    const { a, b } = await twoUsers();
    const workspaceId = `ws-${a}`;
    const meetingId = `meeting-${a}`;
    const t1 = await db.createTranscript(env.DB, { ownerId: a, workspaceId, meetingId, version: 1, language: "en", model: "m" });
    await db.createTranscript(env.DB, { ownerId: a, workspaceId, meetingId, version: 2, language: "en", model: "m" });
    await db.createTranscriptSegment(env.DB, {
      ownerId: a,
      workspaceId,
      meetingId,
      version: 1,
      sequence: 2,
      startsMs: 2000,
      endsMs: 3000,
      speaker: "B",
      text: "Second",
    });
    await db.createTranscriptSegment(env.DB, {
      ownerId: a,
      workspaceId,
      meetingId,
      version: 1,
      sequence: 1,
      startsMs: 0,
      endsMs: 1000,
      speaker: "A",
      text: "First",
    });
    await db.createMinutes(env.DB, { ownerId: a, workspaceId, meetingId, version: 1, transcriptVersion: 1, body: "v1" });
    await db.createMinutes(env.DB, { ownerId: a, workspaceId, meetingId, version: 2, transcriptVersion: 2, body: "v2" });

    expect((await db.findTranscriptVersion(env.DB, a, meetingId, 1))?.id).toBe(t1.id);
    expect((await db.findLatestTranscript(env.DB, a, meetingId))?.version).toBe(2);
    expect((await db.listSegments(env.DB, a, meetingId, 1)).map((s) => s.text)).toEqual(["First", "Second"]);
    expect((await db.findMinutesVersion(env.DB, a, meetingId, 1))?.body).toBe("v1");
    expect((await db.findLatestMinutes(env.DB, a, meetingId))?.body).toBe("v2");

    expect(await db.findTranscriptVersion(env.DB, b, meetingId, 1)).toBeNull();
    expect(await db.findLatestTranscript(env.DB, b, meetingId)).toBeNull();
    expect(await db.listSegments(env.DB, b, meetingId, 1)).toEqual([]);
    expect(await db.findMinutesVersion(env.DB, b, meetingId, 1)).toBeNull();
    expect(await db.findLatestMinutes(env.DB, b, meetingId)).toBeNull();
  });

  it("searches and pages meetings inside the owner scope", async () => {
    const { a, b } = await twoUsers();
    const base = { status: "scheduled", access: "workspace", durationMinutes: 30 };
    const red = await db.createMeeting(env.DB, {
      ownerId: a,
      workspaceId: `ws-${a}`,
      title: "Red planning",
      meetUrl: `https://meet.google.com/red-${a}`,
      ...base,
    });
    await db.createMeeting(env.DB, {
      ownerId: a,
      workspaceId: `ws-${a}`,
      title: "Blue review",
      meetUrl: `https://meet.google.com/blue-${a}`,
      ...base,
    });
    await db.createMeeting(env.DB, {
      ownerId: b,
      workspaceId: `ws-${b}`,
      title: "Red secret",
      meetUrl: `https://meet.google.com/red-${b}`,
      ...base,
    });
    expect((await db.searchMeetings(env.DB, a, "Red")).map((m) => m.id)).toEqual([red.id]);
    expect(await db.searchMeetings(env.DB, b, "Red")).toHaveLength(1);
    expect(await db.listMeetingsByWorkspace(env.DB, a, `ws-${a}`)).toHaveLength(2);
    expect(await db.listMeetingsByWorkspace(env.DB, b, `ws-${a}`)).toHaveLength(0);
  });

  it("lists due occurrences, retryable deliveries, messages, chunks and inbox rows inside the owner scope", async () => {
    const { a, b } = await twoUsers();
    const workspaceId = `ws-${a}`;
    const meetingId = `meeting-${a}`;
    const due = await db.createMeetingOccurrence(env.DB, {
      ownerId: a,
      workspaceId,
      eventId: `event-${a}`,
      agentId: `agent-${a}`,
      recurrenceKey: `rec-${a}`,
      startsAtUtc: 100,
      endsAtUtc: 200,
      state: "scheduled",
      revision: 1,
    });
    await db.createMeetingOccurrence(env.DB, {
      ownerId: a,
      workspaceId,
      eventId: `event-${a}`,
      agentId: `agent-${a}`,
      recurrenceKey: `rec-done-${a}`,
      startsAtUtc: 100,
      endsAtUtc: 200,
      state: "done",
      revision: 1,
    });
    expect((await db.listDueOccurrences(env.DB, a, 150)).map((o) => o.id)).toEqual([due.id]);
    expect(await db.listDueOccurrences(env.DB, b, 150)).toEqual([]);

    const delivery = await db.createRecapDelivery(env.DB, {
      ownerId: a,
      workspaceId,
      meetingId,
      recapVersion: 1,
      recipientEmail: `recipient-${a}@example.com`,
      sendIntentId: `intent-${a}`,
      status: "queued",
      attempts: 0,
      availableAt: 100,
    });
    expect((await db.listRetryableDeliveries(env.DB, a, 200)).map((d) => d.id)).toEqual([delivery.id]);
    expect(await db.listRetryableDeliveries(env.DB, b, 200)).toEqual([]);

    const conversation = await db.createConversation(env.DB, {
      ownerId: a,
      workspaceId,
      scope: "workspace",
      title: "Chat",
    });
    const message = await db.createMessage(env.DB, {
      ownerId: a,
      workspaceId,
      conversationId: conversation.id,
      role: "user",
      body: "Question",
    });
    expect((await db.listConversationMessages(env.DB, a, conversation.id)).map((m) => m.id)).toEqual([message.id]);
    expect(await db.listConversationMessages(env.DB, b, conversation.id)).toEqual([]);

    const chunk = await db.createRecordingChunk(env.DB, {
      ownerId: a,
      workspaceId,
      meetingId,
      sequence: 1,
      r2Key: `r2-${a}/0`,
      bytes: 10,
      durationMs: 1000,
    });
    expect((await db.listChunks(env.DB, a, meetingId)).map((c) => c.id)).toEqual([chunk.id]);
    expect(await db.listChunks(env.DB, b, meetingId)).toEqual([]);

    const inbound = await db.createInboundMessage(env.DB, {
      ownerId: a,
      agentId: `agent-${a}`,
      fingerprint: `fp-${a}`,
      receivedAt: 1,
      fromAddress: `from-${a}@example.com`,
      subject: "Invitation",
      parseState: "parsed",
    });
    expect((await db.findInboundByFingerprint(env.DB, a, `agent-${a}`, `fp-${a}`))?.id).toBe(inbound.id);
    expect(await db.findInboundByFingerprint(env.DB, b, `agent-${a}`, `fp-${a}`)).toBeNull();
  });

  it("lists newest first with the id as the tie breaker", async () => {
    const { user } = await db.findOrCreateUser(env.DB, "order@example.com");
    const input = (name: string) => ({
      ownerId: user.id,
      workspaceId: `ws-${user.id}`,
      title: name,
      meetUrl: `https://meet.google.com/${name}`,
      status: "scheduled",
      access: "workspace",
      durationMinutes: 30,
    });
    await db.createMeeting(env.DB, input("first"));
    await new Promise((resolve) => setTimeout(resolve, 2));
    await db.createMeeting(env.DB, input("second"));
    expect((await db.listMeetings(env.DB, user.id)).map((m) => m.title)).toEqual(["second", "first"]);
  });
});
