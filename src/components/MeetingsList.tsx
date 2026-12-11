"use client";

import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import {
  MEETINGS_PAGE_SIZE,
  MeetingsResponseSchema,
  decodeMeetingsCursor,
  encodeMeetingsCursor,
  type MeetingRow,
} from "@/schemas/meetings";
import { AgentResponseSchema } from "@/schemas/agent";
import { apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { count, duration, shortDay } from "@/lib/format";

const PAGE_SIZE = MEETINGS_PAGE_SIZE;

const ICONS = {
  meetings: <><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 8.5h8M8 12h8M8 15.5h5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  clear: <><path d="m6 6 12 12M18 6 6 18" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  offline: <><path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" /></>,
  chevron: <path d="m9 6 6 6-6 6" />,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  processing: <><path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 8 5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 5-8 8.5s8 4.5 8 8.5" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

const STATUS: Record<string, { label: string; tone: string; shape: React.ReactNode }> = {
  ready: { label: "Minutes ready", tone: "bg-success-soft text-success", shape: ICONS.check },
  processing: { label: "Processing", tone: "bg-info-soft text-info", shape: ICONS.processing },
  partial: { label: "Partial", tone: "bg-warning-soft text-warning", shape: ICONS.alert },
  failed: { label: "Failed", tone: "bg-danger-soft text-danger", shape: ICONS.alert },
  auth_required: { label: "Authentication required", tone: "bg-danger-soft text-danger", shape: ICONS.lock },
  scheduled: { label: "Scheduled", tone: "bg-info-soft text-info", shape: ICONS.calendar },
};

function StatusBadge({ status }: { status: string }) {
  const badge = STATUS[status] ?? { label: "Scheduled", tone: "bg-surface-subtle text-text", shape: ICONS.calendar };
  return (
    <span className={cn("inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-caption font-medium", badge.tone)}>
      <Icon shape={badge.shape} className="size-3.5" />
      {badge.label}
    </span>
  );
}

const STATUS_CHIPS = [
  { value: "", label: "All" },
  { value: "ready", label: "Ready" },
  { value: "processing", label: "Processing" },
  { value: "partial", label: "Partial" },
  { value: "failed", label: "Failed" },
] as const;

const ACCESS_CHIPS = [
  { value: "", label: "All" },
  { value: "private", label: "Private" },
  { value: "workspace", label: "Workspace" },
] as const;

const STATUS_FILTER_LABELS: Record<string, string> = { ready: "Ready", processing: "Processing", partial: "Partial", failed: "Failed" };
const ACCESS_FILTER_LABELS: Record<string, string> = { private: "Private", workspace: "Workspace" };

interface Params {
  q: string;
  status: string;
  access: string;
  cursor: string;
}

function readParams(): Params {
  if (typeof window === "undefined") return { q: "", status: "", access: "", cursor: "" };
  const search = new URLSearchParams(window.location.search);
  return {
    q: search.get("q") ?? "",
    status: search.get("status") ?? "",
    access: search.get("access") ?? "",
    cursor: search.get("cursor") ?? "",
  };
}

function queryString(params: Params): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.status) search.set("status", params.status);
  if (params.access) search.set("access", params.access);
  if (params.cursor) search.set("cursor", params.cursor);
  const value = search.toString();
  return value ? `?${value}` : "";
}

function pageHref(params: Params, offset: number): string {
  return `/app/meetings${queryString({ ...params, cursor: offset > 0 ? encodeMeetingsCursor(offset) : "" })}`;
}

function pageNumbers(total: number, current: number): (number | "gap")[] {
  if (total <= 5) return Array.from({ length: total }, (_, index) => index + 1);
  if (current <= 3) return [1, 2, 3, "gap", total];
  if (current >= total - 2) return [1, "gap", total - 2, total - 1, total];
  return [1, "gap", current - 1, current, current + 1, "gap", total];
}

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; rows: MeetingRow[]; count: number; nextCursor: string | null }
  | { kind: "offline"; rows: MeetingRow[] | null; lastLoadedAt: number | null };

function viewState(view: View, params: Params): string {
  if (view.kind === "loading") return "loading";
  if (view.kind === "error") return "error";
  if (view.kind === "offline") return "offline";
  if (view.rows.length > 0) return "ready";
  return params.q || params.status || params.access ? "no-results" : "empty";
}

