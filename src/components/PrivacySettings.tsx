"use client";

// S-23 Privacy settings: the retention periods, the approved recording disclosure, the export and the
// typed deletion with its cleanup steps. Reads GET /api/workspaces/privacy, writes PATCH
// /api/workspaces/privacy and POST /api/workspaces/delete. The deletion never reports completion
// while a step failed: the strip shows each step, a failed step offers Retry with the same typed
// name, and the settings forms only return once the workspace is live again. Export reads the
// frozen /api/meetings routes on demand and downloads one JSON file; it never writes.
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
} from "@/components/settings/SettingsChrome";
import { MeetingDetailResponseSchema } from "@/schemas/meeting-detail";
import { MeetingsResponseSchema } from "@/schemas/meetings";
import {
  AUDIO_RETENTION_DAYS,
  CONTENT_RETENTION_DAYS,
  CURRENT_DISCLOSURE_VERSION,
  DeletionResponseSchema,
  PrivacyResponseSchema,
  retentionLabel,
  type DeletionJobDto,
  type PrivacyDto,
  type WorkspaceSummary,
} from "@/schemas/workspaces";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { clockTime, date } from "@/lib/format";

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; privacy: PrivacyDto; workspace: WorkspaceSummary | null };

const AUDIO_ITEMS = AUDIO_RETENTION_DAYS.map((days) => ({ value: String(days), label: retentionLabel(days) }));
const CONTENT_ITEMS = CONTENT_RETENTION_DAYS.map((days) => ({ value: String(days), label: retentionLabel(days) }));

function StepIcon({ state }: { state: string }) {
  if (state === "running") {
    return (
      <span
        className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent"
        aria-hidden="true"
      />
    );
  }
  return <Icon shape={state === "failed" ? ICONS.alert : state === "done" ? ICONS.check : ICONS.clock} className="size-4" />;
}

