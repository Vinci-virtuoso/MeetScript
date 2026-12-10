"use client";

// S-22 Members: the verified members and their roles, a pending invitation with its expiry, the
// revoke confirmation and the invite form. The page reads GET /api/workspaces/members and writes
// POST /api/workspaces/members (an invite or a revoke). Revocation asks first, names the person and
// the workspace, and never removes the owner's own row.
import * as React from "react";
import { cn } from "cn";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  SettingsCard,
  SettingsCardHeader,
  SettingsError,
  SettingsHeading,
  SettingsLoadingLabel,
  SettingsNav,
  SettingsToast,
  ICONS,
  Icon,
  initialsOf,
} from "@/components/settings/SettingsChrome";
import {
  MembersResponseSchema,
  WorkspaceRoleSchema,
  type MemberDto,
  type WorkspaceSummary,
} from "@/schemas/workspaces";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { shortDay } from "@/lib/format";

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; members: MemberDto[]; workspace: WorkspaceSummary | null };

const ROLE_ITEMS = [
  { value: "member", label: "Member" },
  { value: "viewer", label: "Viewer" },
  { value: "owner", label: "Owner" },
];

const ROLE_LABELS: Record<string, string> = { owner: "Owner", member: "Member", viewer: "Viewer" };

function firstName(name: string): string {
  return name.split(/\s+/).filter(Boolean)[0] ?? name;
}