function OfflineBar({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-md)] bg-action px-4 py-3 text-sm text-action-text">
      <Icon shape={ICONS.offline} />
      <span>{children}</span>
    </div>
  );
}

function Chip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center rounded-full border px-3 text-sm transition-colors md:min-h-9",
        pressed ? "border-action bg-action text-action-text" : "border-border-control text-text hover:bg-surface-subtle",
      )}
    >
      {label}
    </button>
  );
}

function SkeletonRows() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <ul className="grid">
        {[70, 64, 58, 52, 46, 40].map((width) => (
          <li key={width} className="flex items-center gap-4 border-t border-border px-5 py-4 first:border-t-0 md:px-6">
            <Skeleton className="size-10 rounded-[var(--radius-sm)]" />
            <div className="grid flex-1 gap-2">
              <Skeleton className="h-3 w-3/5" />
              <Skeleton className={cn("h-3", width >= 70 ? "w-3/4" : width >= 58 ? "w-3/5" : "w-2/5")} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmptyState({ offline, onJoin }: { offline: boolean; onJoin: string }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
          <Icon shape={offline ? ICONS.offline : ICONS.meetings} className="size-7" />
        </span>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">No meetings yet</h2>
        <p className="max-w-[48ch] text-text-muted">When your agent attends a meeting, it appears here with its minutes and transcript.</p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button render={<a href={onJoin} />} className="gap-2 rounded-full px-5">
            <Icon shape={ICONS.plus} />
            Join meeting
          </Button>
        </div>
      </div>
    </div>
  );
}

function NoResults({
  title,
  total,
  onClear,
}: {
  title: string;
  total: number;
  onClear: () => void;
}) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
          <Icon shape={ICONS.search} className="size-7" />
        </span>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">{title}</h2>
        <p className="max-w-[48ch] text-text-muted">
          {total > 0 ? `Try another word, or clear the filters to see all ${count(total)} meetings.` : "Try another word, or clear the filters to see every meeting."}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onClear} className="gap-2 rounded-full px-5">
            <Icon shape={ICONS.clear} />
            Clear filters
          </Button>
        </div>
      </div>
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
          <Icon shape={ICONS.offline} className="size-7" />
        </span>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load meetings.</h2>
        <p role="alert" className="max-w-[52ch] text-text-muted">
          {message || "Check your connection and try again. Your filters stay as they are."}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onRetry} className="gap-2 rounded-full px-5">
            <Icon shape={ICONS.refresh} />
            Try again
          </Button>
        </div>
      </div>
    </div>
  );
}

