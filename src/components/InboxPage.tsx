"use client";

// S-19 Inbox: the two-pane triage list beside the selected invitation. The list is the caller's own
// deliveries with their states; the detail binds an invitation to a workspace, shows the parsed
// event and the approved recipients, and approves or rejects it. A malformed or ambiguous
// invitation shows why it is held and offers no approve action. Every private read goes through
// apiFetch; the page never caches another user's content.
import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AgentResponseSchema, type AgentDto } from "@/schemas/agent";
import {
  InboxDecisionResponseSchema,
  InboxInvitationSchema,
  InboxResponseSchema,
  inboxApproveUrl,
  inboxRejectUrl,
  inboxUrl,
  type InboxInvitationDto,
  type InboxState,
} from "@/schemas/inbox";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { clockTime, firstName, persons } from "@/lib/format";

const ICONS = {
  inbox: <><path d="M4 13.5 6.5 5h11l2.5 8.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  check: <><path d="m5 12.5 4.5 4.5L19 7.5" /></>,
  checkCircle: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  x: <><path d="m6 6 12 12M18 6 6 18" /></>,
  slash: <><circle cx="12" cy="12" r="8.5" /><path d="m6 6 12 12" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.66 0l2.83-2.83a4 4 0 0 0-5.66-5.66L11.5 6.8" /><path d="M14 10a4 4 0 0 0-5.66 0l-2.83 2.83a4 4 0 0 0 5.66 5.66l1.33-1.3" /></>,
  retry: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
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

type Tone = "warning" | "success" | "danger" | "neutral" | "info" | "outline";

const TONE_CLASS: Record<Tone, string> = {
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-surface-subtle text-text",
  info: "bg-info-soft text-info",
  outline: "border border-border-control text-text",
};

interface StateBadge {
  label: string;
  short: string;
  tone: Tone;
  icon: React.ReactNode;
}

const STATES: Record<InboxState, StateBadge> = {
  received: { label: "Received", short: "Received", tone: "info", icon: ICONS.inbox },
  needs_approval: { label: "Needs approval", short: "Needs approval", tone: "warning", icon: ICONS.clock },
  accepted: { label: "Accepted", short: "Accepted", tone: "success", icon: ICONS.check },
  rejected: { label: "Rejected", short: "Rejected", tone: "outline", icon: ICONS.x },
  invalid: { label: "Needs review", short: "Needs review", tone: "danger", icon: ICONS.alert },
  cancelled: { label: "Cancelled", short: "Cancelled", tone: "outline", icon: ICONS.x },
  ignored: { label: "Ignored, automatic reply", short: "Ignored", tone: "outline", icon: ICONS.slash },
};

const FILTERS = [
  { value: "all", label: "All" },
  { value: "needs_approval", label: "Needs approval" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short" });
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" });

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Today shows the clock time, the last week the weekday, older rows the day and month. */
function rowWhen(ms: number): string {
  const date = new Date(ms);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days === 0) return clockTime(ms);
  if (days > 0 && days <= 2) return WEEKDAY.format(date);
  return `${date.getDate()} ${MONTH.format(date)}`;
}

function fullDay(ms: number): string {
  const date = new Date(ms);
  return `${WEEKDAY.format(date)} ${date.getDate()} ${MONTH.format(date)} ${date.getFullYear()}`;
}

function shortDay(ms: number): string {
  const date = new Date(ms);
  return `${WEEKDAY.format(date)} ${date.getDate()} ${MONTH.format(date)}`;
}

/** "today" for the current day, the short day otherwise; used in the toast and join copy. */
function dayWord(ms: number): string {
  return startOfDay(new Date(ms)) === startOfDay(new Date()) ? "today" : shortDay(ms);
}

/** The same phrase as a prepositional date: "today" or "on Wed 9 Dec". */
function dayPhrase(ms: number): string {
  return startOfDay(new Date(ms)) === startOfDay(new Date()) ? "today" : `on ${shortDay(ms)}`;
}

function zoneLabel(timezone: string | null): string {
  if (!timezone) return "";
  return timezone === "UTC" || timezone === "Etc/UTC" ? "GMT" : timezone;
}

function whenLabel(row: InboxInvitationDto): string {
  if (row.startsAtUtc === null) return "No date found";
  const start = row.startsAtUtc;
  const end = row.endsAtUtc;
  const clock = end === null ? clockTime(start) : `${clockTime(start)}-${clockTime(end)}`;
  return `${fullDay(start)}, ${clock} ${zoneLabel(row.timezone)}`.trim();
}

function calendarLabel(row: InboxInvitationDto): string {
  if (!row.calendarUid) return "Not in the calendar invitation";
  const uid = row.calendarUid.split("@")[0] ?? row.calendarUid;
  const short = uid.length > 12 ? `${uid.slice(0, 4)}…${uid.slice(-4)}` : uid;
  return `${short} · sequence ${row.sequence ?? 0}`;
}

function stateBadge(state: InboxState, short = false): StateBadge {
  const badge = STATES[state] ?? STATES.received;
  return short ? { ...badge, label: badge.short } : badge;
}

function Badge({ tone, icon, children }: { tone: Tone; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-caption font-medium",
        TONE_CLASS[tone],
      )}
    >
      {icon && <Icon shape={icon} className="size-3.5" />}
      {children}
    </span>
  );
}

