"use client";

// S-24 Usage: the operational safety limits, with no paid plan. The page reads GET /api/usage and
// shows the used, reserved and remaining minutes, the per-meeting caps and the concurrency, in the
// month that resets on the server's date. When the month is used, the alert names the scheduled
// meetings on hold until the reset. Nothing here sells anything.
import * as React from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import {
  SettingsCard,
  SettingsCardHeader,
  SettingsError,
  SettingsHeading,
  SettingsLoadingLabel,
  SettingsNav,
  ICONS,
  Icon,
} from "@/components/settings/SettingsChrome";
import { UsageResponseSchema, type UsageResponse } from "@/schemas/usage";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { count, date } from "@/lib/format";

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; usage: UsageResponse };

function minutes(seconds: number): number {
  return Math.max(0, Math.round(seconds / 60));
}

function meetings(n: number): string {
  return `${count(n)} ${n === 1 ? "meeting" : "meetings"}`;
}

/** "Roadmap review, Vendor follow-up and Product design review". */
function listOf(titles: string[]): string {
  if (titles.length === 0) return "";
  if (titles.length === 1) return titles[0]!;
  return `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}`;
}

/** The meter: one SVG bar with the used and reserved spans, so no inline style is needed. */
function Meter({ used, reserved, label }: { used: number; reserved: number; label: string }) {
  const usedPct = Math.min(100, Math.max(0, used));
  const reservedPct = Math.min(100 - usedPct, Math.max(0, reserved));
  return (
    <div role="img" aria-label={label}>
      <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="h-2.5 w-full overflow-visible" aria-hidden="true">
        <rect x="0" y="0" width="100" height="10" rx="5" className="fill-surface-subtle" />
        {usedPct > 0 && <rect x="0" y="0" width={usedPct} height="10" rx="5" className="fill-text" />}
        {reservedPct > 0 && (
          <rect x={usedPct} y="0" width={reservedPct} height="10" className="fill-border-control" />
        )}
      </svg>
    </div>
  );
}

function Legend({ usage }: { usage: UsageResponse }) {
  return (
    <p className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-text-muted">
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="inline-block size-2.5 rounded-full bg-text" />
        Used {count(minutes(usage.capturedSeconds))} min
      </span>
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="inline-block size-2.5 rounded-full bg-border-control" />
        Reserved for scheduled joins {count(minutes(usage.reservedSeconds))} min
      </span>
      <span className="inline-flex items-center gap-2">
        <span
          aria-hidden="true"
          className="inline-block size-2.5 rounded-full bg-surface-subtle shadow-[inset_0_0_0_1px_var(--color-border-control)]"
        />
        Left {count(minutes(usage.remainingSeconds))} min
      </span>
    </p>
  );
}

