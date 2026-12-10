"use client";

// S-21 Workspace settings: the name, the default time zone, the owners and the created date, with the
// owner controls and the deletion entry into Privacy. A member without the owner role sees the same
// read-only card and the reason. Every read and write goes through apiFetch; a failed read keeps the
// retry and the request id, and a failed write keeps the input and says what to do.
import * as React from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Button } from "@/components/ui/button";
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
} from "@/components/settings/SettingsChrome";
import {
  WorkspaceResponseSchema,
  defaultTimeZone,
  timeZoneLabel,
  WORKSPACE_TIME_ZONES,
  type WorkspaceSettings as WorkspaceSettingsDto,
} from "@/schemas/workspaces";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { date } from "@/lib/format";

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; workspace: WorkspaceSettingsDto };

function WorkspaceSettingsPage() {
  const [hydrated, setHydrated] = React.useState(false);
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const [name, setName] = React.useState("");
  const [timeZone, setTimeZone] = React.useState(defaultTimeZone());
  const [nameError, setNameError] = React.useState<string | null>(null);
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
      location.replace(signInUrl("/app/settings/workspace"));
      return;
    }
    if (session.status !== "signed-in") return;
    try {
      const response = await apiFetch("/api/workspaces");
      const data = WorkspaceResponseSchema.parse(await response.json());
      if (id !== loadId.current) return;
      if (!data.workspace) {
        setView({ kind: "error", message: "Create your workspace in onboarding first.", requestId: null });
        return;
      }
      setName(data.workspace.name);
      setTimeZone(data.workspace.timeZone ?? defaultTimeZone());
      setView({ kind: "ready", workspace: data.workspace });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/settings/workspace"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({
        kind: "error",
        message: failure?.message ?? "Unable to load workspace settings.",
        requestId: failure?.requestId ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load();
  }, [hydrated, load]);

  const workspace = view.kind === "ready" ? view.workspace : null;
  const canWrite = workspace?.canWrite ?? false;

  const zoneItems = React.useMemo(() => {
    const items = [...WORKSPACE_TIME_ZONES];
    if (timeZone && !items.some((item) => item.value === timeZone)) {
      items.unshift({ value: timeZone, label: timeZoneLabel(timeZone) });
    }
    return items;
  }, [timeZone]);

  async function save(): Promise<void> {
    if (!workspace) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Name the workspace.");
      return;
    }
    setNameError(null);
    setBusy(true);
    try {
      const response = await apiFetch("/api/workspaces", {
        method: "PATCH",
        body: JSON.stringify({ name: trimmed, timeZone }),
      });
      const data = WorkspaceResponseSchema.parse(await response.json());
      if (data.workspace) {
        setName(data.workspace.name);
        setTimeZone(data.workspace.timeZone ?? timeZone);
        setView({ kind: "ready", workspace: data.workspace });
      }
      showToast("Workspace settings saved.");
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast(failure?.message ?? "Unable to save the workspace settings. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const stateName =
    view.kind === "loading" ? "loading" : view.kind === "error" ? "error" : canWrite ? "default" : "no-permission";

  return (
    <div
      data-testid="workspace-island"
      data-state={stateName}
      data-ready={hydrated ? "true" : undefined}
      className="grid gap-6"
    >
      <SettingsHeading workspaceName={workspace?.name ?? null} hydrated={hydrated} />
      <SettingsNav current="/app/settings/workspace" />

      {view.kind === "loading" && (
        <div className="grid gap-2">
          <SettingsLoadingLabel label="Loading workspace settings…" />
          <SettingsCard aria-hidden="true" className="p-5">
            <div className="grid gap-3">
              <span className="block h-3 w-30 rounded bg-skeleton" />
              <span className="block h-24 w-full rounded-[var(--radius-md)] bg-skeleton" />
              <span className="block h-24 w-full rounded-[var(--radius-md)] bg-skeleton" />
            </div>
          </SettingsCard>
        </div>
      )}

      {view.kind === "error" && (
        <SettingsError
          title="Unable to load workspace settings."
          message="Check your connection and try again."
          requestId={view.requestId}
          onRetry={() => void load()}
        />
      )}

      {workspace && (
        <>
          {!canWrite && (
            <div
              role="alert"
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-info-soft px-4 py-4 text-sm leading-snug text-info"
            >
              <Icon shape={ICONS.lock} className="mt-0.5 size-5" />
              <p className="font-semibold">Only owners can change workspace settings.</p>
              <p className="col-start-2">
                {workspace.ownerNames.length > 0
                  ? `${workspace.ownerNames.join(" and ")} are the owners of ${workspace.name}.`
                  : `${workspace.name} has no owner controls for your role.`}
              </p>
            </div>
          )}

          <SettingsCard>
            <SettingsCardHeader title="Workspace" />
            <div className="grid gap-5 px-5 pb-5 pt-4">
              <div className="grid max-w-[var(--layout-form)] gap-5">
                <div className="grid gap-2">
                  <label htmlFor="workspace-name" className="text-sm font-medium leading-snug text-text">
                    Workspace name
                  </label>
                  <Input
                    id="workspace-name"
                    value={name}
                    disabled={!canWrite}
                    aria-invalid={nameError ? true : undefined}
                    aria-describedby={nameError ? "workspace-name-error" : undefined}
                    onChange={(event) => {
                      setName(event.target.value);
                      if (nameError) setNameError(null);
                    }}
                  />
                  {nameError && (
                    <p id="workspace-name-error" role="alert" className="flex items-start gap-2 text-sm text-danger">
                      <Icon shape={ICONS.alert} className="mt-0.5 size-4" />
                      {nameError}
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <span id="workspace-zone-label" className="text-sm font-medium leading-snug text-text">
                    Default time zone
                  </span>
                  <Select
                    id="workspace-zone"
                    labelId="workspace-zone-label"
                    items={zoneItems}
                    value={timeZone}
                    onValueChange={setTimeZone}
                    disabled={!canWrite}
                  />
                </div>
              </div>

              <dl className="grid gap-3 text-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <dt className="text-text-muted">Owners</dt>
                  <dd className="text-right font-medium break-words text-text">{workspace.ownerNames.join(", ")}</dd>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <dt className="text-text-muted">Created</dt>
                  <dd className="text-right font-medium text-text">{date(workspace.createdAt)}</dd>
                </div>
              </dl>
            </div>
            {canWrite && (
              <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
                <Button
                  className="min-h-11 rounded-full bg-action px-5 text-sm font-semibold text-action-text shadow-[var(--shadow-key)]"
                  disabled={busy}
                  aria-busy={busy ? true : undefined}
                  onClick={() => void save()}
                >
                  {busy ? (
                    <>
                      <span
                        className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                        aria-hidden="true"
                      />
                      Saving…
                    </>
                  ) : (
                    "Save changes"
                  )}
                </Button>
              </footer>
            )}
          </SettingsCard>

          {canWrite && (
            <SettingsCard className="border-danger">
              <SettingsCardHeader title="Delete the workspace" />
              <div className="px-5 pb-5 pt-4">
                <p className="text-sm leading-snug text-text">
                  Transfer or delete its {workspace.meetingCount} {workspace.meetingCount === 1 ? "meeting" : "meetings"}{" "}
                  first. Deleting the workspace removes it for all {workspace.memberCount}{" "}
                  {workspace.memberCount === 1 ? "member" : "members"}.
                </p>
              </div>
              <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
                <Button
                  variant="outline"
                  className="min-h-11 rounded-full border-danger px-4 text-sm font-semibold text-danger"
                  render={<a href="/app/settings/privacy?delete=confirm" />}
                >
                  Delete content and workspace
                </Button>
              </footer>
            </SettingsCard>
          )}
        </>
      )}

      <SettingsToast message={toast} />
    </div>
  );
}

export function WorkspaceSettings() {
  return (
    <ErrorBoundary component="WorkspaceSettings">
      <WorkspaceSettingsPage />
    </ErrorBoundary>
  );
}