function InfoAlert({
  tone,
  title,
  body,
}: {
  tone: "info" | "success" | "warning" | "danger";
  title: string;
  body?: string;
}) {
  const icon = tone === "danger" || tone === "warning" ? ICONS.alert : tone === "success" ? ICONS.checkCircle : ICONS.info;
  const classes =
    tone === "danger"
      ? "bg-danger-soft text-danger"
      : tone === "warning"
        ? "bg-warning-soft text-warning"
        : tone === "success"
          ? "bg-success-soft text-success"
          : "bg-info-soft text-info";
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] px-4 py-3 text-sm leading-snug", classes)}
    >
      <Icon shape={icon} className="mt-0.5" />
      <p className="font-semibold">{title}</p>
      {body && <p className="col-start-2">{body}</p>}
    </div>
  );
}

function FieldLabel({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <span id={id} className="text-sm font-medium leading-snug">
      {children}
    </span>
  );
}

function FilterChip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center rounded-full border px-3 text-sm transition-colors md:min-h-9",
        pressed ? "border-transparent bg-action text-action-text" : "border-border-control text-text hover:bg-surface-subtle",
      )}
    >
      {label}
    </button>
  );
}

function InvitationRow({
  row,
  selected,
  onSelect,
}: {
  row: InboxInvitationDto;
  selected: boolean;
  onSelect: () => void;
}) {
  const badge = stateBadge(row.state);
  return (
    <li className={cn("relative", selected && "bg-surface-selected")}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-4 text-left transition-colors hover:bg-surface-sunken md:px-5"
      >
        {row.state === "needs_approval" && (
          <span aria-hidden="true" className="absolute left-1.5 top-[22px] size-1.5 rounded-full bg-text" />
        )}
        <span className="min-w-0 font-semibold break-words">{row.fromName}</span>
        <span className="justify-self-end self-start font-mono text-caption text-text-muted">{rowWhen(row.receivedAt)}</span>
        <span className="col-span-2 truncate text-sm text-text-muted">{row.subject}</span>
        <span className="col-span-2 flex flex-wrap gap-1 pt-0.5">
          <Badge tone={badge.tone} icon={badge.icon}>{badge.label}</Badge>
          {(row.state === "needs_approval" || row.state === "received") && row.newOrganizer && !row.external && (
            <Badge tone="outline">New organizer</Badge>
          )}
          {row.external && <Badge tone="outline">External</Badge>}
        </span>
      </button>
    </li>
  );
}

