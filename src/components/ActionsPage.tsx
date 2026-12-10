"use client";

import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  ActionResponseSchema,
  ActionsResponseSchema,
  actionUrl,
  actionsUrl,
  type ActionRow,
} from "@/schemas/actions";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { offset, shortDay } from "@/lib/format";

const ICONS = {
  actions: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  clear: <><path d="M4 6h16M7 12h10M10 18h4" /></>,
  retry: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  offline: <><path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" /></>,
  source: <path d="M7 17 17 7M8 7h9v9" />,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

type StatusFilter = "open" | "done" | null;
type OwnerFilter = "me" | "unassigned" | null;

interface Params {
  status: StatusFilter;
  owner: OwnerFilter;
}

interface Filters {
  status?: "open" | "done";
  owner?: "me" | "unassigned";
}

const STATUS_LABELS: Record<string, string> = { open: "Open", done: "Done" };

function readParams(): Params {
  if (typeof window === "undefined") return { status: "open", owner: null };
  const search = new URLSearchParams(window.location.search);
  const status = search.get("status");
  const owner = search.get("owner");
  return {
    status: status === "open" || status === "done" ? status : "open",
    owner: owner === "me" || owner === "unassigned" ? owner : null,
  };
}

function writeParams(params: Params): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (params.status) url.searchParams.set("status", params.status);
  else url.searchParams.delete("status");
  if (params.owner) url.searchParams.set("owner", params.owner);
  else url.searchParams.delete("owner");
  window.history.replaceState(null, "", url);
}

function filterLabels(params: Params): string {
  const labels: string[] = [];
  if (params.owner === "me") labels.push("Mine");
  if (params.owner === "unassigned") labels.push("Unassigned");
  if (params.status) labels.push(STATUS_LABELS[params.status]!);
  return labels.join(" and ");
}

function dueInput(value: number | null): string {
  if (value === null) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function dueValue(value: string): number | null {
  if (!value) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

function personName(email: string): string {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._+-]/).filter(Boolean);
  return parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(" ") || email;
}

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; rows: ActionRow[]; nextCursor: string | null };

interface ConflictState {
  current: ActionRow;
  yours: ActionRow;
}

interface EditorState {
  action: ActionRow;
  title: string;
  ownerId: string;
  due: string;
  revision: number;
  conflict: ConflictState | null;
  error: string | null;
  saving: boolean;
}

interface ToastState {
  message: string;
  undo?: () => void;
  retry?: () => void;
}

