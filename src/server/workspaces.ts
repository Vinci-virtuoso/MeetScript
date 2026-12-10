// The workspace settings presenters (S-21 to S-24, FR-11). They resolve the workspace a signed-in
// user may see: the one they own, else one they are a live member of, and a tombstoned workspace last
// so the deletion state is still readable after the cleanup. Every read is scoped to the workspace
// owner's id; a member without the owner id can read and never write.
import {
  countMeetingsByWorkspace,
  findUserById,
  findWorkspaceByIdSystem,
  latestDeletionJobForWorkspace,
  listDeletionJobSteps,
  listMembershipsByEmail,
  listWorkspaceMembersIn,
  listWorkspaces,
  type User,
  type Workspace,
  type WorkspaceMember,
} from "../db/index.js";
import {
  CURRENT_DISCLOSURE_VERSION,
  type DeletionJobDto,
  type MemberDto,
  type PrivacyDto,
  type WorkspaceRole,
  type WorkspaceSettings,
  type WorkspaceSummary,
} from "../schemas/workspaces.js";
import { deletionJobDto } from "./deletion.js";
import { personName } from "./dto.js";

/** How long an unverified invitation stays open. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface ResolvedWorkspace {
  workspace: Workspace;
  role: WorkspaceRole;
}

const ROLES: readonly string[] = ["owner", "member", "viewer"];
const ROLE_RANK: Record<string, number> = { owner: 0, member: 1, viewer: 2 };

function asRole(value: string): WorkspaceRole {
  return ROLES.includes(value) ? (value as WorkspaceRole) : "member";
}

/**
 * The workspace of the signed-in user, in this order: one they own and still live, one they are a
 * live member of, a tombstoned one they own, a tombstoned one they belonged to. A signed-in user
 * with none of these has no workspace.
 */
export async function resolveWorkspaceForUser(db: D1Database, user: User): Promise<ResolvedWorkspace | null> {
  const owned = await listWorkspaces(db, user.id);
  const liveOwned = owned.find((workspace) => workspace.deletedAt === null);
  if (liveOwned) return { workspace: liveOwned, role: "owner" };

  const memberships = await listMembershipsByEmail(db, user.email);
  const live: ResolvedWorkspace[] = [];
  const tombstoned: ResolvedWorkspace[] = [];
  for (const membership of memberships) {
    const workspace = await findWorkspaceByIdSystem(db, membership.workspaceId);
    if (!workspace) continue;
    const resolved = { workspace, role: asRole(membership.role) };
    if (workspace.deletedAt === null) live.push(resolved);
    else tombstoned.push(resolved);
  }
  if (live[0]) return live[0];
  const deletedOwned = owned.find((workspace) => workspace.deletedAt !== null);
  if (deletedOwned) return { workspace: deletedOwned, role: "owner" };
  return tombstoned[0] ?? null;
}

export function toWorkspaceSummary(workspace: Workspace, role: WorkspaceRole, meetingCount: number): WorkspaceSummary {
  return {
    id: workspace.id,
    name: workspace.name,
    role,
    canWrite: role === "owner" && workspace.deletedAt === null,
    meetingCount,
  };
}

function toMember(member: WorkspaceMember, viewerEmail: string): MemberDto {
  const verified = member.verifiedAt !== null;
  return {
    id: member.id,
    name: personName(member.email) ?? member.email,
    email: member.email,
    role: asRole(member.role),
    state: verified ? "active" : "invited",
    verified,
    invitedAt: member.createdAt,
    expiresAt: verified ? null : member.createdAt + INVITATION_TTL_MS,
    isYou: member.email === viewerEmail,
  };
}

/** The live members plus the owner's own row when onboarding never wrote one, you first. */
export async function membersFor(
  db: D1Database,
  workspace: Workspace,
  viewerEmail: string,
): Promise<MemberDto[]> {
  const [rows, owner] = await Promise.all([
    listWorkspaceMembersIn(db, workspace.ownerId, workspace.id),
    findUserById(db, workspace.ownerId),
  ]);
  const members = rows.map((row) => toMember(row, viewerEmail));
  if (owner && !rows.some((row) => row.email === owner.email)) {
    members.unshift({
      id: `owner:${workspace.id}`,
      name: personName(owner.email) ?? owner.email,
      email: owner.email,
      role: "owner",
      state: "active",
      verified: true,
      invitedAt: workspace.createdAt,
      expiresAt: null,
      isYou: owner.email === viewerEmail,
    });
  }
  members.sort(
    (a, b) =>
      Number(b.isYou) - Number(a.isYou) || ROLE_RANK[a.role]! - ROLE_RANK[b.role]! || a.invitedAt - b.invitedAt,
  );
  return members;
}

export function disclosureText(workspaceName: string): string {
  return `This meeting is recorded by MeetScript for ${workspaceName}. Say “stop recording” or leave the meeting if you do not agree.`;
}

/** The latest deletion job with its step rows, or null when this workspace was never deleted. */
export async function currentDeletion(db: D1Database, workspace: Workspace): Promise<DeletionJobDto | null> {
  const job = await latestDeletionJobForWorkspace(db, workspace.ownerId, workspace.id);
  if (!job) return null;
  const [steps, owner] = await Promise.all([
    listDeletionJobSteps(db, workspace.ownerId, job.id),
    findUserById(db, workspace.ownerId),
  ]);
  return deletionJobDto(job, steps, owner ? (personName(owner.email) ?? owner.email) : null);
}

export interface SettingsContext {
  db: D1Database;
  user: User;
  resolved: ResolvedWorkspace;
}

/** S-21's full payload: the name, the default zone, the owners, the counts and any deletion. */
export async function workspaceSettings({ db, user, resolved }: SettingsContext): Promise<WorkspaceSettings> {
  const { workspace, role } = resolved;
  const [members, deletion, meetingCount] = await Promise.all([
    membersFor(db, workspace, user.email),
    currentDeletion(db, workspace),
    countMeetingsByWorkspace(db, workspace.ownerId, workspace.id),
  ]);
  const ownerNames = members.filter((member) => member.role === "owner").map((member) => member.name);
  return {
    id: workspace.id,
    name: workspace.name,
    timeZone: workspace.timeZone,
    createdAt: workspace.createdAt,
    ownerNames,
    role,
    canWrite: role === "owner" && workspace.deletedAt === null,
    meetingCount,
    memberCount: members.length,
    deletion,
  };
}

/** S-23's payload: retention, the approved disclosure copy, the counts and any deletion. */
export async function privacyDto({ db, user, resolved }: SettingsContext): Promise<PrivacyDto> {
  const { workspace } = resolved;
  const [members, deletion, owner, meetingCount] = await Promise.all([
    membersFor(db, workspace, user.email),
    currentDeletion(db, workspace),
    findUserById(db, workspace.ownerId),
    countMeetingsByWorkspace(db, workspace.ownerId, workspace.id),
  ]);
  return {
    audioDays: workspace.privacyAudioDays,
    contentDays: workspace.privacyContentDays,
    disclosureVersion: workspace.disclosureVersion ?? CURRENT_DISCLOSURE_VERSION,
    disclosureText: disclosureText(workspace.name),
    disclosureApprovedBy: owner ? (personName(owner.email) ?? owner.email) : null,
    disclosureApprovedAt: workspace.createdAt,
    meetingCount,
    memberCount: members.length,
    deletion,
  };
}