function ParsedEvent({ row }: { row: InboxInvitationDto }) {
  return (
    <dl className="grid gap-4 text-sm md:grid-cols-2">
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">Event</dt>
        <dd className="break-words">{row.title}</dd>
      </div>
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">When</dt>
        <dd className="break-words">{whenLabel(row)}</dd>
      </div>
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">Meet link</dt>
        <dd className="font-mono break-all">{row.meetUrl ? row.meetUrl.replace("https://", "") : "No link found"}</dd>
      </div>
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">Organizer</dt>
        <dd className="break-all">
          {row.organizerEmail ?? "No organizer named"}
        </dd>
      </div>
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">Guests</dt>
        <dd>{row.recipientCount === 0 ? "No guests found" : `${persons(row.recipientCount)}, including your agent`}</dd>
      </div>
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">Calendar ID</dt>
        <dd className="font-mono break-all">{calendarLabel(row)}</dd>
      </div>
    </dl>
  );
}

function ParsedLinks({ row }: { row: InboxInvitationDto }) {
  return (
    <dl className="grid gap-4 text-sm md:grid-cols-2">
      {row.meetLinks.map((link, index) => (
        <div key={link} className="grid gap-1">
          <dt className="font-mono text-caption uppercase tracking-label text-text-muted">Link {index + 1}</dt>
          <dd className="font-mono break-all">{link.replace("https://", "")}</dd>
        </div>
      ))}
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">From</dt>
        <dd className="break-all">{row.fromAddress || "Unknown sender"}</dd>
      </div>
      <div className="grid gap-1">
        <dt className="font-mono text-caption uppercase tracking-label text-text-muted">Received</dt>
        <dd>{`${shortDay(row.receivedAt)}, ${clockTime(row.receivedAt)}`}</dd>
      </div>
    </dl>
  );
}

