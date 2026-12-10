// /api/workspaces: the workspace controls (S-21 to S-24, FR-11). GET and PATCH the workspace, GET and
// POST its members, GET and PATCH its privacy retention and disclosure, the typed deletion and the
// usage limits. Every read resolves the workspace the caller owns or belongs to; every write requires
// the workspace's own owner id and calls can() at the boundary. A member without the owner role reads
// and never writes (403), and a tombstoned workspace answers 409 to every write. SQL stays in src/db/.
import { Hono } from "hono";
import {
  countMeetingsByWorkspace,
  createWorkspaceMember,
  findUserById,
  findWorkspace,
  findWorkspaceMemberAnyState,
  revokeWorkspaceMember,
  updateWorkspace,
} from "../../db/index.js";
import {
  MembersWriteSchema,
  PrivacyPatchSchema,
  WorkspaceDeleteSchema,
  WorkspacePatchSchema,
} from "../../schemas/workspaces.js";
import { can } from "../../policy/can.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { personName } from "../dto.js";
import { startOrResumeDeletion } from "../deletion.js";
import { ApiError, jsonResponse } from "../http.js";
import { log } from "../log.js";
import { parseBody } from "../validate.js";
import {
  membersFor,
  privacyDto,
  resolveWorkspaceForUser,
  toWorkspaceSummary,
  workspaceSettings,
  type ResolvedWorkspace,
} from "../workspaces.js";

export const workspacesRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

function displayName(email: string): string {
  return personName(email) ?? email;
}

/** A write needs the workspace's own owner: a member's row belongs to another owner, never written. */
function requireOwner(user: { id: string; email: string }, resolved: ResolvedWorkspace | null): ResolvedWorkspace {
  if (!resolved) throw new ApiError(404, "not_found", "There is no workspace for this account.");
  const allowed =
    resolved.workspace.ownerId === user.id && can(user, "workspace.write", { ownerId: resolved.workspace.ownerId });
  if (!allowed) throw new ApiError(403, "forbidden", "Only an owner can change workspace settings.");
  return resolved;
}

/** The tombstone blocks every write while the cleanup runs, and never reports it as done early. */
function requireLive(resolved: ResolvedWorkspace): void {
  if (resolved.workspace.deletedAt !== null) {
    throw new ApiError(409, "deletion_pending", "This workspace is being deleted. Nothing can change until the cleanup finishes.");
  }
}

async function membersPayload(db: D1Database, user: { id: string; email: string }, resolved: ResolvedWorkspace | null) {
  if (!resolved) return { members: [], workspace: null };
  const [members, meetingCount] = await Promise.all([
    membersFor(db, resolved.workspace, user.email),
    countMeetingsByWorkspace(db, resolved.workspace.ownerId, resolved.workspace.id),
  ]);
  return { members, workspace: toWorkspaceSummary(resolved.workspace, resolved.role, meetingCount) };
}

workspacesRoutes.get("/api/workspaces", requireUser(), async (c) => {
  const user = c.get("user");
  const resolved = await resolveWorkspaceForUser(c.env.DB, user);
  if (!resolved) return jsonResponse({ workspace: null });
  return jsonResponse({ workspace: await workspaceSettings({ db: c.env.DB, user, resolved }) });
});

workspacesRoutes.patch("/api/workspaces", requireUser(), async (c) => {
  const user = c.get("user");
  const resolved = requireOwner(user, await resolveWorkspaceForUser(c.env.DB, user));
  requireLive(resolved);
  const body = await parseBody(c.req.raw, WorkspacePatchSchema);
  const updated = await updateWorkspace(c.env.DB, user.id, resolved.workspace.id, {
    name: body.name,
    timeZone: body.timeZone,
  });
  if (!updated) throw new ApiError(404, "not_found", "There is no workspace with this id.");
  log("info", "workspace_settings_updated", { workspaceId: updated.id });
  return jsonResponse({ workspace: await workspaceSettings({ db: c.env.DB, user, resolved: { workspace: updated, role: resolved.role } }) });
});

workspacesRoutes.get("/api/workspaces/members", requireUser(), async (c) => {
  const user = c.get("user");
  const resolved = await resolveWorkspaceForUser(c.env.DB, user);
  return jsonResponse(await membersPayload(c.env.DB, user, resolved));
});