function MeetingsScreen() {
  const [params, setParams] = React.useState<Params>({ q: "", status: "", access: "", cursor: "" });
  const [draft, setDraft] = React.useState("");
  const [hydrated, setHydrated] = React.useState(false);
  const [workspaceName, setWorkspaceName] = React.useState<string | null>(null);
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const cache = React.useRef<{ rows: MeetingRow[]; lastLoadedAt: number } | null>(null);

  const load = React.useCallback(async (next: Params) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setView({ kind: "offline", rows: cache.current?.rows ?? null, lastLoadedAt: cache.current?.lastLoadedAt ?? null });
      return;
    }
    setView({ kind: "loading" });
    try {
      // Inside the try: a connection lost while the session loads must reach the offline or
      // error state, not leave the list on loading.
      const session = await loadSession();
      if (session.status === "signed-out") {
        location.replace(signInUrl("/app/meetings"));
        return;
      }
      if (session.status !== "signed-in") return;
      const [response, agentResponse] = await Promise.all([
        apiFetch(`/api/meetings${queryString(next)}`),
        apiFetch("/api/agent").catch(() => null),
      ]);
      if (agentResponse) {
        try {
          const agent = AgentResponseSchema.parse(await agentResponse.json());
          setWorkspaceName(agent.agent.defaultWorkspaceName ?? null);
        } catch {
          setWorkspaceName(null);
        }
      }
      const data = MeetingsResponseSchema.parse(await response.json());
      const lastLoadedAt = Date.now();
      cache.current = { rows: data.rows, lastLoadedAt };
      setView({ kind: "ready", rows: data.rows, count: data.count, nextCursor: data.nextCursor });
    } catch (error) {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      if (offline || cache.current) {
        setView({ kind: "offline", rows: cache.current?.rows ?? null, lastLoadedAt: cache.current?.lastLoadedAt ?? null });
      } else {
        setView({ kind: "error", message: error instanceof Error ? error.message : "" });
      }
    }
  }, []);

  // The server renders the toolbar with no filter, so the first client render matches it; the URL
  // is read once after hydration and then drives every filter and page.
  React.useEffect(() => {
    const initial = readParams();
    setParams(initial);
    setDraft(initial.q);
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load(params);
  }, [hydrated, params, load]);

  React.useEffect(() => {
    setDraft(params.q);
  }, [params.q]);

  React.useEffect(() => {
    const onOffline = () => {
      setView((current) =>
        current.kind === "offline"
          ? current
          : { kind: "offline", rows: cache.current?.rows ?? null, lastLoadedAt: cache.current?.lastLoadedAt ?? null },
      );
    };
    if (typeof navigator !== "undefined" && navigator.onLine === false) onOffline();
    window.addEventListener("offline", onOffline);
    return () => window.removeEventListener("offline", onOffline);
  }, []);

  React.useEffect(() => {
    const onPop = () => setParams(readParams());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function update(patch: Partial<Omit<Params, "cursor">>): void {
    const next: Params = { q: params.q, status: params.status, access: params.access, cursor: "", ...patch };
    window.history.replaceState(null, "", `/app/meetings${queryString(next)}`);
    setParams(next);
  }

  function clearFilters(): void {
    window.history.replaceState(null, "", "/app/meetings");
    setDraft("");
    setParams({ q: "", status: "", access: "", cursor: "" });
  }

  const state = viewState(view, params);
  const offset = params.cursor ? (decodeMeetingsCursor(params.cursor) ?? 0) : 0;
  const total = view.kind === "ready" ? view.count : 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const start = view.kind === "ready" && view.rows.length > 0 ? offset + 1 : 0;
  const end = view.kind === "ready" ? offset + view.rows.length : 0;

  const activeFilters: string[] = [];
  if (params.q) activeFilters.push(`"${params.q}"`);
  if (params.status) activeFilters.push(STATUS_FILTER_LABELS[params.status] ?? params.status);
  if (params.access) activeFilters.push(ACCESS_FILTER_LABELS[params.access] ?? params.access);
  const noResultsTitle = activeFilters.length > 0 ? `No meetings match ${activeFilters.join(" with ")}` : "No meetings match";

  const showToolbar = view.kind !== "error";
  const rows = view.kind === "ready" ? view.rows : view.kind === "offline" ? view.rows : null;
  const offlineBar =
    view.kind === "offline" ? (
      <OfflineBar>
        {view.lastLoadedAt
          ? `You are offline. These meetings were loaded at ${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(view.lastLoadedAt))}. Join meeting and Stop recording need a connection.`
          : "You are offline. Meetings will load when you reconnect."}
      </OfflineBar>
    ) : null;

  return (
    <div data-testid="meetings-island" data-state={state} data-ready="true" className="grid gap-6">
      {offlineBar}

      <header className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-2">
            <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Meetings</h1>
            <p className="max-w-[62ch] text-text-muted">
              {workspaceName ? `Every meeting your agent attended in ${workspaceName}.` : "Every meeting your agent attended, newest first."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button render={<a href="/app?join=1" />} className="gap-2 rounded-full px-5">
              <Icon shape={ICONS.plus} />
              Join meeting
            </Button>
          </div>
        </div>
      </header>

      {showToolbar && (
        <div className="grid gap-3 min-[768px]:grid-cols-[minmax(0,1fr)_auto] min-[768px]:items-center">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              update({ q: draft.trim() });
            }}
            className="min-w-0"
          >
            <label htmlFor="meetings-search" className="sr-only">
              Search meetings
            </label>
            <div className="relative flex items-center">
              <Icon shape={ICONS.search} className="pointer-events-none absolute left-4 text-text-muted" />
              <input
                id="meetings-search"
                type="search"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Search titles and transcripts"
                className="h-11 w-full rounded-[var(--radius-md)] border border-border-control bg-surface-raised pl-11 pr-4 text-base text-text placeholder:text-text-muted"
              />
            </div>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
              {STATUS_CHIPS.map((chip) => (
                <Chip key={`status-${chip.value || "all"}`} label={chip.label} pressed={params.status === chip.value} onClick={() => update({ status: chip.value })} />
              ))}
            </div>
            <div role="group" aria-label="Filter by access" className="flex flex-wrap gap-1">
              {ACCESS_CHIPS.map((chip) => (
                <Chip key={`access-${chip.value || "all"}`} label={chip.label} pressed={params.access === chip.value} onClick={() => update({ access: chip.value })} />
              ))}
            </div>
          </div>
        </div>
      )}

      {state === "loading" && (
        <div className="grid gap-5">
          <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
            <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
            Loading meetings...
          </p>
          <SkeletonRows />
        </div>
      )}

      {state === "error" && <ErrorState message={view.kind === "error" ? view.message : ""} onRetry={() => void load(params)} />}

      {state === "offline" && (rows === null || rows.length === 0) && <EmptyState offline onJoin="/app?join=1" />}

      {rows && rows.length > 0 && (
        <section aria-label={state === "offline" ? "Meetings, not current" : "Meetings"} className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
          <ul className="grid">
            {rows.map((row) => (
              <li key={row.id} className="border-t border-border first:border-t-0">
                <a
                  href={`/app/meetings/${row.id}`}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 px-5 py-4 text-text no-underline hover:bg-surface-sunken md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:px-6"
                >
                  <span aria-hidden="true" className="grid size-10 place-items-center rounded-[var(--radius-sm)] bg-surface-subtle text-text">
                    <Icon shape={ICONS.meetings} />
                  </span>
                  <span className="grid min-w-0 gap-1">
                    <span className="font-medium leading-snug [overflow-wrap:anywhere]">{row.title}</span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted">
                      <span>{shortDay(row.occurredAt)}</span>
                      <span className="font-mono tabular-nums">· {row.durationSeconds ? duration(row.durationSeconds) : "Not recorded"}</span>
                      <span>· {row.access === "workspace" ? "Workspace" : row.access === "private" ? "Private" : ""}</span>
                    </span>
                  </span>
                  <span className="col-span-2 md:col-span-1">
                    <StatusBadge status={row.status} />
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 text-sm md:px-6">
            <span className="font-mono text-meta text-text-muted">
              Showing {count(start)}-{count(end)} of {count(total)} meetings
            </span>
            <span className="flex flex-wrap items-center gap-1">
              {pageNumbers(totalPages, currentPage).map((page, index) =>
                page === "gap" ? (
                  <span key={`gap-${index}`} aria-hidden="true" className="grid min-h-11 min-w-11 place-items-center text-text-muted">
                    ...
                  </span>
                ) : (
                  <a
                    key={page}
                    href={pageHref(params, (page - 1) * PAGE_SIZE)}
                    aria-label={`Page ${page}`}
                    aria-current={page === currentPage ? "page" : undefined}
                    className={cn(
                      "grid min-h-11 min-w-11 place-items-center rounded-full text-text no-underline",
                      page === currentPage ? "bg-action text-action-text" : "hover:bg-surface-subtle",
                    )}
                  >
                    {page}
                  </a>
                ),
              )}
              {state === "ready" && view.kind === "ready" && view.nextCursor && (
                <a
                  href={pageHref(params, offset + PAGE_SIZE)}
                  aria-label="Next page"
                  className="grid min-h-11 min-w-11 place-items-center rounded-full text-text no-underline hover:bg-surface-subtle"
                >
                  <Icon shape={ICONS.chevron} />
                </a>
              )}
            </span>
          </nav>
        </section>
      )}

      {state === "empty" && <EmptyState offline={false} onJoin="/app?join=1" />}

      {state === "no-results" && <NoResults title={noResultsTitle} total={view.kind === "ready" ? view.count : 0} onClear={clearFilters} />}
    </div>
  );
}

/** S-13 Meetings: the library island. Every filter lives in the URL and the shell states match S-13. */
export function MeetingsList() {
  return (
    <ErrorBoundary component="MeetingsList">
      <MeetingsScreen />
    </ErrorBoundary>
  );
}