function MembersPage() {
  const [hydrated, setHydrated] = React.useState(false);
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState("member");
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = React.useState<MemberDto | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);
  const loadId = React.useRef(0);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = React.useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  React.useEffect(() => {
    setHydrated(true);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const load = React.useCallback(async () => {
    const id = ++loadId.current;
    setView({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/settings/members"));
      return;
    }
    if (session.status !== "signed-in") return;
    try {
      const response = await apiFetch("/api/workspaces/members");
      const data = MembersResponseSchema.parse(await response.json());
      if (id !== loadId.current) return;
      setView({ kind: "ready", members: data.members, workspace: data.workspace });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/settings/members"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({
        kind: "error",
        message: failure?.message ?? "Unable to load members.",
        requestId: failure?.requestId ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load();
  }, [hydrated, load]);

  const workspace = view.kind === "ready" ? view.workspace : null;
  const members = view.kind === "ready" ? view.members : [];
  const canWrite = workspace?.canWrite ?? false;
  const workspaceName = workspace?.name ?? "this workspace";

  async function write(body: unknown, options: { invitationTo?: string; revoked?: string }): Promise<boolean> {
    setBusy(true);
    try {
      const response = await apiFetch("/api/workspaces/members", { method: "POST", body: JSON.stringify(body) });
      const data = MembersResponseSchema.parse(await response.json());
      setView({ kind: "ready", members: data.members, workspace: data.workspace });
      if (options.invitationTo) {
        setEmail("");
        showToast(`Invitation sent to ${options.invitationTo}.`);
      }
      if (options.revoked) showToast(`Removed ${options.revoked} from ${workspaceName}.`);
      return true;
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast(failure?.message ?? "Unable to change the members. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function invite(): Promise<void> {
    const address = email.trim();
    if (!address || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      setEmailError("Use an email address such as name@company.com.");
      return;
    }
    const parsed = WorkspaceRoleSchema.safeParse(role);
    if (!parsed.success) return;
    setEmailError(null);
    await write({ email: address, role: parsed.data }, { invitationTo: address });
  }

  async function revoke(): Promise<void> {
    if (!revokeTarget) return;
    const target = revokeTarget;
    const changed = await write({ memberId: target.id, revoke: true }, { revoked: target.name });
    if (changed) setRevokeTarget(null);
  }

  const stateName =
    view.kind === "loading"
      ? "loading"
      : view.kind === "error"
        ? "error"
        : revokeTarget
          ? "revoke-confirm"
          : members.length <= 1
            ? "empty"
            : "default";

  return (
    <div
      data-testid="members-island"
      data-state={stateName}
      data-ready={hydrated ? "true" : undefined}
      className="grid gap-6"
    >
      <SettingsHeading workspaceName={workspaceName === "this workspace" ? null : workspaceName} hydrated={hydrated} />
      <SettingsNav current="/app/settings/members" />

      {view.kind === "loading" && (
        <div className="grid gap-2">
          <SettingsLoadingLabel label="Loading members…" />
          <SettingsCard aria-hidden="true">
            <ul className="grid">
              {[70, 64, 58, 52, 46].map((width, index) => (
                <li key={width} className={cn("flex items-center gap-4 px-5 py-4", index > 0 && "border-t border-border")}>
                  <span className="size-10 shrink-0 rounded-full bg-skeleton" />
                  <span className="grid flex-1 gap-2">
                    <span className={cn("block h-3 rounded bg-skeleton", index === 0 && "w-[70%]", index === 1 && "w-[64%]", index === 2 && "w-[58%]", index === 3 && "w-[52%]", index === 4 && "w-[46%]")} />
                    <span className="block h-3 w-[40%] rounded bg-skeleton" />
                  </span>
                </li>
              ))}
            </ul>
          </SettingsCard>
        </div>
      )}

      {view.kind === "error" && (
        <SettingsError
          title="Unable to load members."
          message="Check your connection and try again."
          requestId={view.requestId}
          onRetry={() => void load()}
        />
      )}

      {view.kind === "ready" && (
        <>
          {!canWrite && (
            <div
              role="alert"
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-info-soft px-4 py-4 text-sm leading-snug text-info"
            >
              <Icon shape={ICONS.lock} className="mt-0.5 size-5" />
              <p className="font-semibold">Only owners can change the members.</p>
              <p className="col-start-2">You can read every member and their role.</p>
            </div>
          )}

          {members.length <= 1 ? (
            <SettingsCard>
              <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
                <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
                  <Icon shape={ICONS.users} className="size-7" />
                </div>
                <h2 className="font-heading text-h2 font-normal leading-heading text-text">Only you so far</h2>
                <p className="max-w-[48ch] text-base leading-relaxed text-text-muted">
                  Invite people who should open this workspace’s meetings. Members can never read your agent’s inbox.
                </p>
              </div>
            </SettingsCard>
          ) : (
            <SettingsCard>
              <SettingsCardHeader
                title="Members"
                description={`${members.length} ${members.length === 1 ? "person" : "people"}. Owners manage members, privacy and limits.`}
              />
              <ul aria-label="Members" className="mt-3 grid">
                {members.map((member) => (
                  <li key={member.id} className="border-t border-border">
                    <div className="flex flex-wrap items-start gap-3 px-5 py-4">
                      <span
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-selected text-caption font-semibold"
                        aria-hidden="true"
                      >
                        {initialsOf(member.name, member.email)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="flex flex-wrap items-center gap-2 text-base font-medium leading-snug text-text">
                          <span className="break-words">{member.name}</span>
                          {member.isYou && (
                            <Badge variant="outline" className="min-h-6 rounded-full px-2 text-caption font-medium">
                              You
                            </Badge>
                          )}
                        </h3>
                        <p className="font-mono text-meta break-all text-text-muted">{member.email}</p>
                        {member.state === "invited" && (
                          <p className="mt-1 flex flex-wrap items-center gap-2">
                            <Badge
                              variant="outline"
                              className="min-h-6 gap-1 rounded-full border-transparent bg-warning-soft px-2 text-caption font-medium text-warning"
                            >
                              <Icon shape={ICONS.clock} className="size-3.5" />
                              Invitation pending
                            </Badge>
                            {member.expiresAt && (
                              <span className="text-caption text-text-muted">expires {shortDay(member.expiresAt)}</span>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:justify-end">
                        <Badge variant="outline" className="min-h-6 rounded-full px-2 text-caption font-medium">
                          {ROLE_LABELS[member.role] ?? member.role}
                        </Badge>
                        {canWrite && !member.isYou && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Options for ${member.name}`}
                            onClick={() => setRevokeTarget(member)}
                          >
                            <Icon shape={ICONS.dots} className="size-5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </SettingsCard>
          )}

          {canWrite && (
            <SettingsCard>
              <SettingsCardHeader title="Invite a member" />
              <div className="grid gap-5 px-5 pb-5 pt-4">
                <div className="grid max-w-[var(--layout-form)] gap-5">
                  <div className="grid gap-2">
                    <label htmlFor="member-email" className="text-sm font-medium leading-snug text-text">
                      Email
                    </label>
                    <Input
                      id="member-email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@company.com"
                      value={email}
                      aria-invalid={emailError ? true : undefined}
                      aria-describedby={emailError ? "member-email-error" : undefined}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (emailError) setEmailError(null);
                      }}
                    />
                    {emailError && (
                      <p id="member-email-error" role="alert" className="flex items-start gap-2 text-sm text-danger">
                        <Icon shape={ICONS.alert} className="mt-0.5 size-4" />
                        {emailError}
                      </p>
                    )}
                  </div>
                  <div className="grid gap-2">
                    <span id="member-role-label" className="text-sm font-medium leading-snug text-text">
                      Role
                    </span>
                    <Select
                      id="member-role"
                      labelId="member-role-label"
                      items={ROLE_ITEMS}
                      value={role}
                      onValueChange={setRole}
                    />
                  </div>
                </div>
              </div>
              <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
                <Button
                  className="min-h-11 rounded-full bg-action px-5 text-sm font-semibold text-action-text shadow-[var(--shadow-key)]"
                  disabled={busy}
                  aria-busy={busy ? true : undefined}
                  onClick={() => void invite()}
                >
                  {busy ? (
                    <>
                      <span
                        className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                        aria-hidden="true"
                      />
                      Sending…
                    </>
                  ) : (
                    <>
                      <Icon shape={ICONS.envelope} className="size-5" />
                      Send invitation
                    </>
                  )}
                </Button>
              </footer>
            </SettingsCard>
          )}
        </>
      )}

      <Dialog
        open={revokeTarget !== null}
        role="alertdialog"
        title={revokeTarget ? `Remove ${revokeTarget.name} from ${workspaceName}?` : "Remove this member?"}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        testId="revoke-dialog"
        footer={
          <>
            <Button
              variant="outline"
              className="min-h-11 flex-1 rounded-full px-5 text-sm font-semibold md:flex-none"
              onClick={() => setRevokeTarget(null)}
            >
              Cancel
            </Button>
            <Button
              className="min-h-11 flex-1 rounded-full bg-danger-solid px-5 text-sm font-semibold text-danger-solid-text md:flex-none"
              disabled={busy}
              onClick={() => void revoke()}
            >
              {revokeTarget ? `Remove ${revokeTarget.name}` : "Remove member"}
            </Button>
          </>
        }
      >
        {revokeTarget && (
          <p className="text-base leading-relaxed text-text">
            {firstName(revokeTarget.name)} loses access to the {workspace?.meetingCount ?? 0}{" "}
            {(workspace?.meetingCount ?? 0) === 1 ? "meeting" : "meetings"} in {workspaceName} at once. Meetings their
            agent recorded here stay in the workspace, and their agent keeps working for their other workspaces.
          </p>
        )}
      </Dialog>

      <SettingsToast message={toast} />
    </div>
  );
}

export function MembersSettings() {
  return (
    <ErrorBoundary component="MembersSettings">
      <MembersPage />
    </ErrorBoundary>
  );
}
