"use client";

// S-20 Scheduled: the month grid and week strip beside the selected-day agenda, in the attendee's own
// time zone. The page reads GET /api/scheduled for the displayed month, groups by the day key the
// server computed, and shows every state the server reports: scheduled, rescheduled, cancelled,
// conflict, missed and blocked. Cancelling fences the occurrence with the revision the user saw, and
// "Keep this one" cancels the other half of an overlap instead of letting the agent join both.
import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar, dateOf, type CalendarOccurrence } from "@/components/calendar";
import {
  SCHEDULED_PAGE_SIZE,
  ScheduledResponseSchema,
  localDayKey,
  scheduledCancelUrl,
  scheduledUrl,
  timeZoneLabel,
  type ScheduledOccurrenceDto,
  type ScheduledResponse,
} from "@/schemas/scheduled";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { shortDay } from "@/lib/format";

const ICONS = {
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  retry: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  off: <><path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-5 shrink-0", className)}
      aria-hidden="true"
    >
      {shape}
    </svg>
  );
}

type ViewKind = { kind: "loading" } | { kind: "error"; message: string; requestId: string | null } | { kind: "ready"; data: ScheduledResponse };

interface Params {
  view: "month" | "agenda";
  day: string | null;
  page: number;
}

interface Toast {
  message: string;
}