function DeletionStrip({ job }: { job: DeletionJobDto }) {
  return (
    <div
      role="status"
      className="grid gap-3 rounded-[var(--radius-lg)] border border-transparent bg-info-soft px-4 py-4 text-info"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon shape={ICONS.trash} className="size-5 shrink-0" />
        <span className="font-semibold">{job.complete ? "Deletion complete" : "Deleting all meeting content"}</span>
        <span className="font-mono text-meta">
          Started {clockTime(job.startedAt)} by {job.requestedBy ?? "an owner"}
        </span>
      </div>
      <ul className="grid gap-2 text-sm">
        {job.steps.map((step) => (
          <li key={step.key} className="flex flex-wrap items-center gap-2">
            <StepIcon state={step.state} />
            <span className={cn(step.state === "pending" && "text-info")}>
              {step.message}
              {step.state === "failed" && " · failed"}
              {step.state === "pending" && " · waiting"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PrivacyPage() {
  const [hydrated, setHydrated] = React.useState(false);
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const [audioDays, setAudioDays] = React.useState("30");
  const [contentDays, setContentDays] = React.useState("90");
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [typedError, setTypedError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);
  const loadId = React.useRef(0);
  const openedFromUrl = React.useRef(false);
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

  const load = React.useCallback(async (options: { quiet?: boolean } = {}) => {
    const id = ++loadId.current;
    if (!options.quiet) setView({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/settings/privacy"));
      return;
    }
    if (session.status !== "signed-in") return;
    try {
      const response = await apiFetch("/api/workspaces/privacy");
      const data = PrivacyResponseSchema.parse(await response.json());
      if (id !== loadId.current) return;
      setAudioDays(String(data.privacy.audioDays));
      setContentDays(String(data.privacy.contentDays));
      setView({ kind: "ready", privacy: data.privacy, workspace: data.workspace });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/settings/privacy"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({
        kind: "error",
        message: failure?.message ?? "Unable to load privacy settings.",
        requestId: failure?.requestId ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load();
  }, [hydrated, load]);

  const privacy = view.kind === "ready" ? view.privacy : null;
  const workspace = view.kind === "ready" ? view.workspace : null;
  const canWrite = workspace?.canWrite ?? false;
  const workspaceName = workspace?.name ?? "this workspace";
  const deletion = privacy?.deletion ?? null;

  // The delete confirmation is addressable in the URL, the way the workspace page links to it.
  React.useEffect(() => {
    if (!hydrated || openedFromUrl.current) return;
    if (!new URLSearchParams(location.search).has("delete")) return;
    if (view.kind !== "ready") return;
    openedFromUrl.current = true;
    setDeleteOpen(true);
  }, [hydrated, view]);

  // While a step is still running, ask the server again; a failed or complete job stops the poll.
  React.useEffect(() => {
    if (view.kind !== "ready") return;
    const job = view.privacy.deletion;
    if (!job || job.state !== "running") return;
    const timer = setTimeout(() => void load({ quiet: true }), 2000);
    return () => clearTimeout(timer);
  }, [view, load]);

  async function saveRetention(): Promise<void> {
    setBusy(true);
    try {
      const response = await apiFetch("/api/workspaces/privacy", {
        method: "PATCH",
        body: JSON.stringify({ audioDays: Number(audioDays), contentDays: Number(contentDays) }),
      });
      const data = PrivacyResponseSchema.parse(await response.json());
      setView({ kind: "ready", privacy: data.privacy, workspace: data.workspace });
      showToast("Retention saved.");
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast(failure?.message ?? "Unable to save the retention periods. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function approveDisclosure(): Promise<void> {
    setBusy(true);
    try {
      const response = await apiFetch("/api/workspaces/privacy", {
        method: "PATCH",
        body: JSON.stringify({ disclosureVersion: CURRENT_DISCLOSURE_VERSION }),
      });
      const data = PrivacyResponseSchema.parse(await response.json());
      setView({ kind: "ready", privacy: data.privacy, workspace: data.workspace });
      showToast("Recording disclosure approved.");
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast(failure?.message ?? "Unable to approve the recording disclosure. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Read every page of the meeting library and every detail, then download one JSON file. */
  async function exportAll(): Promise<void> {
    setBusy(true);
    try {
      const exported: unknown[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 20; page += 1) {
        const path = cursor ? `/api/meetings?cursor=${encodeURIComponent(cursor)}` : "/api/meetings";
        const list = MeetingsResponseSchema.parse(await (await apiFetch(path)).json());
        for (const row of list.rows) {
          exported.push(
            MeetingDetailResponseSchema.parse(
              await (await apiFetch(`/api/meetings/${encodeURIComponent(row.id)}`)).json(),
            ),
          );
        }
        cursor = list.nextCursor;
        if (!cursor) break;
      }
      const body = JSON.stringify(
        { workspace: workspaceName, exportedAt: new Date().toISOString(), meetings: exported },
        null,
        2,
      );
      const url = URL.createObjectURL(new Blob([body], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `meetscript-${workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-export.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(`Exported ${exported.length} ${exported.length === 1 ? "meeting" : "meetings"}.`);
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast(failure?.message ?? "Unable to export the meetings. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteContent(name: string = typed): Promise<void> {
    if (!workspace) return;
    if (name !== workspace.name) {
      setTypedError(`Type ${workspace.name} exactly to confirm.`);
      return;
    }
    setTypedError(null);
    setBusy(true);
    try {
      const response = await apiFetch("/api/workspaces/delete", {
        method: "POST",
        body: JSON.stringify({ workspaceName: name }),
      });
      const data = DeletionResponseSchema.parse(await response.json());
      if (privacy) setView({ kind: "ready", privacy: { ...privacy, deletion: data.deletionJob }, workspace: data.workspace });
      setDeleteOpen(false);
      setTyped("");
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      setTypedError(failure?.message ?? "Unable to start the deletion. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const stateName =
    view.kind === "loading"
      ? "loading"
      : view.kind === "error"
        ? "error"
        : deleteOpen
          ? "delete-confirm"
          : deletion
            ? "deletion-pending"
            : "default";

  return (
    <div
      data-testid="privacy-island"
      data-state={stateName}
      data-ready={hydrated ? "true" : undefined}
      className="grid gap-6"
    >
      <SettingsHeading workspaceName={workspace?.name ?? null} hydrated={hydrated} />
      <SettingsNav current="/app/settings/privacy" />

      {view.kind === "loading" && (
        <div className="grid gap-2">
          <SettingsLoadingLabel label="Loading privacy settings…" />
          <div className="grid gap-4" aria-hidden="true">
            <SettingsCard className="p-5">
              <span className="block h-24 w-full rounded-[var(--radius-md)] bg-skeleton" />
            </SettingsCard>
            <SettingsCard className="p-5">
              <span className="block h-24 w-full rounded-[var(--radius-md)] bg-skeleton" />
            </SettingsCard>
          </div>
        </div>
      )}

      {view.kind === "error" && (
        <SettingsError
          title="Unable to load privacy settings."
          message="Check your connection and try again. Retention keeps running on the server."
          requestId={view.requestId}
          onRetry={() => void load()}
        />
      )}

      {privacy && deletion && (
        <div className="grid gap-4">
          <DeletionStrip job={deletion} />
          {!deletion.complete && (
            <div
              role="alert"
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-danger-soft px-4 py-4 text-sm leading-snug text-danger"
            >
              <Icon shape={ICONS.alert} className="mt-0.5 size-5" />
              <p className="font-semibold">
                Removing the{" "}
                {(deletion.steps.find((step) => step.state === "failed")?.label ?? "content").toLowerCase()} failed.
              </p>
              <p className="col-start-2">
                Nobody can open the content, and we keep trying every hour. Try again now, or wait for the next
                attempt. We never report the deletion as complete until every step finishes.
              </p>
              <div className="col-start-2 mt-2 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="min-h-11 rounded-full bg-surface-raised px-4 text-sm font-semibold text-text"
                  disabled={busy}
                  onClick={() => void deleteContent(workspaceName)}
                >
                  <Icon shape={ICONS.retry} className="size-4" />
                  Try again
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {privacy && !deletion && (
        <div className="grid gap-6">
          <SettingsCard>
            <SettingsCardHeader title="Retention" />
            <div className="grid gap-5 px-5 pb-5 pt-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid gap-2">
                  <span id="privacy-audio-label" className="text-sm font-medium leading-snug text-text">
                    Keep audio for
                  </span>
                  <Select
                    id="privacy-audio"
                    labelId="privacy-audio-label"
                    items={AUDIO_ITEMS}
                    value={audioDays}
                    onValueChange={setAudioDays}
                    disabled={!canWrite}
                  />
                </div>
                <div className="grid gap-2">
                  <span id="privacy-content-label" className="text-sm font-medium leading-snug text-text">
                    Keep transcripts and minutes for
                  </span>
                  <Select
                    id="privacy-content"
                    labelId="privacy-content-label"
                    items={CONTENT_ITEMS}
                    value={contentDays}
                    onValueChange={setContentDays}
                    disabled={!canWrite}
                  />
                </div>
              </div>
              <p className="text-sm text-text-muted">
                Shorter periods apply to existing meetings on the next daily cleanup.
              </p>
            </div>
            {canWrite && (
              <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
                <Button
                  className="min-h-11 rounded-full bg-action px-5 text-sm font-semibold text-action-text shadow-[var(--shadow-key)]"
                  disabled={busy}
                  aria-busy={busy ? true : undefined}
                  onClick={() => void saveRetention()}
                >
                  Save retention
                </Button>
              </footer>
            )}
          </SettingsCard>

          <SettingsCard>
            <SettingsCardHeader title="Recording disclosure" />
            <div className="grid gap-3 px-5 pb-5 pt-4">
              <p className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="min-h-6 rounded-full px-2 text-caption font-medium">
                  Version {privacy.disclosureVersion ?? CURRENT_DISCLOSURE_VERSION}
                </Badge>
                <span className="text-sm text-text-muted">
                  Approved by {privacy.disclosureApprovedBy ?? "an owner"}
                  {privacy.disclosureApprovedAt ? ` on ${date(privacy.disclosureApprovedAt)}` : ""}
                </span>
              </p>
              <blockquote className="rounded-[var(--radius-md)] border border-border bg-surface-sunken px-4 py-3 text-sm leading-snug text-text">
                {privacy.disclosureText}
              </blockquote>
            </div>
            {canWrite && (
              <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
                <Button
                  variant="outline"
                  className="min-h-11 rounded-full px-4 text-sm font-semibold"
                  disabled={busy}
                  onClick={() => void approveDisclosure()}
                >
                  <Icon shape={ICONS.edit} className="size-4" />
                  Edit the disclosure
                </Button>
              </footer>
            )}
          </SettingsCard>

          <SettingsCard>
            <SettingsCardHeader title="Export" />
            <div className="px-5 pb-5 pt-4">
              <p className="text-sm text-text-muted">
                Download every meeting’s transcript, minutes and actions as JSON, with audio that is still kept.
              </p>
            </div>
            <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
              <Button
                variant="outline"
                className="min-h-11 rounded-full px-4 text-sm font-semibold"
                disabled={busy}
                onClick={() => void exportAll()}
              >
                <Icon shape={ICONS.download} className="size-4" />
                Export all meetings
              </Button>
            </footer>
          </SettingsCard>

          {canWrite && (
            <SettingsCard className="border-danger">
              <SettingsCardHeader title="Delete all meeting content" />
              <div className="px-5 pb-5 pt-4">
                <p className="text-sm leading-snug text-text">
                  Removes {privacy.meetingCount} {privacy.meetingCount === 1 ? "meeting" : "meetings"}: audio,
                  transcripts, minutes, actions, search indexes and unsent recaps. Delivered recaps cannot be
                  recalled.
                </p>
              </div>
              <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
                <Button
                  variant="outline"
                  className="min-h-11 rounded-full border-danger px-4 text-sm font-semibold text-danger"
                  onClick={() => {
                    setTyped("");
                    setTypedError(null);
                    setDeleteOpen(true);
                  }}
                >
                  <Icon shape={ICONS.trash} className="size-4" />
                  Delete all meeting content
                </Button>
              </footer>
            </SettingsCard>
          )}
        </div>
      )}

      <Dialog
        open={deleteOpen}
        role="alertdialog"
        title={`Delete all meeting content in ${workspaceName}?`}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) {
            setTyped("");
            setTypedError(null);
          }
        }}
        testId="delete-dialog"
        footer={
          <>
            <Button
              variant="outline"
              className="min-h-11 flex-1 rounded-full px-5 text-sm font-semibold md:flex-none"
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              className="min-h-11 flex-1 rounded-full bg-danger-solid px-5 text-sm font-semibold text-danger-solid-text md:flex-none"
              disabled={busy}
              onClick={() => void deleteContent()}
            >
              <Icon shape={ICONS.trash} className="size-4" />
              Delete all content
            </Button>
          </>
        }
      >
        {privacy && (
          <div className="grid gap-4">
            <p className="text-base leading-relaxed text-text">
              This deletes {privacy.meetingCount} {privacy.meetingCount === 1 ? "meeting" : "meetings"} for all{" "}
              {privacy.memberCount} {privacy.memberCount === 1 ? "member" : "members"}: audio, transcripts, minutes,
              actions, search indexes and unsent recaps. Recaps already delivered cannot be recalled. You cannot undo
              this.
            </p>
            <div className="grid gap-2">
              <label htmlFor="delete-confirm-name" className="text-sm font-medium leading-snug text-text">
                Type <b className="font-semibold">{workspaceName}</b> to confirm
              </label>
              <Input
                id="delete-confirm-name"
                autoComplete="off"
                value={typed}
                aria-invalid={typedError ? true : undefined}
                aria-describedby={typedError ? "delete-confirm-error" : undefined}
                onChange={(event) => {
                  setTyped(event.target.value);
                  if (typedError) setTypedError(null);
                }}
              />
              {typedError && (
                <p id="delete-confirm-error" role="alert" className="flex items-start gap-2 text-sm text-danger">
                  <Icon shape={ICONS.alert} className="mt-0.5 size-4" />
                  {typedError}
                </p>
              )}
            </div>
          </div>
        )}
      </Dialog>

      <SettingsToast message={toast} />
    </div>
  );
}

export function PrivacySettings() {
  return (
    <ErrorBoundary component="PrivacySettings">
      <PrivacyPage />
    </ErrorBoundary>
  );
}
