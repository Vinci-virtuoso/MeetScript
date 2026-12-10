"use client";

// S-25 Delivery: the approved recipient policy, the sender setup, the guest link switch, the
// suppressed addresses and the delivery history. Every private read and write goes through apiFetch;
// the history is the one place a recipient's state is shown, and a state is only the one the server
// observed. A definitive address failure offers Remove recipient instead of a retry that cannot work.
import * as React from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AgentResponseSchema } from "@/schemas/agent";
import {
  DeliveryResponseSchema,
  deliveryUrl,
  type DeliveryHistoryDto,
  type DeliveryPolicyDto,
  type DeliveryResponse,
} from "@/schemas/delivery";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";

const ICONS = {
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  send: <><path d="M20 4 3.5 10.5l6.5 2.5 2.5 6.5z" /><path d="m10 13 4.5-4.5" /></>,
  alert: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5M12 16h.01" /></>,
  slash: <><circle cx="12" cy="12" r="8.5" /><path d="m6 6 12 12" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  retry: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  envelope: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7 7.5 6 7.5-6" /></>,
  offline: <><path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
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

type Filter = "all" | "failed";

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; data: DeliveryResponse };

const SETTINGS_LINKS = [
  { href: "/app/settings/workspace", label: "Workspace" },
  { href: "/app/settings/members", label: "Members" },
  { href: "/app/settings/privacy", label: "Privacy" },
  { href: "/app/settings/usage", label: "Usage" },
  { href: "/app/settings/delivery", label: "Delivery" },
] as const;

/** "priya.raman@fennellabs.io" -> "PR": the organizer avatar the list row carries. */
function initialsOf(name: string, email: string | null): string {
  const source = name.trim() || email || "Organizer";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

/** "7 Dec 10:41", the table's sent column in the reader's own time zone. */
function sentLabel(ms: number): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(ms))
    .replace(",", "");
}

interface BadgeTone {
  label: string;
  icon: React.ReactNode;
  className: string;
}

function badgeFor(status: string): BadgeTone {
  if (status === "delivered") {
    return { label: "Delivered", icon: ICONS.check, className: "bg-success-soft text-success" };
  }
  if (status === "accepted") {
    return { label: "Accepted by the provider", icon: ICONS.send, className: "bg-info-soft text-info" };
  }
  if (status === "failed") {
    return { label: "Failed", icon: ICONS.alert, className: "bg-danger-soft text-danger" };
  }
  if (status === "suppressed") {
    return { label: "Suppressed", icon: ICONS.slash, className: "border border-border-control text-text" };
  }
  return { label: "Queued", icon: ICONS.clock, className: "border border-border-control text-text" };
}