function UsagePage() {
  const [hydrated, setHydrated] = React.useState(false);
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const loadId = React.useRef(0);

  React.useEffect(() => {
    setHydrated(true);
  }, []);

  const load = React.useCallback(async () => {
    const id = ++loadId.current;
    setView({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/settings/usage"));
      return;
    }
    if (session.status !== "signed-in") return;
    try {
      const response = await apiFetch("/api/usage");
      const usage = UsageResponseSchema.parse(await response.json());
      if (id !== loadId.current) return;
      setView({ kind: "ready", usage });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/settings/usage"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({
        kind: "error",
        message: failure?.message ?? "Unable to load usage.",
        requestId: failure?.requestId ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load();
  }, [hydrated, load]);

  const usage = view.kind === "ready" ? view.usage : null;
  const exhausted = usage ? usage.remainingSeconds === 0 : false;
  const limitMinutes = usage ? minutes(usage.limitSeconds) : 0;
  const usedMinutes = usage ? minutes(usage.capturedSeconds) : 0;
  const reservedMinutes = usage ? minutes(usage.reservedSeconds) : 0;
  const leftMinutes = usage ? minutes(usage.remainingSeconds) : 0;
  const usedPct = usage && usage.limitSeconds > 0 ? (usedMinutes / limitMinutes) * 100 : 0;
  const reservedPct = usage && usage.limitSeconds > 0 ? (reservedMinutes / limitMinutes) * 100 : 0;
  const held = usage?.heldOccurrences ?? [];

  const stateName =
    view.kind === "loading" ? "loading" : view.kind === "error" ? "error" : exhausted ? "exhausted" : "default";

  return (
    <div data-testid="usage-island" data-state={stateName} data-ready={hydrated ? "true" : undefined} className="grid gap-6">
      <SettingsHeading workspaceName={usage?.workspaceName ?? null} hydrated={hydrated} />
      <SettingsNav current="/app/settings/usage" />

      {view.kind === "loading" && (
        <div className="grid gap-2">
          <SettingsLoadingLabel label="Loading usage…" />
          <SettingsCard aria-hidden="true" className="p-5">
            <div className="grid gap-3">
              <span className="block h-7 w-[20%] rounded-[var(--radius-sm)] bg-skeleton" />
              <span className="block h-3 w-full rounded bg-skeleton" />
            </div>
          </SettingsCard>
        </div>
      )}

      {view.kind === "error" && (
        <SettingsError
          title="Unable to load usage."
          message="Check your connection and try again. Limits still apply on the server."
          requestId={view.requestId}
          onRetry={() => void load()}
        />
      )}

      {usage && (
        <div className="grid gap-6">
          {exhausted && (
            <div
              role="alert"
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-warning-soft px-4 py-4 text-sm leading-snug text-warning"
            >
              <Icon shape={ICONS.gauge} className="mt-0.5 size-5" />
              <p className="font-semibold">This month’s {count(limitMinutes)} minutes are used.</p>
              <p className="col-start-2">
                New joins open again on {date(usage.resetsAt)}.{" "}
                {held.length > 0
                  ? `${held.length === 1 ? "This scheduled meeting is" : `These ${count(held.length)} scheduled meetings are`} on hold until then: ${listOf(held.map((item) => item.title))}.`
                  : "Scheduled joins wait until the month resets."}
              </p>
            </div>
          )}

          <SettingsCard>
            <SettingsCardHeader
              title="Recording minutes this month"
              description="Operational safety limits. There are no paid plans and nothing to buy."
            />
            <div className="grid gap-4 px-5 pb-5 pt-4">
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-heading text-title-sm font-normal leading-none tracking-title text-text">
                  {count(usedMinutes)}
                </span>
                <span className="text-base text-text-muted">
                  of {count(limitMinutes)} minutes used · resets {date(usage.resetsAt)}
                </span>
              </p>
              <Meter
                used={usedPct}
                reserved={reservedPct}
                label={
                  reservedMinutes > 0
                    ? `${count(usedMinutes)} minutes used, ${count(reservedMinutes)} reserved, ${count(leftMinutes)} left`
                    : `${count(usedMinutes)} of ${count(limitMinutes)} minutes used`
                }
              />
              <Legend usage={usage} />
            </div>
          </SettingsCard>

          <div className="grid gap-4 md:grid-cols-2 md:gap-6">
            <SettingsCard>
              <SettingsCardHeader title="At the same time" />
              <div className="grid gap-3 px-5 pb-5 pt-4 text-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <span className="text-text-muted">Your agent</span>
                  <span className="text-right font-medium text-text">{meetings(usage.concurrency)}</span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <span className="text-text-muted">{usage.workspaceName ?? "This workspace"}</span>
                  <span className="text-right font-medium text-text">{meetings(usage.workspaceConcurrency)}</span>
                </div>
              </div>
            </SettingsCard>

            <SettingsCard>
              <SettingsCardHeader title="Per meeting" />
              <div className="grid gap-3 px-5 pb-5 pt-4 text-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <span className="text-text-muted">Longest recording</span>
                  <span className="text-right font-medium text-text">{count(usage.durationCap)} minutes</span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <span className="text-text-muted">Wait for admission</span>
                  <span className="text-right font-medium text-text">{count(usage.admissionWaitMinutes)} minutes</span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <span className="text-text-muted">Scheduling horizon</span>
                  <span className="text-right font-medium text-text">{count(usage.schedulingHorizonDays)} days</span>
                </div>
              </div>
            </SettingsCard>
          </div>
        </div>
      )}
    </div>
  );
}

export function UsageSettings() {
  return (
    <ErrorBoundary component="UsageSettings">
      <UsagePage />
    </ErrorBoundary>
  );
}