function personName(value: string): string {
  // A cancelled_by row holds either the email or a display name; a display name keeps its case.
  if (!value.includes("@")) return value;
  const local = value.split("@")[0] ?? value;
  return local
    .split(/[._+-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function monthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function monthWindow(month: Date): { from: number; to: number } {
  const from = new Date(month.getFullYear(), month.getMonth(), 1);
  from.setDate(from.getDate() - 7);
  const to = new Date(month.getFullYear(), month.getMonth(), 1);
  to.setDate(to.getDate() + 45);
  return { from: from.getTime(), to: to.getTime() };
}

function clock(value: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

function range(row: ScheduledOccurrenceDto, timeZone: string): string {
  return `${clock(row.startsAtUtc, timeZone)}-${clock(row.endsAtUtc, timeZone)}`;
}

function meetingCount(count: number): string {
  return count === 1 ? "1 meeting" : `${count} meetings`;
}

function dayHeading(rows: ScheduledOccurrenceDto[], selected: string): string {
  const row = rows.find((item) => item.dayKey === selected);
  if (row) return row.dayLabel;
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(dateOf(selected));
}

function groupHeading(key: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(dateOf(key));
}

interface BadgeTone {
  className: string;
  label: string;
  icon: React.ReactNode;
}

function badgeFor(state: string): BadgeTone {
  if (state === "conflict") return { className: "bg-warning-soft text-warning", label: "Conflict", icon: ICONS.alert };
  if (state === "cancelled") return { className: "bg-surface-subtle text-text-muted", label: "Cancelled", icon: ICONS.off };
  if (state === "missed") return { className: "bg-surface-subtle text-text-muted", label: "Missed", icon: ICONS.clock };
  if (state === "blocked") return { className: "bg-info-soft text-info", label: "Blocked", icon: ICONS.clock };
  if (state === "rescheduled") return { className: "bg-info-soft text-info", label: "Rescheduled", icon: ICONS.calendar };
  return { className: "bg-info-soft text-info", label: "Scheduled", icon: ICONS.calendar };
}

function StateBadge({ state }: { state: string }) {
  const badge = badgeFor(state);
  return (
    <span className={cn("inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-caption font-medium", badge.className)}>
      <Icon shape={badge.icon} className="size-3.5" />
      {badge.label}
    </span>
  );
}

function readParams(fallbackDay: string): Params {
  if (typeof window === "undefined") return { view: "month", day: fallbackDay, page: 1 };
  const search = new URLSearchParams(window.location.search);
  const view = search.get("view") === "agenda" ? "agenda" : "month";
  const day = search.get("day");
  const pageValue = Number(search.get("page"));
  const page = Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  return { view, day: day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : fallbackDay, page };
}

function writeParams(params: Params): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (params.view === "agenda") url.searchParams.set("view", "agenda");
  else url.searchParams.delete("view");
  if (params.day) url.searchParams.set("day", params.day);
  if (params.page > 1) url.searchParams.set("page", String(params.page));
  else url.searchParams.delete("page");
  window.history.replaceState(null, "", url);
}

function LoadingState() {
  return (
    <div className="grid gap-4">
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span aria-hidden="true" className="size-4 rounded-full border-2 border-current border-r-transparent" />
        Loading the schedule…
      </p>
      <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_340px] min-[1200px]:items-start" aria-hidden="true">
        <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-6 shadow-xs">
          <Skeleton className="h-7 w-1/3" />
          <Skeleton className="h-24 rounded-[var(--radius-md)]" />
          <Skeleton className="h-24 rounded-[var(--radius-md)]" />
          <Skeleton className="h-24 rounded-[var(--radius-md)]" />
        </div>
        <div className="grid gap-3">
          <Skeleton className="h-24 rounded-[var(--radius-md)]" />
          <Skeleton className="h-24 rounded-[var(--radius-md)]" />
        </div>
      </div>
    </div>
  );
}

function ErrorState({ message, requestId, onRetry }: { message: string; requestId: string | null; onRetry: () => void }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
        <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle">
          <Icon shape={ICONS.off} className="size-7" />
        </div>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load the schedule.</h2>
        <p className="max-w-[48ch] text-base text-text-muted">
          Check your connection and try again. Your agent still joins scheduled meetings; the server keeps the schedule.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" className="gap-2 rounded-full px-5" onClick={onRetry}>
            <Icon shape={ICONS.retry} />
            Try again
          </Button>
        </div>
        {requestId && (
          <p className="font-mono text-meta text-text-muted">
            Request ID <span className="tabular-nums">{requestId}</span>
          </p>
        )}
        <span className="sr-only">{message}</span>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
        <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle">
          <Icon shape={ICONS.calendar} className="size-7" />
        </div>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">Nothing scheduled</h2>
        <p className="max-w-[48ch] text-base text-text-muted">
          Approve an invitation in your Inbox, or schedule a pasted link. Your agent joins at the start time, even when your browser is closed.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button render={<a href="/app?join=1&when=scheduled" />} className="gap-2 rounded-full px-5">
            <Icon shape={ICONS.plus} />
            Schedule a meeting
          </Button>
          <a href="/app/inbox" className="inline-flex min-h-11 items-center gap-2 font-medium text-text no-underline">
            Open the Inbox
            <Icon shape={ICONS.arrow} />
          </a>
        </div>
      </div>
    </div>
  );
}

function agendaDetail(row: ScheduledOccurrenceDto): string {
  const kind = row.recurrenceRule ? "weekly" : row.source === "pasted" ? "pasted link" : "";
  const who = row.organizerName ?? (kind ? null : "recap to you only");
  if (kind && who) return `${kind} · ${who}`;
  return kind || who || "";
}

function occurrenceDetail(row: ScheduledOccurrenceDto, timeZone: string, withWorkspace = false): string {
  const parts = [range(row, timeZone)];
  if (row.recurrenceRule) parts.push("weekly");
  else if (row.source === "pasted") parts.push("pasted link");
  if (row.organizerName) parts.push(`from ${row.organizerName}`);
  if (!row.organizerName && row.source === "pasted" && !withWorkspace) parts.push("recap to you only");
  if (withWorkspace) parts.push(row.workspaceName);
  return parts.join(" · ");
}

export function ScheduledIsland() {
  const [hydrated, setHydrated] = React.useState(false);
  const [params, setParams] = React.useState<Params>({ view: "month", day: null, page: 1 });
  const [month, setMonth] = React.useState<Date>(() => monthStart(new Date()));
  const [view, setView] = React.useState<ViewKind>({ kind: "loading" });
  const [timeZone, setTimeZone] = React.useState("UTC");
  const [today, setToday] = React.useState(() => localDayKey(new Date()));
  const [toast, setToast] = React.useState<Toast | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadId = React.useRef(0);

  const showToast = React.useCallback((next: Toast) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(next);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  React.useEffect(() => {
    const now = new Date();
    const key = localDayKey(now);
    setToday(key);
    const next = readParams(key);
    setParams(next);
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    setMonth(monthStart(dateOf(next.day ?? key)));
    setHydrated(true);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const load = React.useCallback(async (target: Date, options: { quiet?: boolean } = {}) => {
    const id = ++loadId.current;
    if (!options.quiet) setView({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/scheduled"));
      return;
    }
    if (session.status !== "signed-in") return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    try {
      const window = monthWindow(target);
      const response = await apiFetch(
        scheduledUrl({ from: new Date(window.from).toISOString(), to: new Date(window.to).toISOString(), timeZone: zone }),
      );
      const data = ScheduledResponseSchema.parse(await response.json());
      if (id !== loadId.current) return;
      setTimeZone(data.timeZone);
      setView({ kind: "ready", data });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/scheduled"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({ kind: "error", message: failure?.message ?? "Unable to load the schedule.", requestId: failure?.requestId ?? null });
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load(month);
  }, [hydrated, month, load]);

  React.useEffect(() => {
    if (!hydrated) return;
    writeParams(params);
  }, [hydrated, params]);

  function updateParams(patch: Partial<Params>): void {
    setParams((current) => ({ ...current, ...patch }));
  }

  function chooseView(next: "month" | "agenda"): void {
    updateParams({ view: next, page: 1 });
  }

  function chooseDay(day: string): void {
    updateParams({ day, page: 1 });
  }

  async function cancel(row: ScheduledOccurrenceDto): Promise<boolean> {
    setBusy(row.id);
    try {
      await apiFetch(scheduledCancelUrl(row.id), { method: "POST", body: JSON.stringify({ revision: row.revision }) });
      await load(month, { quiet: true });
      showToast({ message: "Cancelled. The occurrence is removed from the schedule." });
      return true;
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast({ message: failure?.message ?? "Unable to cancel the occurrence. Try again." });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function keep(row: ScheduledOccurrenceDto, others: ScheduledOccurrenceDto[]): Promise<void> {
    setBusy(row.id);
    try {
      for (const other of others) {
        await apiFetch(scheduledCancelUrl(other.id), { method: "POST", body: JSON.stringify({ revision: other.revision }) });
      }
      await load(month, { quiet: true });
      showToast({ message: `Kept ${row.title}. The overlapping occurrence is cancelled.` });
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast({ message: failure?.message ?? "Unable to resolve the conflict. Try again." });
    } finally {
      setBusy(null);
    }
  }

  const daily = view.kind === "ready" ? view.data.rows : [];
  const selected = params.day ?? today;
  const dayRows = daily.filter((row) => row.dayKey === selected);
  const activeRows = dayRows.filter((row) => row.state !== "cancelled");
  const conflicts = activeRows.filter((row) => row.state === "conflict");
  const cancelledRows = daily.filter((row) => row.state === "cancelled");

  let stateName: string = view.kind;
  if (view.kind === "ready") {
    if (view.data.rows.length === 0) stateName = "empty";
    else if (conflicts.length > 0) stateName = "conflict";
    else if (params.view === "agenda" && view.data.count > SCHEDULED_PAGE_SIZE) stateName = "long-list";
    else stateName = "default";
  }

  const calendarRows: CalendarOccurrence[] = daily.map((row) => ({
    id: row.id,
    title: row.title,
    startsAtUtc: row.startsAtUtc,
    endsAtUtc: row.endsAtUtc,
    state: row.state,
    dayKey: row.dayKey,
  }));

  const page = view.kind === "ready" ? Math.min(params.page, Math.max(1, Math.ceil(view.data.count / SCHEDULED_PAGE_SIZE))) : params.page;
  const pageRows = view.kind === "ready" ? view.data.rows.slice((page - 1) * SCHEDULED_PAGE_SIZE, page * SCHEDULED_PAGE_SIZE) : [];
  const pageGroups = new Map<string, ScheduledOccurrenceDto[]>();
  for (const row of pageRows) {
    const list = pageGroups.get(row.dayKey) ?? [];
    list.push(row);
    pageGroups.set(row.dayKey, list);
  }
  const pageCount = view.kind === "ready" ? Math.max(1, Math.ceil(view.data.count / SCHEDULED_PAGE_SIZE)) : 1;

  function pageHref(target: number): string {
    const search = new URLSearchParams();
    search.set("view", "agenda");
    if (params.day) search.set("day", params.day);
    if (target > 1) search.set("page", String(target));
    return `/app/scheduled?${search.toString()}`;
  }

  return (
    <div data-testid="scheduled-island" data-state={stateName} data-ready={hydrated ? "true" : undefined} className="grid gap-6">
      <header className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-2">
            <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Scheduled</h1>
            <p className="max-w-[62ch] text-base text-text-muted">
              Meetings your agent will attend. Times are in {view.kind === "ready" ? view.data.timeZoneLabel : timeZoneLabel(timeZone)}.
            </p>
          </div>
          <div role="group" aria-label="View" className="inline-flex flex-wrap gap-1 rounded-full bg-surface-subtle p-1">
            <button
              type="button"
              aria-pressed={params.view === "month"}
              onClick={() => chooseView("month")}
              className={cn(
                "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-medium text-text-muted min-[768px]:min-h-9",
                params.view === "month" && "bg-surface-raised text-text shadow-xs",
              )}
            >
              Month
            </button>
            <button
              type="button"
              aria-pressed={params.view === "agenda"}
              onClick={() => chooseView("agenda")}
              className={cn(
                "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-medium text-text-muted min-[768px]:min-h-9",
                params.view === "agenda" && "bg-surface-raised text-text shadow-xs",
              )}
            >
              Agenda
            </button>
          </div>
        </div>
      </header>

      {view.kind === "loading" && <LoadingState />}

      {view.kind === "error" && <ErrorState message={view.message} requestId={view.requestId} onRetry={() => void load(month)} />}

      {view.kind === "ready" && view.data.rows.length === 0 && <EmptyState />}

      {view.kind === "ready" && view.data.rows.length > 0 && params.view === "month" && (
        <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_340px] min-[1200px]:items-start">
          <Calendar
            occurrences={calendarRows}
            selected={selected}
            onSelect={chooseDay}
            month={month}
            onMonthChange={setMonth}
            timeZone={timeZone}
            today={today}
          />

          <section aria-label="Selected day" className="grid content-start gap-3">
            <div className="grid gap-1">
              <h2 className="text-lead font-semibold leading-snug text-text">{dayHeading(daily, selected)}</h2>
              <p className="text-caption text-text-muted">
                {meetingCount(activeRows.length)}
                {conflicts.length > 0 ? " · they overlap" : ""}
              </p>
            </div>

            {conflicts.length > 0 && (
              <div role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-1 gap-x-3 rounded-[var(--radius-md)] bg-warning-soft p-4 text-sm text-warning">
                <Icon shape={ICONS.alert} className="mt-px" />
                <p className="font-semibold">
                  {conflicts.length === 2
                    ? `Two meetings overlap from ${clock(conflicts[0]!.conflictStartsAtUtc ?? conflicts[0]!.startsAtUtc, timeZone)} to ${clock(conflicts[0]!.conflictEndsAtUtc ?? conflicts[0]!.endsAtUtc, timeZone)}.`
                    : `${conflicts.length} meetings overlap from ${clock(conflicts[0]!.conflictStartsAtUtc ?? conflicts[0]!.startsAtUtc, timeZone)} to ${clock(conflicts[0]!.conflictEndsAtUtc ?? conflicts[0]!.endsAtUtc, timeZone)}.`}
                </p>
                <p className="col-start-2">
                  Your agent attends one meeting at a time. Keep one; the other is cancelled and its organizer is not told.
                </p>
              </div>
            )}

            {activeRows.length === 0 && <p className="text-sm text-text-muted">No meetings on this day.</p>}

            {activeRows.map((row) => (
              <article
                key={row.id}
                className={cn(
                  "grid grid-cols-[56px_minmax(0,1fr)] gap-2 gap-x-3 rounded-[var(--radius-lg)] border border-border bg-surface-raised p-4 shadow-xs",
                  row.state === "conflict" && "border-warning shadow-[inset_3px_0_0_var(--color-warning)]",
                  row.state === "cancelled" && "bg-surface",
                )}
              >
                <span className="pt-0.5 font-mono text-meta tabular-nums text-text">{clock(row.startsAtUtc, timeZone)}</span>
                <div className="grid gap-2">
                  <h3 className={cn("font-semibold text-text [overflow-wrap:anywhere]", row.state === "missed" && "text-text-muted")}>{row.title}</h3>
                  <p className="text-caption text-text-muted">{occurrenceDetail(row, timeZone, row.state === "conflict")}</p>
                  <p className="flex flex-wrap items-center gap-2">
                    <StateBadge state={row.state} />
                  </p>
                  {row.blockedReason && row.state !== "cancelled" && <p className="text-sm text-text-muted">{row.blockedReason}</p>}
                  <div className="flex flex-wrap gap-2">
                    {row.state === "conflict" ? (
                      <>
                        <Button
                          type="button"
                          className="h-11 rounded-full px-3 text-sm md:h-9"
                          disabled={busy !== null}
                          aria-busy={busy === row.id || undefined}
                          onClick={() =>
                            void keep(
                              row,
                              activeRows.filter((other) => other.id !== row.id && (row.conflictWith.includes(other.id) || other.conflictWith.includes(row.id))),
                            )
                          }
                        >
                          Keep this one
                        </Button>
                        <Button type="button" variant="outline" className="h-11 rounded-full px-3 text-sm md:h-9" disabled={busy !== null} onClick={() => void cancel(row)}>
                          Cancel it
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 rounded-full px-3 text-sm md:h-9"
                        disabled={busy !== null || row.state === "missed"}
                        onClick={() => void cancel(row)}
                      >
                        {row.recurrenceRule ? "Cancel this one" : "Cancel"}
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))}

            {conflicts.length === 0 &&
              cancelledRows.map((row) => (
                <p key={row.id} className="text-caption text-text-muted">
                  Cancelled: {row.title}, {shortDay(row.startsAtUtc)}
                  {row.cancelledBy ? `, cancelled by ${personName(row.cancelledBy)}` : ""}.
                </p>
              ))}
          </section>
        </div>
      )}

      {view.kind === "ready" && view.data.rows.length > 0 && params.view === "agenda" && (
        <section aria-label="Agenda for the next 90 days" className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
          {pageGroups.size === 0 && <p className="px-5 py-8 text-sm text-text-muted">No meetings in this part of the schedule.</p>}
          {[...pageGroups.entries()].map(([key, rows]) => (
            <div key={key}>
              <p className="px-5 pb-1 pt-4 font-mono text-caption uppercase tracking-eyebrow text-text-muted">{groupHeading(key)}</p>
              <ul className="grid">
                {rows.map((row) => (
                  <li key={row.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 gap-x-4 border-t border-border px-5 py-4 min-[768px]:grid-cols-[auto_minmax(0,1fr)_auto]">
                    <span className="inline-grid min-h-10 min-w-12 place-items-center rounded-[var(--radius-sm)] bg-surface-subtle px-1 font-mono text-sm tabular-nums text-text">
                      {clock(row.startsAtUtc, timeZone)}
                    </span>
                    <div className="grid min-w-0 gap-1">
                      <span className="font-medium text-text [overflow-wrap:anywhere]">{row.title}</span>
                      <p className="text-sm text-text-muted">{agendaDetail(row)}</p>
                    </div>
                    <div className="col-span-2 flex flex-wrap items-center gap-2 min-[768px]:col-span-1 min-[768px]:justify-end">
                      <StateBadge state={row.state} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 text-sm">
            <span className="text-text-muted tabular-nums">
              Showing {Math.min(page * SCHEDULED_PAGE_SIZE, view.data.count)} of {view.data.count} meetings, the 90-day limit
            </span>
            <span className="flex flex-wrap gap-1">
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((target) => (
                <a
                  key={target}
                  href={pageHref(target)}
                  aria-label={`Page ${target}`}
                  aria-current={target === page ? "page" : undefined}
                  className={cn(
                    "grid min-h-11 min-w-11 place-items-center rounded-full text-text no-underline tabular-nums",
                    target === page && "bg-action text-action-text",
                  )}
                >
                  {target}
                </a>
              ))}
            </span>
          </nav>
        </section>
      )}

      <div className="pointer-events-none fixed inset-x-4 bottom-[calc(var(--size-dock)+var(--space-6))] z-[60] grid justify-items-center md:inset-x-auto md:bottom-8 md:right-8 md:justify-items-end">
        {toast && (
          <div
            data-testid="scheduled-toast"
            role="status"
            className="pointer-events-auto flex w-[min(100%,420px)] flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-action px-4 py-3 text-sm text-action-text shadow-[var(--shadow-lg)]"
          >
            <span className="min-w-0 flex-1">{toast.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