function StatusBadge({ status }: { status: string }) {
  const tone = badgeFor(status);
  return (
    <Badge variant="outline" className={cn("min-h-6 gap-1 rounded-full border-transparent px-2 text-caption font-medium", tone.className)}>
      <Icon shape={tone.icon} className="size-3.5" />
      {tone.label}
    </Badge>
  );
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

function PolicyCards({
  policy,
  openList,
  onToggleList,
  busy,
  onToggleGuest,
}: {
  policy: DeliveryPolicyDto;
  openList: string | null;
  onToggleList: (id: string) => void;
  busy: boolean;
  onToggleGuest: () => void;
}) {
  return (
    <div className="grid gap-4 min-[1200px]:grid-cols-2 min-[1200px]:gap-6">
      <Card className="gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0">
        <div className="grid gap-1 px-5 pt-5">
          <h2 className="text-base font-semibold">Approved recipients</h2>
          <p className="text-sm leading-snug text-text-muted">
            Recaps go only to an organizer's approved list. New addresses wait for approval.
          </p>
        </div>
        {policy.recipientLists.length === 0 ? (
          <p className="px-5 pb-5 pt-4 text-sm text-text-muted">No organizer has approved a recipient list yet.</p>
        ) : (
          <ul className="mt-3 grid">
            {policy.recipientLists.map((list) => {
              const open = openList === list.id;
              const panelId = `recipients-${list.id}`;
              return (
                <li key={list.id} className="border-t border-border">
                  <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-selected text-caption font-semibold"
                      aria-hidden="true"
                    >
                      {initialsOf(list.organizerName, list.organizerEmail)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-medium leading-snug text-text">{list.organizerName}'s list</h3>
                      <p className="text-sm text-text-muted">
                        {list.recipientCount} recipients approved · version {list.version}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-11 rounded-full px-4 text-sm font-semibold md:min-h-9"
                      aria-expanded={open}
                      aria-controls={panelId}
                      aria-label={`Review ${list.organizerName}'s list`}
                      onClick={() => onToggleList(list.id)}
                    >
                      Review
                    </Button>
                  </div>
                  {open && (
                    <div
                      id={panelId}
                      role="region"
                      aria-label={`${list.organizerName}'s approved recipients`}
                      className="grid gap-2 border-t border-border bg-surface-sunken px-5 py-4"
                    >
                      <p className="text-sm font-medium">{list.recipientCount} approved recipients</p>
                      <ul className="grid gap-1 text-sm text-text-muted">
                        {list.recipients.map((email) => (
                          <li key={email} className="font-mono text-meta break-all text-text">
                            {email}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card className="gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0">
        <div className="px-5 pt-5">
          <h2 className="text-base font-semibold">Sender and links</h2>
        </div>
        <div className="grid gap-4 px-5 pb-5 pt-4">
          <dl className="grid gap-3 text-sm">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
              <dt className="text-text-muted">Sent from</dt>
              <dd className="font-mono break-all text-right text-text">{policy.senderFrom}</dd>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
              <dt className="text-text-muted">Reply-to</dt>
              <dd className="font-mono break-all text-right text-text">{policy.replyTo}</dd>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
              <dt className="text-text-muted">Sender setup</dt>
              <dd>
                {policy.senderStatus === "approved" ? (
                  <Badge variant="outline" className="min-h-6 gap-1 rounded-full border-transparent bg-success-soft px-2 text-caption font-medium text-success">
                    <Icon shape={ICONS.check} className="size-3.5" />
                    Approved
                  </Badge>
                ) : (
                  <Badge variant="outline" className="min-h-6 gap-1 rounded-full border-transparent bg-warning-soft px-2 text-caption font-medium text-warning">
                    <Icon shape={ICONS.clock} className="size-3.5" />
                    Waiting for owner approval
                  </Badge>
                )}
              </dd>
            </div>
          </dl>
        </div>
        <GuestSwitch policy={policy} busy={busy} onToggle={onToggleGuest} />
        <SuppressionNote policy={policy} />
      </Card>
    </div>
  );
}

function GuestSwitch({ policy, onToggle, busy }: { policy: DeliveryPolicyDto; onToggle: () => void; busy: boolean }) {
  const labelId = "delivery-guest-link-label";
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-1">
      <span id={labelId} className="max-w-[34ch] text-sm font-medium leading-snug text-text">
        Recipients can open the meeting after an email code
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={policy.guestLinkAccess}
        aria-labelledby={labelId}
        disabled={busy}
        onClick={onToggle}
        className="relative h-11 w-[46px] shrink-0 rounded-full p-0 disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 top-1/2 h-7 -translate-y-1/2 rounded-full transition-colors",
            policy.guestLinkAccess ? "bg-action" : "bg-border-control",
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute left-[3px] top-1/2 size-[22px] -translate-y-1/2 rounded-full bg-surface-raised shadow-xs transition-transform",
            policy.guestLinkAccess && "translate-x-[18px]",
          )}
        />
      </button>
    </div>
  );
}

function SuppressionNote({ policy }: { policy: DeliveryPolicyDto }) {
  return (
    <p className="px-5 pb-5 pt-2 text-caption text-text-muted">
      {policy.suppressionCount} {plural(policy.suppressionCount, "suppressed address never receives recaps.", "suppressed addresses never receive recaps.")}
    </p>
  );
}

function HistoryTable({
  rows,
  busy,
  onRetry,
  onRemove,
}: {
  rows: DeliveryHistoryDto[];
  busy: boolean;
  onRetry: (meetingId: string) => void;
  onRemove: (email: string) => void;
}) {
  if (rows.length === 0) {
    return <p className="px-5 pb-5 pt-2 text-sm text-text-muted">No failed recaps. Every send here reached its recipient or is still queued.</p>;
  }
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="block w-full border-collapse text-sm min-[1200px]:table">
        <thead className="hidden min-[1200px]:table-header-group">
          <tr>
            <th scope="col" className="border-b border-border px-5 py-3 text-left font-mono text-caption font-normal uppercase tracking-label text-text-muted">Sent</th>
            <th scope="col" className="border-b border-border px-5 py-3 text-left font-mono text-caption font-normal uppercase tracking-label text-text-muted">Meeting</th>
            <th scope="col" className="border-b border-border px-5 py-3 text-left font-mono text-caption font-normal uppercase tracking-label text-text-muted">Recipient</th>
            <th scope="col" className="border-b border-border px-5 py-3 text-left font-mono text-caption font-normal uppercase tracking-label text-text-muted">Status</th>
            <th scope="col" className="border-b border-border px-5 py-3 text-left font-mono text-caption font-normal uppercase tracking-label text-text-muted"><span className="sr-only">Action</span></th>
          </tr>
        </thead>
        <tbody className="block min-[1200px]:table-row-group">
          {rows.map((row) => (
            <tr key={row.id} className="grid gap-1 border-b border-border px-5 py-3 last:border-b-0 min-[1200px]:table-row">
              <td data-label="Sent" className="flex justify-between gap-3 font-mono text-meta text-text before:text-left before:font-body before:text-caption before:text-text-muted before:content-[attr(data-label)] min-[1200px]:table-cell min-[1200px]:border-b min-[1200px]:border-border min-[1200px]:px-5 min-[1200px]:py-3 min-[1200px]:before:content-none">
                <span className="text-right min-[1200px]:text-left">{sentLabel(row.sentAt)}</span>
              </td>
              <td data-label="Meeting" className="flex justify-between gap-3 text-text before:text-left before:text-caption before:text-text-muted before:content-[attr(data-label)] min-[1200px]:table-cell min-[1200px]:border-b min-[1200px]:border-border min-[1200px]:px-5 min-[1200px]:py-3 min-[1200px]:before:content-none">
                <span className="min-w-0 break-words text-right min-[1200px]:text-left">{row.meetingTitle}</span>
              </td>
              <td data-label="Recipient" className="flex justify-between gap-3 before:text-left before:text-caption before:text-text-muted before:content-[attr(data-label)] min-[1200px]:table-cell min-[1200px]:border-b min-[1200px]:border-border min-[1200px]:px-5 min-[1200px]:py-3 min-[1200px]:before:content-none">
                <span className="min-w-0 break-all text-right font-mono text-meta text-text min-[1200px]:text-left">{row.recipientEmail}</span>
              </td>
              <td data-label="Status" className="flex justify-between gap-3 before:text-left before:text-caption before:text-text-muted before:content-[attr(data-label)] min-[1200px]:table-cell min-[1200px]:border-b min-[1200px]:border-border min-[1200px]:px-5 min-[1200px]:py-3 min-[1200px]:before:content-none">
                <span className="grid justify-items-end gap-1 min-[1200px]:justify-items-start">
                  <StatusBadge status={row.status} />
                  {row.status === "failed" && row.lastError && (
                    <span className="block text-caption text-text-muted">{row.lastError}</span>
                  )}
                </span>
              </td>
              <td data-label="Action" className="flex justify-end pt-1 min-[1200px]:table-cell min-[1200px]:border-b min-[1200px]:border-border min-[1200px]:px-5 min-[1200px]:py-3 min-[1200px]:before:content-none">
                {row.status === "failed" && row.retryable && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    className="min-h-11 rounded-full px-4 text-sm font-semibold md:min-h-9"
                    onClick={() => onRetry(row.meetingId)}
                  >
                    <Icon shape={ICONS.retry} className="size-4" />
                    Retry send
                  </Button>
                )}
                {row.status === "failed" && !row.retryable && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    className="min-h-11 rounded-full px-4 text-sm font-semibold md:min-h-9"
                    onClick={() => onRemove(row.recipientEmail)}
                  >
                    Remove recipient
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DeliverySettings() {
  const [hydrated, setHydrated] = React.useState(false);
  const [filter, setFilter] = React.useState<Filter>("all");
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const [workspaceName, setWorkspaceName] = React.useState<string | null>(null);
  const [openList, setOpenList] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const loadId = React.useRef(0);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = React.useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  // The filter lives in the URL; it is read after hydration so the server's attributes stay current.
  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    setFilter(params.get("filter") === "failed" ? "failed" : "all");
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
      location.replace(signInUrl("/app/settings/delivery"));
      return;
    }
    if (session.status !== "signed-in") return;
    try {
      const response = await apiFetch(deliveryUrl());
      const data = DeliveryResponseSchema.parse(await response.json());
      if (id !== loadId.current) return;
      setView({ kind: "ready", data });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/settings/delivery"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({
        kind: "error",
        message: failure?.message ?? "Unable to load delivery history.",
        requestId: failure?.requestId ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    void load();
  }, [hydrated, load]);

  // The workspace name is a shell fact, not part of the delivery read: a failed agent read must not
  // hide the delivery history.
  React.useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    void (async () => {
      try {
        const session = await loadSession();
        if (session.status !== "signed-in") return;
        const response = await apiFetch("/api/agent");
        const parsed = AgentResponseSchema.parse(await response.json());
        if (!cancelled) setWorkspaceName(parsed.agent?.defaultWorkspaceName ?? null);
      } catch {
        // The page still names the workspace in the shell; the delivery cards stand on their own.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated]);

  function chooseFilter(next: Filter): void {
    setFilter(next);
    const url = new URL(location.href);
    if (next === "failed") url.searchParams.set("filter", "failed");
    else url.searchParams.delete("filter");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  async function patch(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    try {
      const response = await apiFetch(deliveryUrl(), { method: "PATCH", body: JSON.stringify(body) });
      const data = DeliveryResponseSchema.parse(await response.json());
      setView({ kind: "ready", data });
      return true;
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast(failure?.message ?? "Unable to change the delivery settings. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function toggleGuest(): Promise<void> {
    if (view.kind !== "ready") return;
    await patch({ guestLinkAccess: !view.data.policy.guestLinkAccess });
  }

  async function retry(meetingId: string): Promise<void> {
    setBusy(true);
    try {
      await apiFetch(`/api/meetings/${encodeURIComponent(meetingId)}/recaps`, {
        method: "POST",
        body: JSON.stringify({ resend: true }),
      });
      await load({ quiet: true });
      showToast("Retrying the failed recaps. Each address receives one new email.");
    } catch (error) {
      const failure = error instanceof ApiClientError ? error : null;
      showToast(failure?.message ?? "Unable to retry the failed recaps. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(email: string): Promise<void> {
    const changed = await patch({ suppressRecipient: email });
    if (changed) showToast(`Removed ${email} from the approved recipients.`);
  }

  const data = view.kind === "ready" ? view.data : null;
  const history = data?.history ?? [];
  const failed = history.filter((row) => row.status === "failed");
  const stateName =
    view.kind === "loading"
      ? "loading"
      : view.kind === "error"
        ? "error"
        : filter === "failed"
          ? "failed"
          : history.length === 0
            ? "empty"
            : "default";
  const visible = filter === "failed" ? failed : history;

  return (
    <div
      data-testid="delivery-island"
      data-state={stateName}
      data-ready={hydrated ? "true" : undefined}
      className="grid gap-6"
    >
      <header className="grid gap-2">
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Settings</h1>
        {workspaceName ? (
          <p className="text-base text-text-muted">{workspaceName}</p>
        ) : (
          <span className="block h-4 w-32 rounded bg-skeleton" aria-hidden="true" />
        )}
      </header>

      <nav aria-label="Settings" className="flex flex-wrap gap-1">
        {SETTINGS_LINKS.map((item) => {
          const current = item.href === "/app/settings/delivery";
          return (
            <a
              key={item.href}
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium text-text-muted no-underline",
                current && "bg-action text-action-text",
              )}
            >
              {item.label}
            </a>
          );
        })}
      </nav>

      {view.kind === "loading" && (
        <div className="grid gap-2">
          <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
            <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />
            Loading delivery…
          </p>
          <Card className="gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0" aria-hidden="true">
            <ul className="grid">
              {[70, 64, 58, 52, 46].map((width, index) => (
                <li key={width} className={cn("flex items-center gap-4 px-5 py-4", index > 0 && "border-t border-border")}>
                  <span className="size-10 shrink-0 rounded-[var(--radius-sm)] bg-skeleton" />
                  <span className="grid flex-1 gap-2">
                    <span className={cn("block h-3 rounded bg-skeleton", index === 0 ? "w-[70%]" : index === 1 ? "w-[64%]" : index === 2 ? "w-[58%]" : index === 3 ? "w-[52%]" : "w-[46%]")} />
                    <span className="block h-3 w-[40%] rounded bg-skeleton" />
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {view.kind === "error" && (
        <Card className="gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0">
          <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-12">
            <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
              <Icon shape={ICONS.offline} className="size-7" />
            </div>
            <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load delivery history.</h2>
            <p className="max-w-[48ch] text-base leading-relaxed text-text-muted">
              Check your connection and try again. Scheduled recaps still go out.
            </p>
            <Button
              variant="outline"
              className="mt-1 min-h-11 rounded-full px-4 text-sm font-semibold"
              onClick={() => void load()}
            >
              <Icon shape={ICONS.retry} className="size-4" />
              Try again
            </Button>
            {view.requestId && (
              <p className="font-mono text-meta text-text-muted">
                Request ID <span className="text-text">{view.requestId}</span>
              </p>
            )}
          </div>
        </Card>
      )}

      {data && (
        <div className="grid gap-6">
          {filter === "failed" && failed.length > 0 && (
            <div role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-danger-soft px-4 py-4 text-sm leading-snug text-danger">
              <Icon shape={ICONS.alert} className="mt-0.5 size-5" />
              <p className="font-semibold">
                {failed.length} {plural(failed.length, "recap failed", "recaps failed")} in the last 7 days.
              </p>
              <p className="col-start-2">
                Each row says why. Retry sends one new email; it never resends to people who already got the recap.
              </p>
            </div>
          )}

          {filter === "all" && (
            <>
              <PolicyCards
                policy={data.policy}
                openList={openList}
                onToggleList={(id) => setOpenList((current) => (current === id ? null : id))}
                busy={busy}
                onToggleGuest={() => void toggleGuest()}
              />
            </>
          )}

          <Card className="gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0">
            <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5">
              <h2 className="text-base font-semibold">Delivery history</h2>
              <div role="group" aria-label="Filter deliveries" className="flex flex-wrap items-center gap-2">
                {(["all", "failed"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filter === value}
                    onClick={() => chooseFilter(value)}
                    className={cn(
                      "inline-flex min-h-11 items-center rounded-full border border-border-control px-4 text-sm font-medium text-text transition-colors md:min-h-9",
                      filter === value && "border-transparent bg-action text-action-text",
                    )}
                  >
                    {value === "all" ? "All" : "Failed"}
                  </button>
                ))}
              </div>
            </div>
            {visible.length === 0 && stateName === "empty" ? (
              <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
                <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
                  <Icon shape={ICONS.envelope} className="size-7" />
                </div>
                <h2 className="font-heading text-h2 font-normal leading-heading text-text">No recaps sent yet</h2>
                <p className="max-w-[48ch] text-base leading-relaxed text-text-muted">
                  After your agent's first meeting is processed, each approved recipient gets the minutes, and every send shows here.
                </p>
              </div>
            ) : (
              <HistoryTable rows={visible} busy={busy} onRetry={(meetingId) => void retry(meetingId)} onRemove={(email) => void remove(email)} />
            )}
          </Card>
        </div>
      )}

      {toast && (
        <div
          data-testid="delivery-toast"
          role="status"
          className="pointer-events-auto fixed inset-x-4 bottom-24 z-[60] mx-auto flex w-[min(100%,420px)] flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-action px-4 py-3 text-sm text-action-text shadow-[var(--shadow-lg)] md:inset-x-auto md:bottom-8 md:right-8"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