function ActionsPage() {
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const [params, setParams] = React.useState<Params>(readParams);
  const [hydrated, setHydrated] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [rows, setRows] = React.useState<ActionRow[]>([]);
  const [self, setSelf] = React.useState<{ id: string; name: string } | null>(null);
  const [editor, setEditor] = React.useState<EditorState | null>(null);
  const [toast, setToast] = React.useState<ToastState | null>(null);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadId = React.useRef(0);

  React.useEffect(() => {
    setParams(readParams());
    setHydrated(true);
    setReady(true);
  }, []);

  React.useEffect(() => {
    let alive = true;
    void (async () => {
      const session = await loadSession();
      if (!alive || session.status !== "signed-in") return;
      setSelf({ id: session.user.id, name: personName(session.user.email) });
    })();
    return () => {
      alive = false;
    };
  }, []);

  const showToast = React.useCallback((next: ToastState) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(next);
    if (!next.undo && !next.retry) {
      toastTimer.current = setTimeout(() => setToast(null), 6000);
    }
  }, []);

  const load = React.useCallback(async (next: Params, options: { quiet?: boolean } = {}) => {
    const id = ++loadId.current;
    if (!options.quiet) setView({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/actions"));
      return;
    }
    if (session.status !== "signed-in") return;
    setSelf((current) => current ?? { id: session.user.id, name: personName(session.user.email) });
    try {
      const query: Filters = {};
      if (next.status) query.status = next.status;
      if (next.owner) query.owner = next.owner;
      const response = await apiFetch(actionsUrl(query));
      const parsed = ActionsResponseSchema.parse(await response.json());
      if (id !== loadId.current) return;
      setRows(parsed.rows);
      setView({ kind: "ready", rows: parsed.rows, nextCursor: parsed.nextCursor });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/actions"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({
        kind: "error",
        message: failure?.message ?? "Unable to load actions.",
        requestId: failure?.requestId ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load(params);
    writeParams(params);
  }, [hydrated, params, load]);

  function updateParams(patch: Partial<Params>): void {
    setParams((current) => ({ ...current, ...patch }));
  }

  function toggleStatus(status: "open" | "done"): void {
    updateParams({ status: params.status === status ? null : status });
  }

  function toggleOwner(owner: "me" | "unassigned"): void {
    updateParams({ owner: params.owner === owner ? null : owner });
  }

  function clearFilters(): void {
    updateParams({ status: "open", owner: null });
  }

  function replaceRow(next: ActionRow): void {
    setRows((current) => current.map((row) => (row.id === next.id ? next : row)));
    setView((current) =>
      current.kind === "ready"
        ? { ...current, rows: current.rows.map((row) => (row.id === next.id ? next : row)) }
        : current,
    );
  }

  async function send(id: string, body: Record<string, unknown>): Promise<ActionRow | null> {
    try {
      const response = await apiFetch(actionUrl(id), {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return ActionResponseSchema.parse(await response.json()).action;
    } catch (error) {
      throw error;
    }
  }

  function openEditor(row: ActionRow, conflict: ConflictState | null = null): void {
    setEditor({
      action: row,
      title: row.title,
      ownerId: row.ownerId ?? "",
      due: dueInput(row.dueDate),
      revision: row.revision,
      conflict,
      error: null,
      saving: false,
    });
  }

  function closeEditor(): void {
    setEditor(null);
  }

  function conflictFrom(error: ApiClientError): ConflictState | null {
    const current = error.fields.current;
    const yours = error.fields.yours;
    if (!current || !yours) return null;
    return { current: current as ActionRow, yours: yours as ActionRow };
  }

  async function complete(row: ActionRow, checked: boolean): Promise<void> {
    const previous = row;
    const nextStatus = checked ? "done" : "open";
    replaceRow({ ...row, status: nextStatus });
    try {
      const saved = await send(row.id, { status: nextStatus, revision: row.revision });
      if (!saved) return;
      replaceRow(saved);
      if (nextStatus === "done") {
        showToast({
          message: `"${row.title}" marked done.`,
          undo: () => void completeFrom(saved, "open"),
        });
      } else {
        showToast({ message: `"${row.title}" marked open.` });
      }
    } catch (error) {
      replaceRow(previous);
      if (error instanceof ApiClientError && error.status === 409) {
        const conflict = conflictFrom(error);
        if (conflict) openEditor(conflict.current, conflict);
        else showToast({ message: "This action changed. Open it to choose a version.", retry: () => void complete(previous, checked) });
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      showToast({
        message: failure?.message ?? "Unable to save the action.",
        retry: () => void complete(previous, checked),
      });
    }
  }

  async function completeFrom(row: ActionRow, status: "open" | "done"): Promise<void> {
    const previous = row;
    replaceRow({ ...row, status });
    try {
      const saved = await send(row.id, { status, revision: row.revision });
      if (!saved) return;
      replaceRow(saved);
      showToast({ message: status === "done" ? `"${row.title}" marked done.` : `"${row.title}" marked open.` });
    } catch (error) {
      replaceRow(previous);
      const failure = error instanceof ApiClientError ? error : null;
      showToast({
        message: failure?.message ?? "Unable to save the action.",
        retry: () => void completeFrom(previous, status),
      });
    }
  }

  async function saveEditor(next: EditorState): Promise<ActionRow | null> {
    const title = next.title.trim();
    if (!title) {
      setEditor({ ...next, error: "Give the action a title." });
      return null;
    }
    const patch = {
      title,
      ownerId: next.ownerId ? next.ownerId : null,
      dueDate: dueValue(next.due),
      status: next.action.status,
      revision: next.revision,
    };
    setEditor({ ...next, saving: true, error: null });
    const optimistic: ActionRow = {
      ...next.action,
      title,
      ownerId: patch.ownerId,
      ownerName: patch.ownerId === null ? null : (ownerNameFor(patch.ownerId) ?? next.action.ownerName),
      dueDate: patch.dueDate,
    };
    replaceRow(optimistic);
    try {
      const saved = await send(next.action.id, patch);
      if (!saved) return null;
      replaceRow(saved);
      setEditor(null);
      showToast({
        message: "Action updated.",
        undo: () => void undoEdit(saved, next.action),
      });
      return saved;
    } catch (error) {
      replaceRow(next.action);
      if (error instanceof ApiClientError && error.status === 409) {
        const conflict = conflictFrom(error);
        if (conflict) {
          setEditor({ ...next, saving: false, conflict });
          return null;
        }
      }
      const failure = error instanceof ApiClientError ? error : null;
      setEditor({ ...next, saving: false, error: failure?.message ?? "Unable to save the action." });
      return null;
    }
  }

  async function undoEdit(current: ActionRow, previous: ActionRow): Promise<void> {
    const optimistic: ActionRow = {
      ...current,
      title: previous.title,
      ownerId: previous.ownerId,
      ownerName: previous.ownerName,
      dueDate: previous.dueDate,
      status: previous.status,
    };
    replaceRow(optimistic);
    try {
      const saved = await send(current.id, {
        title: previous.title,
        ownerId: previous.ownerId,
        dueDate: previous.dueDate,
        status: previous.status,
        revision: current.revision,
      });
      if (saved) {
        replaceRow(saved);
        showToast({ message: "Action restored." });
      }
    } catch {
      replaceRow(current);
      showToast({
        message: "Unable to restore the action.",
        retry: () => void undoEdit(current, previous),
      });
    }
  }

  async function keepMyVersion(conflict: ConflictState, action: ActionRow): Promise<void> {
    const yours = conflict.yours;
    const optimistic: ActionRow = { ...action, ...pickVersion(yours) };
    replaceRow(optimistic);
    try {
      const saved = await send(action.id, {
        title: yours.title,
        ownerId: yours.ownerId,
        dueDate: yours.dueDate,
        status: yours.status,
        revision: conflict.current.revision,
      });
      if (!saved) return;
      replaceRow(saved);
      setEditor(null);
      showToast({ message: "Action updated.", undo: () => void undoEdit(saved, action) });
    } catch (error) {
      replaceRow(action);
      const failure = error instanceof ApiClientError ? error : null;
      setEditor((current) => (current ? { ...current, saving: false, error: failure?.message ?? "Unable to save the action." } : current));
    }
  }

  function takeNewerVersion(conflict: ConflictState): void {
    replaceRow(conflict.current);
    setEditor(null);
    showToast({ message: "Loaded the newer version." });
  }

  function ownerOptions(): Array<{ value: string; label: string }> {
    const options = new Map<string, string>();
    options.set("", "Unassigned");
    if (self) options.set(self.id, self.name);
    for (const row of rows) {
      if (row.ownerId && row.ownerName) options.set(row.ownerId, row.ownerName);
    }
    if (editor?.action.ownerId && editor.action.ownerName) options.set(editor.action.ownerId, editor.action.ownerName);
    return [...options].map(([value, label]) => ({ value, label }));
  }

  function ownerNameFor(id: string): string | null {
    for (const row of rows) {
      if (row.ownerId === id) return row.ownerName;
    }
    if (self?.id === id) return self.name;
    return null;
  }

  const stateName = view.kind === "ready" ? readyState(params, view.rows) : view.kind;
  const listRows = view.kind === "ready" ? view.rows : rows;

  return (
    <div data-testid="actions-island" data-state={stateName} data-ready={ready ? "true" : undefined} className="grid gap-6">
      <header className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-2">
            <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Actions</h1>
            <p className="max-w-[62ch] text-base leading-relaxed text-text-muted">
              Everything the minutes found that someone has to do, with its source.
            </p>
          </div>
        </div>
      </header>

      <div role="group" aria-label="Filter actions" className="flex flex-wrap items-center gap-2">
        <FilterChip label="Open" pressed={params.status === "open"} onClick={() => toggleStatus("open")} />
        <FilterChip label="Mine" pressed={params.owner === "me"} onClick={() => toggleOwner("me")} />
        <FilterChip label="Unassigned" pressed={params.owner === "unassigned"} onClick={() => toggleOwner("unassigned")} />
        <FilterChip label="Done" pressed={params.status === "done"} onClick={() => toggleStatus("done")} />
      </div>

      {view.kind === "loading" && <LoadingState />}

      {view.kind === "error" && (
        <ErrorState message={view.message} requestId={view.requestId} onRetry={() => void load(params)} />
      )}

      {view.kind === "ready" && stateName === "empty" && <EmptyState status={params.status} />}

      {view.kind === "ready" && stateName === "no-results" && (
        <NoResultsState labels={filterLabels(params)} onClear={clearFilters} />
      )}

      {view.kind === "ready" && stateName === "default" && (
        <section aria-label="Actions" className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
          <ul className="grid">
            {listRows.map((row) => (
              <ActionRowItem
                key={row.id}
                row={row}
                checked={row.status === "done"}
                onCheckedChange={(checked) => void complete(row, checked)}
                onOpen={() => openEditor(row)}
              />
            ))}
          </ul>
        </section>
      )}

      {editor && (
        <Sheet
          open
          title="Edit action"
          onOpenChange={(open) => {
            if (!open) closeEditor();
          }}
          footer={
            editor.conflict ? (
              <>
                <Button type="button" variant="outline" className="w-full rounded-full px-5 md:w-auto" onClick={() => takeNewerVersion(editor.conflict!)}>
                  Use the newer version
                </Button>
                <Button type="button" className="w-full rounded-full px-5 md:w-auto" onClick={() => void keepMyVersion(editor.conflict!, editor.action)}>
                  Keep my version
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" className="max-md:basis-0 max-md:grow rounded-full px-5" onClick={closeEditor}>
                  Cancel
                </Button>
                <Button type="button" className="max-md:basis-0 max-md:grow rounded-full px-5" onClick={() => void saveEditor(editor)} aria-busy={editor.saving || undefined}>
                  Save action
                </Button>
              </>
            )
          }
        >
          {editor.conflict ? (
            <ConflictBody conflict={editor.conflict} error={editor.error} />
          ) : (
            <EditorBody editor={editor} setEditor={setEditor} options={ownerOptions()} />
          )}
        </Sheet>
      )}

      <div className="pointer-events-none fixed inset-x-4 bottom-[calc(var(--size-dock)+var(--space-6))] z-[60] grid justify-items-center md:inset-x-auto md:bottom-8 md:right-8 md:justify-items-end">
        {toast && (
          <div data-testid="actions-toast" role="status" className="pointer-events-auto flex w-[min(100%,420px)] flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-action px-4 py-3 text-sm text-action-text shadow-[var(--shadow-lg)]">
            <span className="min-w-0 flex-1">{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={() => toast.undo?.()}
                className="inline-flex min-h-9 items-center justify-center rounded-full border border-border-control px-4 text-sm font-semibold text-action-text hover:bg-action-hover"
              >
                Undo
              </button>
            )}
            {toast.retry && (
              <button
                type="button"
                onClick={() => toast.retry?.()}
                className="inline-flex min-h-9 items-center justify-center rounded-full border border-border-control px-4 text-sm font-semibold text-action-text hover:bg-action-hover"
              >
                Retry
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function readyState(params: Params, rows: ActionRow[]): "default" | "empty" | "no-results" {
  if (rows.length > 0) return "default";
  if (!params.owner && params.status === "open") return "empty";
  return "no-results";
}

function pickVersion(row: ActionRow): Partial<ActionRow> {
  return {
    title: row.title,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    dueDate: row.dueDate,
    status: row.status,
  };
}

function FilterChip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center rounded-full border px-3 text-sm transition-colors md:min-h-9",
        pressed
          ? "border-transparent bg-action text-action-text"
          : "border-border-control bg-transparent text-text hover:bg-surface-subtle",
      )}
    >
      {label}
    </button>
  );
}

function ActionRowItem({
  row,
  checked,
  onCheckedChange,
  onOpen,
}: {
  row: ActionRow;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  onOpen: () => void;
}) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-border px-4 py-4 first:border-t-0 md:grid-cols-[auto_minmax(0,1fr)_auto] md:px-6">
      <label className="grid size-10 place-items-center">
        <Checkbox className="size-10 [&>input]:size-6" checked={checked} onCheckedChange={onCheckedChange} aria-label={`Mark "${row.title}" as ${checked ? "open" : "done"}`} />
      </label>
      <div className="grid min-w-0 gap-1">
        <button type="button" onClick={onOpen} className="w-fit min-h-6 text-left text-base font-medium leading-snug text-text [overflow-wrap:anywhere] hover:underline">
          {row.title}
        </button>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted">
          <span>{row.ownerName ?? "Unassigned"}</span>
          <span className="before:mr-3 before:text-border-control before:content-['·']">
            {row.dueDate === null ? "No due date" : shortDay(row.dueDate)}
          </span>
          <span className="before:mr-3 before:text-border-control before:content-['·']">{row.meetingTitle}</span>
          <span className="sr-only">Status: {row.status}.</span>
          {checked && (
            <span className="inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full bg-success-soft px-2 text-caption font-medium text-success">
              <Icon shape={ICONS.check} className="size-3.5" />
              {statusLabel(row.status)}
            </span>
          )}
        </p>
      </div>
      <div className="col-span-2 md:col-span-1">
        {row.seconds !== null && (
          <a
            href={`/app/meetings/${encodeURIComponent(row.meetingId)}?tab=transcript&segment=${row.seconds}`}
            aria-label={`Source: ${offset(row.seconds)} in the transcript of ${row.meetingTitle}`}
            className="relative inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-[var(--radius-xs)] border border-dashed border-border-control bg-surface px-2 font-mono text-meta tabular-nums text-text no-underline after:absolute after:-inset-2 hover:border-solid hover:border-text"
          >
            {offset(row.seconds)}
            <Icon shape={ICONS.source} className="size-4" />
          </a>
        )}
      </div>
    </li>
  );
}

function EditorBody({
  editor,
  setEditor,
  options,
}: {
  editor: EditorState;
  setEditor: React.Dispatch<React.SetStateAction<EditorState | null>>;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <div className={cn("grid gap-2", editor.error && "has-error")}>
        <label htmlFor="action-title" className="text-sm font-medium leading-snug text-text">
          Action
        </label>
        <Textarea
          id="action-title"
          value={editor.title}
          aria-invalid={editor.error ? true : undefined}
          aria-describedby={editor.error ? "action-title-error" : undefined}
          onChange={(event) => setEditor((current) => (current ? { ...current, title: event.target.value, error: null } : current))}
        />
        {editor.error && (
          <p id="action-title-error" role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
            <Icon shape={ICONS.alert} className="mt-0.5 size-4" />
            {editor.error}
          </p>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="grid min-w-0 gap-2">
          <span id="action-owner-label" className="text-sm font-medium leading-snug text-text">
            Owner
          </span>
          <Select
            inline
            value={editor.ownerId}
            items={options}
            labelId="action-owner-label"
            onValueChange={(value) => setEditor((current) => (current ? { ...current, ownerId: value } : current))}
          />
        </div>
        <div className="grid min-w-0 gap-2">
          <label htmlFor="action-due" className="text-sm font-medium leading-snug text-text">
            Due date
          </label>
          <Input
            id="action-due"
            type="date"
            value={editor.due}
            onChange={(event) => setEditor((current) => (current ? { ...current, due: event.target.value } : current))}
          />
        </div>
      </div>
      <div className="grid gap-2">
        <span className="text-sm font-medium leading-snug text-text">Source</span>
        <p className="flex flex-wrap items-center gap-3">
          {editor.action.seconds !== null ? (
            <a
              href={`/app/meetings/${encodeURIComponent(editor.action.meetingId)}?tab=transcript&segment=${editor.action.seconds}`}
              aria-label={`Source: ${offset(editor.action.seconds)} in the transcript of ${editor.action.meetingTitle}`}
              className="relative inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-[var(--radius-xs)] border border-dashed border-border-control bg-surface px-2 font-mono text-meta tabular-nums text-text no-underline after:absolute after:-inset-2 hover:border-solid hover:border-text"
            >
              {offset(editor.action.seconds)}
              <Icon shape={ICONS.source} className="size-4" />
            </a>
          ) : (
            <span className="text-sm text-text-muted">No source found</span>
          )}
          <span className="text-sm text-text-muted">{editor.action.meetingTitle}</span>
        </p>
      </div>
    </form>
  );
}

function ConflictBody({ conflict, error }: { conflict: ConflictState; error: string | null }) {
  const changed = new Date(conflict.current.updatedAt);
  const at = Number.isNaN(changed.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(changed);
  return (
    <div className="grid gap-4">
      <div role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-warning-soft p-4 text-sm leading-snug text-warning">
        <Icon shape={ICONS.alert} className="mt-0.5" />
        <p className="font-semibold">{at ? `This action changed at ${at} while you were editing.` : "This action changed while you were editing."}</p>
        <p className="col-start-2">Choose which version to keep. Nothing was overwritten.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="grid content-start gap-2 rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-xs">
          <span className="text-sm font-medium text-text">Your version</span>
          <p className="text-sm">Owner: {conflict.yours.ownerName ?? "Unassigned"}</p>
          <p className="text-sm">Due: {conflict.yours.dueDate === null ? "No due date" : shortDay(conflict.yours.dueDate)}</p>
        </div>
        <div className="grid content-start gap-2 rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-xs">
          <span className="text-sm font-medium text-text">Newer version</span>
          <p className="text-sm">Owner: {conflict.current.ownerName ?? "Unassigned"}</p>
          <p className="text-sm">Due: {conflict.current.dueDate === null ? "No due date" : shortDay(conflict.current.dueDate)}</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
          <Icon shape={ICONS.alert} className="mt-0.5 size-4" />
          {error}
        </p>
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="grid gap-4">
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span aria-hidden="true" className="size-4 animate-none rounded-full border-2 border-current border-e-transparent" />
        Loading actions…
      </p>
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs" aria-hidden="true">
        <ul className="grid">
          {[70, 64, 58, 52].map((width, index) => (
            <li key={index} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 border-t border-border px-4 py-4 first:border-t-0 md:px-6">
              <Skeleton className="size-10 rounded-[var(--radius-sm)]" />
              <div className="grid gap-2">
                <Skeleton className={cn("h-3 rounded-[var(--radius-xs)]", width === 70 ? "w-[70%]" : width === 64 ? "w-[64%]" : width === 58 ? "w-[58%]" : "w-[52%]")} />
                <Skeleton className="h-3 w-[40%] rounded-[var(--radius-xs)]" />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ErrorState({ message, requestId, onRetry }: { message: string; requestId: string | null; onRetry: () => void }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
        <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle">
          <Icon shape={ICONS.offline} className="size-7" />
        </div>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load actions.</h2>
        <p className="max-w-[48ch] text-text-muted">
          Check your connection and try again. Changes you made are kept and sent when you are back online.
        </p>
        <Button type="button" variant="outline" className="rounded-full px-5" onClick={onRetry}>
          <Icon shape={ICONS.retry} className="size-5" />
          Try again
        </Button>
        {requestId && <p className="font-mono text-meta text-text-muted">Request ID <span className="font-mono">{requestId}</span></p>}
        <span className="sr-only">{message}</span>
      </div>
    </div>
  );
}

function EmptyState({ status }: { status: StatusFilter }) {
  const open = status === "open" || status === null;
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
        <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle">
          <Icon shape={ICONS.actions} className="size-7" />
        </div>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">{open ? "No open actions" : "No done actions"}</h2>
        <p className="max-w-[48ch] text-text-muted">
          {open
            ? "When minutes find something to do, it appears here with the moment it was said."
            : "Actions you complete stay here so you can check what was finished."}
        </p>
        <a href="/app/meetings" className="inline-flex min-h-11 items-center gap-2 font-medium text-text no-underline">
          Go to meetings
          <Icon shape={ICONS.arrow} />
        </a>
      </div>
    </div>
  );
}

function NoResultsState({ labels, onClear }: { labels: string; onClear: () => void }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
        <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle">
          <Icon shape={ICONS.clear} className="size-7" />
        </div>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">No actions match {labels}</h2>
        <p className="max-w-[48ch] text-text-muted">You have not finished an action yet. Clear the filters to see every action.</p>
        <Button type="button" variant="outline" className="rounded-full px-5" onClick={onClear}>
          <Icon shape={ICONS.clear} className="size-5" />
          Clear filters
        </Button>
      </div>
    </div>
  );
}

export { ActionsPage };
