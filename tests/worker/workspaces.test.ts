// S-21 to S-24 workspace controls: the workspace read and write, the members list and invitation,
// the privacy retention and disclosure, the typed deletion that tombstones the workspace before any
// read or send resumes, the cleanup steps that never claim completion while one failed, and the
// owner scope of every row. The deletion runner only deletes this owner's rows; another account's
// workspace is never returned and a member without the owner role answers 403 on every write.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createDeletionJob,
  createDeletionJobStep,
  createMeeting,
  createMinutes,
  createRecipientList,
  createRecipientListEntry,
  createTranscript,
  createWorkspace,
  createWorkspaceMember,
  findOrCreateUser,
  findWorkspace,
  hashAddress,
  listDeletionJobSteps,
  listRecapDeliveriesForMeeting,
  type Meeting,
  type Workspace,
} from "../../src/db/index.js";
import type { EmailMessage, EmailProvider } from "../../src/email/provider.js";
import worker from "../../src/server/app.js";
import { runRecapDelivery, type DeliveryQueueMessage } from "../../src/server/workflows/recap.js";

const ORIGIN = "http://127.0.0.1:8787";
const CONSENT_VERSION = "draft-1";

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
  workspace: Workspace;
}

let counter = 0;

async function ownerActor(name = "Product team"): Promise<Actor> {
  counter += 1;
  const email = `workspaces.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  const workspace = await createWorkspace(env.DB, {
    ownerId: user.id,
    name,
    consentVersion: CONSENT_VERSION,
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: "1",
  });
  return { token, email, userId: user.id, workspace };
}

async function memberActor(owner: Actor, role: string): Promise<Actor> {
  counter += 1;
  const email = `workspaces.member.${counter}.${Date.now()}@example.com`;
  const { user } = await findOrCreateUser(env.DB, email);
  const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
  await createWorkspaceMember(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspace.id,
    email,
    role,
    verifiedAt: Date.now(),
  });
  return { token, email, userId: user.id, workspace: owner.workspace };
}

async function meetingFor(owner: Actor, title = "Product design review"): Promise<Meeting> {
  return createMeeting(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspace.id,
    title,
    meetUrl: "https://meet.google.com/rbq-tyse-mvn",
    status: "ready",
    access: "private",
    durationMinutes: 45,
  });
}

interface WorkspaceBody {
  workspace: {
    id: string;
    name: string;
    timeZone: string | null;
    ownerNames: string[];
    role: string;
    canWrite: boolean;
    meetingCount: number;
    memberCount: number;
    deletion: DeletionBody | null;
  } | null;
}

interface StepBody {
  key: string;
  label: string;
  state: string;
  message: string;
  detail: string | null;
}

interface DeletionBody {
  id: string;
  state: string;
  complete: boolean;
  startedAt: number;
  completedAt: number | null;
  requestedBy: string | null;
  steps: StepBody[];
}

interface MembersBody {
  members: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    state: string;
    verified: boolean;
    isYou: boolean;
  }>;
  workspace: { id: string; name: string; role: string; canWrite: boolean } | null;
}

interface PrivacyBody {
  privacy: {
    audioDays: number;
    contentDays: number;
    disclosureVersion: string | null;
    disclosureText: string;
    disclosureApprovedAt: number | null;
    meetingCount: number;
    memberCount: number;
    deletion: DeletionBody | null;
  };
  workspace: { id: string; name: string; role: string; canWrite: boolean } | null;
}

class RecordingQueue {
  messages: DeliveryQueueMessage[] = [];
  async send(message: DeliveryQueueMessage): Promise<void> {
    this.messages.push(message);
  }
}

class RecordingProvider implements EmailProvider {
  messages: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
  }
}

/** A processed meeting with one approved recipient, the recap the fence must not send. */
async function processed(owner: Actor, meeting: Meeting, recipient: string): Promise<void> {
  await createTranscript(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspace.id,
    meetingId: meeting.id,
    version: 1,
    language: "en",
    model: "whisper-large-v3",
  });
  await createMinutes(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspace.id,
    meetingId: meeting.id,
    version: 1,
    transcriptVersion: 1,
    body: JSON.stringify({
      summary: "The team agreed to ship the recap with receipt stubs.",
      sections: [{ kind: "Decision", claims: [{ text: "Ship the recap.", sources: [{ seconds: 12 }] }] }],
    }),
  });
  const list = await createRecipientList(env.DB, {
    ownerId: owner.userId,
    workspaceId: owner.workspace.id,
    meetingId: meeting.id,
    revision: 1,
    fingerprint: hashAddress(recipient),
  });
  await createRecipientListEntry(env.DB, {
    ownerId: owner.userId,
    listId: list.id,
    addressHash: hashAddress(recipient),
    email: recipient,
  });
}

beforeEach(() => {
  counter = 0;
});

describe("GET /api/workspaces", () => {
  it("answers the owner's workspace with the owner role, the counts and no deletion", async () => {
    const owner = await ownerActor();
    await meetingFor(owner);
    await createWorkspaceMember(env.DB, {
      ownerId: owner.userId,
      workspaceId: owner.workspace.id,
      email: "priya.raman@fennellabs.io",
      role: "member",
      verifiedAt: Date.now(),
    });

    const response = await callAndWait("/api/workspaces", {}, owner.token);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = await json<WorkspaceBody>(response);
    expect(body.workspace).not.toBeNull();
    expect(body.workspace!.id).toBe(owner.workspace.id);
    expect(body.workspace!.name).toBe("Product team");
    expect(body.workspace!.role).toBe("owner");
    expect(body.workspace!.canWrite).toBe(true);
    expect(body.workspace!.meetingCount).toBe(1);
    expect(body.workspace!.memberCount).toBe(2);
    expect(body.workspace!.ownerNames).toHaveLength(1);
    expect(body.workspace!.ownerNames[0]).toMatch(/^Workspaces/);
    expect(body.workspace!.deletion).toBeNull();

    const anonymous = await callAndWait("/api/workspaces");
    expect(anonymous.status).toBe(401);
    expect((await json<{ error: string }>(anonymous)).error).toBe("unauthorized");
  });

  it("resolves a member's workspace read-only and never another owner's workspace", async () => {
    const owner = await ownerActor();
    const member = await memberActor(owner, "member");
    const stranger = await ownerActor("Someone else's team");

    const asMember = await json<WorkspaceBody>(await callAndWait("/api/workspaces", {}, member.token));
    expect(asMember.workspace!.id).toBe(owner.workspace.id);
    expect(asMember.workspace!.name).toBe("Product team");
    expect(asMember.workspace!.role).toBe("member");
    expect(asMember.workspace!.canWrite).toBe(false);

    const asStranger = await json<WorkspaceBody>(await callAndWait("/api/workspaces", {}, stranger.token));
    expect(asStranger.workspace!.id).toBe(stranger.workspace.id);
    expect(asStranger.workspace!.name).toBe("Someone else's team");

    // A member reads the members list but never writes it.
    const members = await callAndWait("/api/workspaces/members", {}, member.token);
    expect(members.status).toBe(200);
    const listed = await json<MembersBody>(members);
    expect(listed.workspace!.role).toBe("member");
    expect(listed.workspace!.canWrite).toBe(false);

    const refused = await callAndWait(
      "/api/workspaces/members",
      { method: "POST", body: JSON.stringify({ email: "new.person@fennellabs.io", role: "member" }) },
      member.token,
    );
    expect(refused.status).toBe(403);
    expect((await json<{ error: string }>(refused)).error).toBe("forbidden");
  });

  it("answers a signed-in user with no workspace and no membership with null", async () => {
    const { user } = await findOrCreateUser(env.DB, `lonely.${Date.now()}@example.com`);
    const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
    const body = await json<WorkspaceBody>(await callAndWait("/api/workspaces", {}, token));
    expect(body.workspace).toBeNull();
    const members = await json<MembersBody>(await callAndWait("/api/workspaces/members", {}, token));
    expect(members.members).toEqual([]);
    expect(members.workspace).toBeNull();
  });
});

describe("PATCH /api/workspaces", () => {
  it("renames and localizes only the caller's workspace", async () => {
    const owner = await ownerActor();
    const other = await ownerActor("Other team");

    const response = await callAndWait(
      "/api/workspaces",
      { method: "PATCH", body: JSON.stringify({ name: "Fennell Labs", timeZone: "Europe/Berlin" }) },
      owner.token,
    );
    expect(response.status).toBe(200);
    const body = await json<WorkspaceBody>(response);
    expect(body.workspace!.name).toBe("Fennell Labs");
    expect(body.workspace!.timeZone).toBe("Europe/Berlin");

    expect((await findWorkspace(env.DB, owner.userId, owner.workspace.id))!.name).toBe("Fennell Labs");
    expect((await findWorkspace(env.DB, other.userId, other.workspace.id))!.name).toBe("Other team");
  });

  it("refuses an empty name and an unknown time zone with the failing path", async () => {
    const owner = await ownerActor();

    const blank = await callAndWait(
      "/api/workspaces",
      { method: "PATCH", body: JSON.stringify({ name: "   " }) },
      owner.token,
    );
    expect(blank.status).toBe(400);
    const blankBody = await json<{ error: string; issues: Array<{ path: string }> }>(blank);
    expect(blankBody.error).toBe("validation_error");
    expect(blankBody.issues.map((issue) => issue.path)).toContain("name");

    const zone = await callAndWait(
      "/api/workspaces",
      { method: "PATCH", body: JSON.stringify({ timeZone: "Mars/Olympus" }) },
      owner.token,
    );
    expect(zone.status).toBe(400);
    expect((await json<{ issues: Array<{ path: string }> }>(zone)).issues.map((issue) => issue.path)).toContain(
      "timeZone",
    );

    const member = await memberActor(owner, "viewer");
    const refused = await callAndWait("/api/workspaces", { method: "PATCH", body: JSON.stringify({ name: "Nope" }) }, member.token);
    expect(refused.status).toBe(403);
  });
});

describe("GET and POST /api/workspaces/members", () => {
  it("lists verified members and pending invitations, and invites one address once", async () => {
    const owner = await ownerActor();
    await createWorkspaceMember(env.DB, {
      ownerId: owner.userId,
      workspaceId: owner.workspace.id,
      email: "priya.raman@fennellabs.io",
      role: "member",
      verifiedAt: Date.now(),
    });
    await createWorkspaceMember(env.DB, {
      ownerId: owner.userId,
      workspaceId: owner.workspace.id,
      email: "kenji.watanabe@fennellabs.io",
      role: "viewer",
    });

    const listed = await json<MembersBody>(await callAndWait("/api/workspaces/members", {}, owner.token));
    const me = listed.members.find((member) => member.email === owner.email)!;
    expect(me.isYou).toBe(true);
    expect(me.role).toBe("owner");
    const priya = listed.members.find((member) => member.email === "priya.raman@fennellabs.io")!;
    expect(priya.state).toBe("active");
    expect(priya.verified).toBe(true);
    const kenji = listed.members.find((member) => member.email === "kenji.watanabe@fennellabs.io")!;
    expect(kenji.state).toBe("invited");
    expect(kenji.verified).toBe(false);

    const invited = await callAndWait(
      "/api/workspaces/members",
      { method: "POST", body: JSON.stringify({ email: "ana.v@fennellabs.io", role: "member" }) },
      owner.token,
    );
    expect(invited.status).toBe(200);
    const afterInvite = await json<MembersBody>(invited);
    const ana = afterInvite.members.find((member) => member.email === "ana.v@fennellabs.io")!;
    expect(ana.role).toBe("member");
    expect(ana.state).toBe("invited");

    const duplicate = await callAndWait(
      "/api/workspaces/members",
      { method: "POST", body: JSON.stringify({ email: "priya.raman@fennellabs.io", role: "viewer" }) },
      owner.token,
    );
    expect(duplicate.status).toBe(409);
    expect((await json<{ error: string }>(duplicate)).error).toBe("member_exists");

    const invalid = await callAndWait(
      "/api/workspaces/members",
      { method: "POST", body: JSON.stringify({ email: "not-an-email", role: "member" }) },
      owner.token,
    );
    expect(invalid.status).toBe(400);
    expect((await json<{ issues: Array<{ path: string }> }>(invalid)).issues.map((issue) => issue.path)).toContain(
      "email",
    );
  });

  it("revokes one membership by id and leaves the other owners' rows alone", async () => {
    const owner = await ownerActor();
    const other = await ownerActor("Other team");
    await createWorkspaceMember(env.DB, {
      ownerId: other.userId,
      workspaceId: other.workspace.id,
      email: "dmitri.volkov@fennellabs.io",
      role: "owner",
      verifiedAt: Date.now(),
    });
    const target = await createWorkspaceMember(env.DB, {
      ownerId: owner.userId,
      workspaceId: owner.workspace.id,
      email: "dmitri.volkov@fennellabs.io",
      role: "owner",
      verifiedAt: Date.now(),
    });

    const response = await callAndWait(
      "/api/workspaces/members",
      { method: "POST", body: JSON.stringify({ memberId: target.id, revoke: true }) },
      owner.token,
    );
    expect(response.status).toBe(200);
    const after = await json<MembersBody>(response);
    expect(after.members.some((member) => member.email === "dmitri.volkov@fennellabs.io")).toBe(false);

    // The other workspace's owner row of the same address is untouched.
    const otherList = await json<MembersBody>(await callAndWait("/api/workspaces/members", {}, other.token));
    expect(otherList.members.some((member) => member.email === "dmitri.volkov@fennellabs.io")).toBe(true);

    const missing = await callAndWait(
      "/api/workspaces/members",
      { method: "POST", body: JSON.stringify({ memberId: "does-not-exist", revoke: true }) },
      owner.token,
    );
    expect(missing.status).toBe(404);
  });
});

describe("GET and PATCH /api/workspaces/privacy", () => {
  it("answers the retention, the disclosure and the counts", async () => {
    const owner = await ownerActor();
    await meetingFor(owner);
    const response = await callAndWait("/api/workspaces/privacy", {}, owner.token);
    expect(response.status).toBe(200);
    const body = await json<PrivacyBody>(response);
    expect(body.privacy.audioDays).toBe(30);
    expect(body.privacy.contentDays).toBe(90);
    expect(body.privacy.disclosureVersion).toBe("1");
    expect(body.privacy.disclosureText).toContain("Product team");
    expect(body.privacy.disclosureApprovedAt).not.toBeNull();
    expect(body.privacy.meetingCount).toBe(1);
    expect(body.privacy.deletion).toBeNull();
    expect(body.workspace!.canWrite).toBe(true);
  });

  it("validates the retention values and the disclosure before writing", async () => {
    const owner = await ownerActor();

    const shortAudio = await callAndWait(
      "/api/workspaces/privacy",
      { method: "PATCH", body: JSON.stringify({ audioDays: 3 }) },
      owner.token,
    );
    expect(shortAudio.status).toBe(400);
    expect(
      (await json<{ issues: Array<{ path: string }> }>(shortAudio)).issues.map((issue) => issue.path),
    ).toContain("audioDays");

    const reversed = await callAndWait(
      "/api/workspaces/privacy",
      { method: "PATCH", body: JSON.stringify({ audioDays: 180, contentDays: 30 }) },
      owner.token,
    );
    expect(reversed.status).toBe(400);
    expect((await json<{ issues: Array<{ path: string }> }>(reversed)).issues.map((issue) => issue.path)).toContain(
      "contentDays",
    );

    const unknownVersion = await callAndWait(
      "/api/workspaces/privacy",
      { method: "PATCH", body: JSON.stringify({ disclosureVersion: "99" }) },
      owner.token,
    );
    expect(unknownVersion.status).toBe(400);

    const saved = await callAndWait(
      "/api/workspaces/privacy",
      { method: "PATCH", body: JSON.stringify({ audioDays: 7, contentDays: 30 }) },
      owner.token,
    );
    expect(saved.status).toBe(200);
    const body = await json<PrivacyBody>(saved);
    expect(body.privacy.audioDays).toBe(7);
    expect(body.privacy.contentDays).toBe(30);
    expect((await findWorkspace(env.DB, owner.userId, owner.workspace.id))!.privacyAudioDays).toBe(7);

    const member = await memberActor(owner, "member");
    const refused = await callAndWait(
      "/api/workspaces/privacy",
      { method: "PATCH", body: JSON.stringify({ audioDays: 7 }) },
      member.token,
    );
    expect(refused.status).toBe(403);
  });
});

describe("POST /api/workspaces/delete", () => {
  it("requires the typed workspace name before anything is deleted", async () => {
    const owner = await ownerActor();
    const meeting = await meetingFor(owner);

    const mismatch = await callAndWait(
      "/api/workspaces/delete",
      { method: "POST", body: JSON.stringify({ workspaceName: "Product" }) },
      owner.token,
    );
    expect(mismatch.status).toBe(400);
    expect((await json<{ issues: Array<{ path: string }> }>(mismatch)).issues.map((issue) => issue.path)).toContain(
      "workspaceName",
    );

    const still = await callAndWait(`/api/meetings/${meeting.id}`, {}, owner.token);
    expect(still.status).toBe(200);
    expect((await findWorkspace(env.DB, owner.userId, owner.workspace.id))!.deletedAt).toBeNull();
  });

  it("tombstones first, fences every read and send, and completes each cleanup step", async () => {
    const owner = await ownerActor();
    const meeting = await meetingFor(owner);
    await processed(owner, meeting, "priya.raman@fennellabs.io");

    const response = await callAndWait(
      "/api/workspaces/delete",
      { method: "POST", body: JSON.stringify({ workspaceName: "Product team" }) },
      owner.token,
    );
    expect(response.status).toBe(202);
    const body = await json<{ deletionJob: DeletionBody; workspace: { canWrite: boolean } }>(response);
    expect(body.deletionJob.complete).toBe(true);
    expect(body.deletionJob.state).toBe("complete");
    expect(body.deletionJob.completedAt).not.toBeNull();
    expect(body.deletionJob.steps.map((step) => step.key)).toEqual(["access", "scheduled", "audio", "content", "index"]);
    expect(body.deletionJob.steps.every((step) => step.state === "done")).toBe(true);
    expect(body.workspace.canWrite).toBe(false);

    // The tombstone is written before the cleanup: the workspace is fenced at once.
    expect((await findWorkspace(env.DB, owner.userId, owner.workspace.id))!.deletedAt).not.toBeNull();

    // Reads are fenced: the meeting no longer lists and its detail answers 404.
    const list = await json<{ rows: unknown[]; count: number }>(await callAndWait("/api/meetings", {}, owner.token));
    expect(list.rows).toEqual([]);
    expect(list.count).toBe(0);
    const detail = await callAndWait(`/api/meetings/${meeting.id}`, {}, owner.token);
    expect(detail.status).toBe(404);

    // Sends are fenced: the workflow refuses before it creates a version or a delivery row.
    const queue = new RecordingQueue();
    const provider = new RecordingProvider();
    const run = await runRecapDelivery({
      db: env.DB,
      env: env as never,
      ownerId: owner.userId,
      workspaceId: owner.workspace.id,
      meetingId: meeting.id,
      queue,
      provider,
    });
    expect(run.fenced).toBe(true);
    expect(run.deliveries).toEqual([]);
    expect(queue.messages).toEqual([]);
    expect(provider.messages).toEqual([]);
    expect(await listRecapDeliveriesForMeeting(env.DB, owner.userId, meeting.id)).toEqual([]);

    // Every later write answers 409 and never resurrects the workspace.
    const rename = await callAndWait(
      "/api/workspaces",
      { method: "PATCH", body: JSON.stringify({ name: "Resurrected" }) },
      owner.token,
    );
    expect(rename.status).toBe(409);
    expect((await json<{ error: string }>(rename)).error).toBe("deletion_pending");
  });

  it("reports a failed step as incomplete and resumes it on a second request", async () => {
    const owner = await ownerActor();
    const meeting = await meetingFor(owner);

    const job = await createDeletionJob(env.DB, {
      ownerId: owner.userId,
      workspaceId: owner.workspace.id,
      state: "failed",
      requestedAt: Date.now(),
    });
    await createDeletionJobStep(env.DB, {
      ownerId: owner.userId,
      jobId: job.id,
      step: "access",
      state: "done",
      attempts: 1,
      detail: null,
    });
    await createDeletionJobStep(env.DB, {
      ownerId: owner.userId,
      jobId: job.id,
      step: "scheduled",
      state: "done",
      attempts: 1,
      detail: null,
    });
    await createDeletionJobStep(env.DB, {
      ownerId: owner.userId,
      jobId: job.id,
      step: "audio",
      state: "done",
      attempts: 1,
      detail: null,
    });
    await createDeletionJobStep(env.DB, {
      ownerId: owner.userId,
      jobId: job.id,
      step: "content",
      state: "done",
      attempts: 1,
      detail: null,
    });
    const failed = await createDeletionJobStep(env.DB, {
      ownerId: owner.userId,
      jobId: job.id,
      step: "index",
      state: "failed",
      attempts: 1,
      detail: "The search index delete timed out.",
    });

    const before = await callAndWait("/api/workspaces/privacy", {}, owner.token);
    const pending = await json<PrivacyBody>(before);
    expect(pending.privacy.deletion!.complete).toBe(false);
    expect(pending.privacy.deletion!.state).toBe("failed");
    const failedStep = pending.privacy.deletion!.steps.find((step) => step.key === "index")!;
    expect(failedStep.state).toBe("failed");
    expect(failedStep.message).toContain("Search");

    // A second request with the same typed name resumes the same job instead of starting a new one.
    const resumed = await callAndWait(
      "/api/workspaces/delete",
      { method: "POST", body: JSON.stringify({ workspaceName: "Product team" }) },
      owner.token,
    );
    expect(resumed.status).toBe(202);
    const body = await json<{ deletionJob: DeletionBody }>(resumed);
    expect(body.deletionJob.id).toBe(job.id);
    expect(body.deletionJob.complete).toBe(true);
    const steps = await listDeletionJobSteps(env.DB, owner.userId, job.id);
    expect(steps.find((step) => step.step === "index")!.state).toBe("done");
    expect(steps.find((step) => step.step === "index")!.attempts).toBeGreaterThan(failed.attempts);

    // The steps were already recorded as done, so the meeting row is still in D1; the tombstone is
    // what fences it. Reads answer nothing and the detail answers 404, never a leaked row.
    const kept = await env.DB.prepare("SELECT COUNT(*) AS n FROM meetings WHERE owner_id = ? AND id = ?")
      .bind(owner.userId, meeting.id)
      .first<{ n: number }>();
    expect(kept?.n).toBe(1);
    const list = await json<{ count: number }>(await callAndWait("/api/meetings", {}, owner.token));
    expect(list.count).toBe(0);
    expect((await callAndWait(`/api/meetings/${meeting.id}`, {}, owner.token)).status).toBe(404);
  });

  it("never deletes another owner's workspace", async () => {
    const owner = await ownerActor();
    const other = await ownerActor("Other team");
    const otherMeeting = await meetingFor(other);

    const response = await callAndWait(
      "/api/workspaces/delete",
      { method: "POST", body: JSON.stringify({ workspaceName: "Other team" }) },
      owner.token,
    );
    // The name is read only from the caller's own workspace, so it does not match.
    expect(response.status).toBe(400);
    expect((await findWorkspace(env.DB, other.userId, other.workspace.id))!.deletedAt).toBeNull();
    expect((await callAndWait(`/api/meetings/${otherMeeting.id}`, {}, other.token)).status).toBe(200);
  });
});

describe("GET /api/usage", () => {
  it("answers the operational limits with the workspace name and no paid plan", async () => {
    const owner = await ownerActor();
    const response = await callAndWait("/api/usage", {}, owner.token);
    expect(response.status).toBe(200);
    const body = await json<{
      capturedSeconds: number;
      reservedSeconds: number;
      remainingSeconds: number;
      concurrency: number;
      durationCap: number;
      limitSeconds: number;
      workspaceName: string | null;
      workspaceConcurrency: number;
      schedulingHorizonDays: number;
      admissionWaitMinutes: number;
      heldOccurrences: Array<{ id: string; title: string }>;
    }>(response);
    expect(body.limitSeconds).toBe(120_000);
    expect(body.workspaceName).toBe("Product team");
    expect(body.workspaceConcurrency).toBeGreaterThan(body.concurrency - 1);
    expect(body.schedulingHorizonDays).toBe(90);
    expect(body.admissionWaitMinutes).toBe(10);
    expect(body.heldOccurrences).toEqual([]);
    expect(body.remainingSeconds).toBe(body.limitSeconds - body.capturedSeconds - body.reservedSeconds);
  });
});