workspacesRoutes.post("/api/workspaces/members", requireUser(), async (c) => {
  const user = c.get("user");
  const resolved = requireOwner(user, await resolveWorkspaceForUser(c.env.DB, user));
  requireLive(resolved);
  const body = await parseBody(c.req.raw, MembersWriteSchema);
  const db = c.env.DB;

  if ("revoke" in body) {
    const revoked = await revokeWorkspaceMember(db, user.id, body.memberId, Date.now());
    if (!revoked) throw new ApiError(404, "not_found", "There is no member with this id.");
    log("info", "workspace_member_revoked", { workspaceId: resolved.workspace.id });
    return jsonResponse(await membersPayload(db, user, resolved));
  }

  const owner = await findUserById(db, resolved.workspace.ownerId);
  if (owner && owner.email === body.email) {
    throw new ApiError(409, "member_exists", "That address already owns this workspace.");
  }
  const existing = await findWorkspaceMemberAnyState(db, user.id, resolved.workspace.id, body.email);
  if (existing && existing.revokedAt === null) {
    throw new ApiError(409, "member_exists", "That address is already a member of this workspace.");
  }
  if (existing) {
    await revokeWorkspaceMember(db, user.id, existing.id, Date.now());
  }
  await createWorkspaceMember(db, {
    ownerId: user.id,
    workspaceId: resolved.workspace.id,
    email: body.email,
    role: body.role,
    verifiedAt: null,
  });
  log("info", "workspace_member_invited", { workspaceId: resolved.workspace.id });
  return jsonResponse(await membersPayload(db, user, resolved));
});

workspacesRoutes.get("/api/workspaces/privacy", requireUser(), async (c) => {
  const user = c.get("user");
  const resolved = await resolveWorkspaceForUser(c.env.DB, user);
  if (!resolved) throw new ApiError(404, "not_found", "There is no workspace for this account.");
  const privacy = await privacyDto({ db: c.env.DB, user, resolved });
  return jsonResponse({
    privacy,
    workspace: toWorkspaceSummary(resolved.workspace, resolved.role, privacy.meetingCount),
  });
});

workspacesRoutes.patch("/api/workspaces/privacy", requireUser(), async (c) => {
  const user = c.get("user");
  const resolved = requireOwner(user, await resolveWorkspaceForUser(c.env.DB, user));
  requireLive(resolved);
  const body = await parseBody(c.req.raw, PrivacyPatchSchema);
  const updated = await updateWorkspace(c.env.DB, user.id, resolved.workspace.id, {
    privacyAudioDays: body.audioDays,
    privacyContentDays: body.contentDays,
    disclosureVersion: body.disclosureVersion,
  });
  if (!updated) throw new ApiError(404, "not_found", "There is no workspace with this id.");
  const privacy = await privacyDto({ db: c.env.DB, user, resolved: { workspace: updated, role: resolved.role } });
  return jsonResponse({ privacy, workspace: toWorkspaceSummary(updated, resolved.role, privacy.meetingCount) });
});

workspacesRoutes.post("/api/workspaces/delete", requireUser(), async (c) => {
  const user = c.get("user");
  const resolved = requireOwner(user, await resolveWorkspaceForUser(c.env.DB, user));
  const body = await parseBody(c.req.raw, WorkspaceDeleteSchema);
  if (body.workspaceName !== resolved.workspace.name) {
    throw new ApiError(400, "validation_error", "Type the workspace name exactly to confirm.", {
      issues: [{ path: "workspaceName", message: `Type ${resolved.workspace.name} exactly to confirm.` }],
    });
  }
  const deletionJob = await startOrResumeDeletion({
    db: c.env.DB,
    ownerId: resolved.workspace.ownerId,
    workspaceId: resolved.workspace.id,
    requestedBy: displayName(user.email),
  });
  const workspace = await findWorkspace(c.env.DB, resolved.workspace.ownerId, resolved.workspace.id);
  const meetingCount = await countMeetingsByWorkspace(c.env.DB, resolved.workspace.ownerId, resolved.workspace.id);
  return jsonResponse(
    {
      deletionJob,
      workspace: toWorkspaceSummary(workspace ?? resolved.workspace, resolved.role, meetingCount),
    },
    202,
  );
});