function Detail({
  row,
  agent,
  onDecided,
}: {
  row: InboxInvitationDto;
  agent: AgentDto | null;
  onDecided: (next: InboxInvitationDto, conflict?: boolean) => void;
}) {
  const badge = stateBadge(row.state);
  const needsDecision = row.state === "needs_approval" || row.state === "received";
  const holdReason = row.issue;
  const listLabel =
    row.recipientCount > 0
      ? `${firstName(row.fromAddress)}'s approved list (${row.recipientCount})`
      : "No approved list yet";
  const [workspaceId, setWorkspaceId] = React.useState(agent?.defaultWorkspaceId ?? "");
  const [future, setFuture] = React.useState(false);
  const [pending, setPending] = React.useState<null | "approve" | "reject" | "future">(null);
  const [failure, setFailure] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const recapRevision = String(row.recipientListRevision);
  const workspaceLabelId = React.useId();
  const recapLabelId = React.useId();

  React.useEffect(() => {
    setWorkspaceId(agent?.defaultWorkspaceId ?? "");
  }, [agent?.defaultWorkspaceId]);

  React.useEffect(() => {
    setFuture(false);
    setFailure(null);
  }, [row.id]);

  const workspaceItems =
    agent?.defaultWorkspaceId && agent.defaultWorkspaceName
      ? [{ value: agent.defaultWorkspaceId, label: agent.defaultWorkspaceName }]
      : [];

  async function approve(): Promise<void> {
    if (!workspaceId) {
      setFailure("Choose a workspace before you approve this invitation.");
      return;
    }
    setPending("approve");
    setFailure(null);
    try {
      const response = await apiFetch(inboxApproveUrl(row.id), {
        method: "POST",
        body: JSON.stringify({ workspaceId, recipientListRevision: row.recipientListRevision }),
      });
      const parsed = InboxDecisionResponseSchema.parse(await response.json());
      onDecided(parsed.invitation);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 409) {
        const current = InboxInvitationSchema.safeParse(error.fields.current);
        if (current.success) onDecided(current.data, true);
      }
      setFailure(error instanceof ApiClientError ? error.message : "The invitation could not be approved.");
    } finally {
      setPending(null);
    }
  }

  async function reject(): Promise<void> {
    setPending("reject");
    setFailure(null);
    try {
      const response = await apiFetch(inboxRejectUrl(row.id), { method: "POST", body: "{}" });
      const parsed = InboxDecisionResponseSchema.parse(await response.json());
      onDecided(parsed.invitation);
    } catch (error) {
      setFailure(error instanceof ApiClientError ? error.message : "The invitation could not be rejected.");
    } finally {
      setPending(null);
    }
  }

  async function approveFuture(next: boolean): Promise<void> {
    if (!row.organizerEmail) return;
    setPending("future");
    setFailure(null);
    try {
      const response = await apiFetch("/api/agent", {
        method: "PATCH",
        body: JSON.stringify({ organizerPolicy: { organizerEmail: row.organizerEmail, mode: next ? "auto" : "ask" } }),
      });
      AgentResponseSchema.parse(await response.json());
      setFuture(next);
      setToast(next ? `${firstName(row.organizerEmail)} is approved for future invitations.` : "Future invitations will ask you again.");
    } catch (error) {
      setFailure(error instanceof ApiClientError ? error.message : "The organizer policy was not saved.");
    } finally {
      setPending(null);
    }
  }

  return (
    <section
      aria-label="Invitation detail"
      className="grid content-start gap-5 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-6"
    >
      <div className="grid gap-2">
        <p className="flex flex-wrap gap-1">
          <Badge tone={badge.tone} icon={badge.icon}>{badge.label}</Badge>
          {(row.state === "needs_approval" || row.state === "received") && row.newOrganizer && !row.external && (
            <Badge tone="outline">New organizer</Badge>
          )}
        </p>
        <h2 id="invitation-title" className="font-heading text-h2 font-normal leading-heading text-text">
          {row.changeProposal ? "Proposed change to invitation" : row.state === "needs_approval" || row.state === "received" ? `${row.fromName} invited your agent` : row.title}
        </h2>
      </div>

      {row.state === "accepted" && row.approvedAt !== null && row.startsAtUtc !== null && (
        <InfoAlert
          tone="success"
          title={`Approved by you at ${clockTime(row.approvedAt)}.`}
          body={`Your agent joins at ${clockTime(row.startsAtUtc)} ${zoneLabel(row.timezone)} ${dayPhrase(row.startsAtUtc)} in ${row.workspaceName ?? "the workspace"}. The recap goes to ${firstName(row.fromAddress)}'s approved list, version ${row.recipientListRevision}.`}
        />
      )}
      {row.state === "accepted" && row.approvedAt !== null && row.startsAtUtc === null && (
        <InfoAlert tone="success" title={`Approved by you at ${clockTime(row.approvedAt)}.`} body="This invitation has no start time the agent can schedule." />
      )}
      {row.state === "accepted" && row.approvedAt === null && <InfoAlert tone="success" title="This invitation is approved." />}
      {row.state === "invalid" && (
        <InfoAlert tone="danger" title="Your agent will not join this invitation." body={holdReason ?? undefined} />
      )}
      {row.state === "rejected" && <InfoAlert tone="info" title="You rejected this invitation." body={row.changeProposal ? "The existing schedule was not changed." : "Your agent will not join it and nothing was scheduled."} />}
      {row.state === "cancelled" && <InfoAlert tone="warning" title="The organizer cancelled this meeting." body="Nothing is scheduled for this invitation." />}
      {row.state === "ignored" && <InfoAlert tone="info" title="This is not an invitation." body={holdReason ?? undefined} />}
      {(row.state === "needs_approval" || row.state === "received") && holdReason && (
        <InfoAlert tone="warning" title="A person has to check this invitation." body={holdReason} />
      )}
      {(row.state === "needs_approval" || row.state === "received") && !holdReason && (
        <InfoAlert
          tone="info"
          title="Approving schedules the agent. It still needs the host to admit it, and consent before it records."
        />
      )}

      {row.state === "invalid" ? <ParsedLinks row={row} /> : <ParsedEvent row={row} />}

      {needsDecision && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <FieldLabel id={workspaceLabelId}>Workspace</FieldLabel>
              {workspaceItems.length > 0 ? (
                <Select
                  value={workspaceId}
                  items={workspaceItems}
                  onValueChange={setWorkspaceId}
                  labelId={workspaceLabelId}
                />
              ) : (
                <span className="flex min-h-11 w-full items-center justify-between rounded-[var(--radius-md)] border border-border-control bg-surface-subtle px-4 text-sm text-text-muted">
                  No workspace yet
                </span>
              )}
            </div>
            <div className="grid gap-2">
              <FieldLabel id={recapLabelId}>Send the recap to</FieldLabel>
              <Select
                value={recapRevision}
                items={[{ value: recapRevision, label: listLabel }]}
                onValueChange={() => { /* The invitation supplies the only reviewed list. */ }}
                labelId={recapLabelId}
              />
            </div>
          </div>

          {!row.changeProposal && <div className="flex min-h-11 items-center justify-between gap-4">
            <span className="text-sm font-medium leading-snug">
              Approve future invitations from {row.fromName}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={future}
              aria-label={`Approve future invitations from ${row.fromName}`}
              disabled={!row.organizerEmail || pending === "future"}
              onClick={() => void approveFuture(!future)}
              className="relative h-11 w-[46px] shrink-0 rounded-full p-0 disabled:opacity-50"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 top-1/2 h-7 -translate-y-1/2 rounded-full transition-colors",
                  future ? "bg-action" : "bg-border-control",
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "absolute left-[3px] top-1/2 size-[22px] -translate-y-1/2 rounded-full bg-surface-raised shadow-xs transition-transform",
                  future && "translate-x-[18px]",
                )}
              />
            </button>
          </div>}

          {failure && <InfoAlert tone="danger" title="The invitation was not changed." body={failure} />}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" className="rounded-full px-5" onClick={() => void approve()} disabled={pending !== null} aria-busy={pending === "approve" || undefined}>
              <Icon shape={ICONS.check} />
              {pending === "approve" ? "Approving" : row.changeProposal ? "Accept change" : "Approve and schedule"}
            </Button>
            <Button type="button" variant="ghost" className="rounded-full px-5" onClick={() => void reject()} disabled={pending !== null} aria-busy={pending === "reject" || undefined}>
              {pending === "reject" ? "Rejecting" : "Reject"}
            </Button>
          </div>
        </>
      )}

      {row.state === "accepted" && (
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/app/scheduled"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-action px-5 text-sm font-semibold text-action-text no-underline shadow-[var(--shadow-key)] hover:bg-action-hover"
          >
            Open in Scheduled
            <Icon shape={ICONS.arrow} />
          </a>
          <a
            href="/app/scheduled"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-control px-5 text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
          >
            Cancel this meeting
          </a>
        </div>
      )}

      {row.state === "invalid" && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" className="rounded-full px-5" onClick={() => void reject()} disabled={pending !== null} aria-busy={pending === "reject" || undefined}>
            {pending === "reject" ? "Rejecting" : "Reject"}
          </Button>
          <a
            href="/app?join=1"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-control px-5 text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
          >
            <Icon shape={ICONS.link} />
            Paste the right link yourself
          </a>
        </div>
      )}

      {failure && !needsDecision && <InfoAlert tone="danger" title="The invitation was not changed." body={failure} />}
      {toast && (
        <p role="status" className="text-sm text-text-muted">
          {toast}
        </p>
      )}
    </section>
  );
}

type PageState =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; rows: InboxInvitationDto[]; nextCursor: string | null };

function InboxPage() {
  const [view, setView] = React.useState<PageState>({ kind: "loading" });
  const [ready, setReady] = React.useState(false);
  const [agent, setAgent] = React.useState<AgentDto | null>(null);
  const [filter, setFilter] = React.useState<Filter>("all");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const loadId = React.useRef(0);

  React.useEffect(() => {
    setReady(true);
  }, []);

  const load = React.useCallback(async () => {
    const id = ++loadId.current;
    setView({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/inbox"));
      return;
    }
    if (session.status !== "signed-in") return;
    try {
      const [inboxResponse, agentResponse] = await Promise.all([
        apiFetch(inboxUrl()),
        apiFetch("/api/agent").catch(() => null),
      ]);
      const parsed = InboxResponseSchema.parse(await inboxResponse.json());
      let nextAgent: AgentDto | null = null;
      if (agentResponse && agentResponse.ok) {
        try {
          nextAgent = AgentResponseSchema.parse(await agentResponse.json()).agent;
        } catch {
          nextAgent = null;
        }
      }
      if (id !== loadId.current) return;
      setAgent(nextAgent);
      setView({ kind: "ready", rows: parsed.rows, nextCursor: parsed.nextCursor });
    } catch (error) {
      if (id !== loadId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        location.replace(signInUrl("/app/inbox"));
        return;
      }
      const failure = error instanceof ApiClientError ? error : null;
      setView({
        kind: "error",
        message: failure?.message ?? "Unable to load invitations.",
        requestId: failure?.requestId ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!ready) return;
    void load();
  }, [ready, load]);

  React.useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  const rows = view.kind === "ready" ? view.rows : [];
  const visible = filter === "needs_approval" ? rows.filter((row) => row.state === "needs_approval") : rows;
  const selected = visible.find((row) => row.id === selectedId) ?? visible[0] ?? null;

  const islandState =
    view.kind === "loading"
      ? "loading"
      : view.kind === "error"
        ? "error"
        : rows.length === 0
          ? "empty"
          : selected?.state === "accepted"
            ? "accepted"
            : selected?.state === "invalid"
              ? "invalid"
              : "default";

  function onDecided(next: InboxInvitationDto, conflict = false): void {
    setView((current) =>
      current.kind === "ready"
        ? { ...current, rows: selected?.changeProposal && selected.id !== next.id
            ? [next, ...current.rows.filter(row => row.id !== selected.id && row.id !== next.id)]
            : current.rows.map((row) => (row.id === next.id ? next : row)) }
        : current,
    );
    setSelectedId(next.id);
    if (conflict) {
      if (filter === "needs_approval" && next.state !== "needs_approval") setFilter("all");
      return;
    }
    if (next.state === "accepted" && next.startsAtUtc !== null) {
      setToast(`Scheduled for ${dayWord(next.startsAtUtc)} at ${clockTime(next.startsAtUtc)}.`);
    } else if (next.state === "rejected") {
      setToast("Invitation rejected. Nothing was scheduled.");
    }
  }

  async function copyAddress(): Promise<void> {
    const address = agent?.address ?? "";
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      // The address stays visible on the page, so a blocked clipboard is not a failure of the task.
    }
    setToast("Address copied.");
  }

  return (
    <div data-testid="inbox-island" data-state={islandState} data-ready={ready ? "true" : undefined} className="grid gap-6">
      <header className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-2">
            <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Inbox</h1>
            {islandState === "empty" ? (
              <p className="max-w-[62ch] text-base leading-relaxed text-text-muted">Invitations to your agent appear here.</p>
            ) : islandState === "default" || islandState === "accepted" || islandState === "invalid" ? (
              <p className="max-w-[62ch] text-base leading-relaxed text-text-muted">
                Invitations sent to <span className="font-mono break-all">{agent?.address ?? "your agent"}</span>. Nothing is scheduled until you approve it.
              </p>
            ) : null}
          </div>
        </div>
      </header>

      {islandState === "loading" && <LoadingState />}

      {view.kind === "error" && <ErrorState message={view.message} requestId={view.requestId} onRetry={() => void load()} />}

      {view.kind === "ready" && islandState === "empty" && <EmptyState address={agent?.address ?? "your agent"} onCopy={() => void copyAddress()} />}

      {view.kind === "ready" && islandState !== "empty" && (
        <div className="grid gap-6 wide:grid-cols-[380px_minmax(0,1fr)] wide:items-start">
          <section aria-label="Invitations" className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
            <header className="flex flex-wrap items-center justify-between gap-4 px-4 pb-2 pt-5 md:px-5">
              <h2 className="text-base font-semibold">Invitations</h2>
              <div role="group" aria-label="Filter invitations" className="flex flex-wrap items-center gap-2">
                {FILTERS.map((item) => (
                  <FilterChip key={item.value} label={item.label} pressed={filter === item.value} onClick={() => setFilter(item.value)} />
                ))}
              </div>
            </header>
            {visible.length === 0 ? (
              <p className="px-4 pb-5 pt-2 text-sm text-text-muted md:px-5">
                No invitations need approval. Every invitation here has a decision.
              </p>
            ) : (
              <ul className="grid pb-2">
                {visible.map((row) => (
                  <InvitationRow key={row.id} row={row} selected={selected?.id === row.id} onSelect={() => setSelectedId(row.id)} />
                ))}
              </ul>
            )}
          </section>

          {selected && <Detail row={selected} agent={agent} onDecided={onDecided} />}
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-4 bottom-[calc(var(--size-dock)+var(--space-6))] z-[60] grid justify-items-center md:inset-x-auto md:bottom-8 md:right-8 md:justify-items-end">
        {toast && (
          <div
            data-testid="inbox-toast"
            role="status"
            className="pointer-events-auto flex w-[min(100%,420px)] flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-action px-4 py-3 text-sm text-action-text shadow-[var(--shadow-lg)]"
          >
            <span className="min-w-0 flex-1">{toast}</span>
            {islandState === "accepted" && (
              <a
                href="/app/scheduled"
                className="inline-flex min-h-9 items-center justify-center rounded-full border border-border-control px-4 text-sm font-semibold text-action-text no-underline hover:bg-action-hover"
              >
                View
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="grid gap-4">
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <svg viewBox="0 0 24 24" fill="none" className="size-4 animate-spin" aria-hidden="true">
          <path d="M12 3a9 9 0 1 0 9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        Loading invitations…
      </p>
      <div className="grid gap-6 wide:grid-cols-[380px_minmax(0,1fr)] wide:items-start" aria-hidden="true">
        <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
          <ul className="grid">
            {[0, 1, 2, 3, 4].map((index) => (
              <li key={index} className="flex items-start gap-3 px-5 py-4">
                <Skeleton className="size-10 shrink-0 rounded-[var(--radius-sm)]" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-3 w-[70%]" />
                  <Skeleton className="h-3 w-[40%]" />
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-6 shadow-xs">
          <Skeleton className="h-7 w-[60%] rounded-[var(--radius-sm)]" />
          <Skeleton className="h-24 rounded-[var(--radius-md)]" />
          <Skeleton className="h-24 rounded-[var(--radius-md)]" />
        </div>
      </div>
    </div>
  );
}

function InboxIcon() {
  return (
    <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle">
      <Icon shape={ICONS.inbox} className="size-7" />
    </div>
  );
}

function EmptyState({ address, onCopy }: { address: string; onCopy: () => void }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
        <InboxIcon />
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">No invitations</h2>
        <p className="max-w-[48ch] text-text-muted">
          Add <span className="font-mono break-all">{address}</span> as a guest to a calendar event, or forward an invitation to it. It appears here for your approval.
        </p>
        <Button type="button" className="rounded-full px-5" onClick={onCopy}>
          <Icon shape={ICONS.copy} />
          Copy address
        </Button>
      </div>
    </div>
  );
}

function ErrorState({ message, requestId, onRetry }: { message: string; requestId: string | null; onRetry: () => void }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-16">
        <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle">
          <Icon shape={ICONS.retry} className="size-7" />
        </div>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load invitations.</h2>
        <p className="max-w-[48ch] text-text-muted">
          Check your connection and try again. Invitations that arrive meanwhile wait for you; nothing is approved without you.
        </p>
        <Button type="button" variant="outline" className="rounded-full px-5" onClick={onRetry}>
          <Icon shape={ICONS.retry} />
          Try again
        </Button>
        {requestId && (
          <p className="font-mono text-meta text-text-muted">
            Request ID <span className="font-mono">{requestId}</span>
          </p>
        )}
        <span className="sr-only">{message}</span>
      </div>
    </div>
  );
}

/** The island root, behind its own ErrorBoundary so a failed render cannot take the shell down. */
function InboxIsland() {
  return (
    <ErrorBoundary component="InboxPage">
      <InboxPage />
    </ErrorBoundary>
  );
}

export { InboxIsland };
