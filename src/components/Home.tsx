"use client";

import * as React from "react";
import { cn } from "cn";
import { AgentResponseSchema, type AgentDto } from "@/schemas/agent";
import { HomeSchema, type HomeAction, type HomeData, type HomeMeeting, type HomeOccurrence } from "@/schemas/home";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { JoinDialog } from "@/components/JoinDialog";
import { ReceiptStub } from "@/components/ReceiptStub";
import { apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { clockTime, count, duration, firstName, greeting, relativeTime, shortDay, weekdayDate } from "@/lib/format";

function openJoin(): void {
  window.dispatchEvent(new CustomEvent("meetscript:join"));
}

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: HomeData; agent: AgentDto | null };

const ICONS = {
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  processing: <><path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 8 5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 5-8 8.5s8 4.5 8 8.5" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7 7.5 6 7.5-6" /></>,
  notes: <><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 8.5h8M8 12h8M8 15.5h5" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  offline: <><path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" /></>,
  inbox: <><path d="M4 13.5 6.5 5h11l2.5 8.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

function Eyebrow({ children, dot = false, strong = false }: { children: React.ReactNode; dot?: boolean; strong?: boolean }) {
  return (
    <p className="inline-flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-caption uppercase tracking-eyebrow text-text-muted">
      {dot && <span aria-hidden="true" className="size-2 rounded-full bg-brand" />}
      {strong ? <strong className="font-medium text-text">{children}</strong> : children}
    </p>
  );
}

function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <Card className={cn("gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0", className)}>{children}</Card>;
}

function PanelHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5 md:px-6 md:pt-6">
      <h2 className="text-base font-semibold leading-snug text-text">{title}</h2>
      {children}
    </div>
  );
}

function ArrowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="inline-flex min-h-11 items-center gap-2 font-medium text-text no-underline">
      {children}
      <Icon shape={ICONS.arrow} className="size-5" />
    </a>
  );
}

const STATUS: Record<string, { label: string; tone: string; shape: React.ReactNode }> = {
  ready: { label: "Minutes ready", tone: "bg-success-soft text-success", shape: ICONS.check },
  partial: { label: "Partial", tone: "bg-warning-soft text-warning", shape: ICONS.alert },
  processing: { label: "Processing", tone: "bg-info-soft text-info", shape: ICONS.processing },
  waiting: { label: "Waiting for admission", tone: "bg-info-soft text-info", shape: ICONS.lock },
  joining: { label: "Joining the meeting", tone: "bg-info-soft text-info", shape: ICONS.processing },
  recording: { label: "Recording", tone: "bg-accent-subtle text-text", shape: null },
  stopping: { label: "Stopping capture", tone: "bg-info-soft text-info", shape: ICONS.processing },
  auth_required: { label: "Authentication required", tone: "bg-danger-soft text-danger", shape: ICONS.lock },
  failed: { label: "Failed", tone: "bg-danger-soft text-danger", shape: ICONS.alert },
};

/** The states where the agent is in, or entering, a room: the continue card calls that a live capture. */
const LIVE_STATUSES = new Set(["joining", "waiting", "recording", "stopping"]);

function StatusBadge({ status }: { status: string }) {
  const badge = STATUS[status] ?? { label: "Scheduled", tone: "bg-surface-subtle text-text", shape: ICONS.calendar };
  return (
    <span className={cn("inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-caption font-medium", badge.tone)}>
      {status === "recording" ? <span aria-hidden="true" className="size-2 rounded-full bg-brand" /> : <Icon shape={badge.shape} className="size-3.5" />}
      {badge.label}
    </span>
  );
}

function AccessLabel({ access }: { access: string | null }) {
  if (!access) return null;
  return <span>{access === "workspace" ? "Workspace" : "Private"}</span>;
}

function CopyAddress({ address, label = "Copy address" }: { address: string; label?: string }) {
  const [message, setMessage] = React.useState("");
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
      setMessage("Address copied.");
    } catch {
      setMessage("Select the address and copy it.");
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button type="button" variant="ghost" onClick={copy} className="min-h-11 gap-1 rounded-full px-2 text-sm">
        <Icon shape={ICONS.copy} className="size-4" />
        {label}
      </Button>
      <span role="status" className="sr-only">
        {message}
      </span>
    </span>
  );
}

function AgentCard({ agent, next }: { agent: AgentDto | null; next: HomeOccurrence | null | undefined }) {
  return (
    <Panel>
      <PanelHead title="Your agent" />
      <div className="grid gap-3 px-5 pb-5 pt-4 md:px-6">
        {agent ? (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <span className="inline-flex min-h-6 items-center gap-1 rounded-full bg-success-soft px-2 text-caption font-medium text-success">
                <Icon shape={ICONS.check} className="size-3.5" />
                Ready
              </span>
              <span className="text-sm text-text-muted">Joins as &quot;{agent.displayName}&quot;</span>
            </p>
            <p className="rounded-[var(--radius-md)] border border-border bg-surface-sunken px-4 py-3 font-mono text-sm text-text [overflow-wrap:anywhere]">
              {agent.address}
            </p>
            <div className="flex justify-end">
              <CopyAddress address={agent.address} />
            </div>
          </>
        ) : (
          <p className="text-sm text-text-muted">
            No agent yet. <a href="/app/agent" className="text-link underline">Set it up</a> so it can attend your meetings.
          </p>
        )}
        {next && (
          <dl className="grid gap-3 text-sm">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
              <dt className="text-text-muted">Next meeting</dt>
              <dd className="text-right font-medium text-text">{nextLabel(next)}</dd>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
              <dt className="text-text-muted">Title</dt>
              <dd className="text-right font-medium text-text [overflow-wrap:anywhere]">{next.title}</dd>
            </div>
          </dl>
        )}
      </div>
      <div className="border-t border-border px-5 py-2 md:px-6">
        <ArrowLink href="/app/scheduled">See the schedule</ArrowLink>
      </div>
    </Panel>
  );
}

function nextLabel(next: HomeOccurrence): string {
  const start = new Date(next.startsAt);
  const today = new Date();
  const sameDay = start.getFullYear() === today.getFullYear() && start.getMonth() === today.getMonth() && start.getDate() === today.getDate();
  return sameDay ? `Today, ${clockTime(next.startsAt)}` : `${shortDay(next.startsAt)}, ${clockTime(next.startsAt)}`;
}

function ApprovalsCard({ invitations }: { invitations: NonNullable<HomeData["pendingInvitations"]> }) {
  return (
    <Panel>
      <PanelHead title="Needs your approval">
        {invitations.length > 0 && (
          <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-action px-1.5 font-mono text-caption text-action-text">
            {invitations.length}
          </span>
        )}
      </PanelHead>
      <div className="px-5 pb-4 pt-2 md:px-6">
        {invitations.length === 0 ? (
          <p className="text-sm text-text-muted">Nothing needs your approval.</p>
        ) : (
          <ul className="grid">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-t border-border py-3 first:border-t-0 first:pt-1">
                <span className="font-semibold text-text [overflow-wrap:anywhere]">{invitation.fromName}</span>
                <span className="font-mono text-caption text-text-muted">{relativeTime(invitation.receivedAt)}</span>
                <span className="col-span-2 text-sm text-text-muted [overflow-wrap:anywhere]">{invitation.summary}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t border-border px-5 py-2 md:px-6">
        <ArrowLink href="/app/inbox">Review in Inbox</ArrowLink>
      </div>
    </Panel>
  );
}

function ActionsCard({ actions }: { actions: HomeAction[] }) {
  return (
    <Panel>
      <PanelHead title="Open actions" />
      <div className="px-5 pb-2 pt-2 md:px-6">
        {actions.length === 0 ? (
          <p className="py-2 text-sm text-text-muted">Actions found in minutes appear here with their source.</p>
        ) : (
          <ul className="grid">
            {actions.map((action) => (
              <li key={action.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-t border-border py-3 first:border-t-0 first:pt-1">
                <div className="grid gap-1">
                  <a href="/app/actions" className="font-medium text-text no-underline [overflow-wrap:anywhere] hover:underline">
                    {action.title}
                  </a>
                  <span className="text-sm text-text-muted">
                    {action.ownerName ?? "Unassigned"} · {action.dueAt ? shortDay(action.dueAt) : "No due date"}
                  </span>
                </div>
                {action.seconds > 0 && (
                  <ReceiptStub seconds={action.seconds} href={`/app/meetings/${action.meetingId}?tab=transcript&t=${action.seconds}`} label="the meeting" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t border-border px-5 py-2 md:px-6">
        <ArrowLink href="/app/actions">All actions</ArrowLink>
      </div>
    </Panel>
  );
}

function RecentMinutes({ meetings }: { meetings: HomeMeeting[] }) {
  return (
    <Panel>
      <PanelHead title="Recent minutes" />
      <ul className="mt-2 grid">
        {meetings.map((meeting) => (
          <li key={meeting.id} className="border-t border-border first:border-t-0">
            <a href={`/app/meetings/${meeting.id}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 px-5 py-4 text-text no-underline hover:bg-surface-sunken md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:px-6">
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-[var(--radius-sm)] bg-surface-subtle text-text">
                <Icon shape={ICONS.notes} />
              </span>
              <div className="grid min-w-0 gap-1">
                <span className="font-medium leading-snug [overflow-wrap:anywhere]">{meeting.title}</span>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted">
                  <span>{shortDay(meeting.occurredAt)}</span>
                  <span className="font-mono tabular-nums">· {meeting.durationSeconds ? duration(meeting.durationSeconds) : "Not recorded"}</span>
                  <span>· <AccessLabel access={meeting.access} /></span>
                </p>
              </div>
              <span className="col-span-2 md:col-span-1">
                <StatusBadge status={meeting.status} />
              </span>
            </a>
          </li>
        ))}
      </ul>
      <div className="border-t border-border px-5 py-2 md:px-6">
        <ArrowLink href="/app/meetings">All meetings</ArrowLink>
      </div>
    </Panel>
  );
}

function ContinueCard({ data }: { data: NonNullable<HomeData["continueCard"]> }) {
  const live = LIVE_STATUSES.has(data.status);
  return (
    <Panel className="shadow-sm">
      <div className="grid gap-4 p-5 md:p-8">
        <Eyebrow>{live ? "Live capture" : "Continue where you left off"}</Eyebrow>
        <div className="grid gap-2">
          <h2 className="font-heading text-h2 font-normal leading-heading text-text">
            <a href={`/app/meetings/${data.meetingId}`} className="text-inherit no-underline">
              {data.title}
            </a>
          </h2>
          <p className="flex flex-wrap items-center gap-2">
            <StatusBadge status={data.status} />
            <span className="font-mono text-meta text-text-muted">
              {shortDay(data.occurredAt)} · {clockTime(data.occurredAt)} · {data.durationSeconds ? duration(data.durationSeconds) : "Not recorded"}
              {data.access ? <> · <AccessLabel access={data.access} /></> : null}
            </span>
          </p>
        </div>
        <div className="grid gap-3 border-t border-border pt-4">
          {data.lines.map((line) => (
            <div key={`${line.seconds}-${line.kind}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 text-sm leading-snug">
              <span>
                <span className="font-mono text-caption uppercase tracking-label text-text-muted">{line.kind}</span>
                <br />
                {line.text}
              </span>
              <ReceiptStub
                seconds={line.seconds}
                href={`/app/meetings/${data.meetingId}?tab=transcript&t=${line.seconds}`}
                label={data.title}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button render={<a href={`/app/meetings/${data.meetingId}`} />} className="gap-2 rounded-full px-5">
            {live ? "Open the live meeting" : "Open the minutes"}
            <Icon shape={ICONS.arrow} className="size-5" />
          </Button>
          {!live && data.lines.length > 0 && (
            <ArrowLink href={`/app/chat?meeting=${data.meetingId}`}>Ask about this meeting</ArrowLink>
          )}
        </div>
      </div>
    </Panel>
  );
}

function UsageLine({ usage }: { usage: NonNullable<HomeData["usage"]> }) {
  return (
    <p className="font-mono text-meta text-text-muted min-[1200px]:col-span-2">
      Operational limits: {count(usage.capturedSeconds / 60)} of {count(usage.limitSeconds / 60)} minutes used this month · one
      recording at a time · <a href="/app/settings/usage" className="underline decoration-border-control underline-offset-4">Usage</a>
    </p>
  );
}

function HomeDefault({ data, agent, email }: { data: HomeData; agent: AgentDto | null; email: string }) {
  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <Eyebrow dot strong>{weekdayDate()}</Eyebrow>
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">
          {greeting()}, {firstName(email)}.
        </h1>
        <p className="grid gap-1 text-sm text-text-muted md:flex md:flex-wrap md:gap-x-6 md:gap-y-2">
          <span>
            <b className="font-semibold text-text">{data.pendingInvitations?.length ?? 0}</b> invitations need your approval
          </span>
          <span>
            <b className="font-semibold text-text">{data.recentMeetings?.length ?? 0}</b> recent meetings
          </span>
          <span>
            <b className="font-semibold text-text">{data.openActions?.length ?? 0}</b> open actions
          </span>
        </p>
      </header>
      <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] min-[1200px]:items-start">
        <div className="grid gap-6">
          {data.continueCard && <ContinueCard data={data.continueCard} />}
          <RecentMinutes meetings={data.recentMeetings ?? []} />
        </div>
        <div className="grid gap-6">
          <AgentCard agent={agent} next={data.nextOccurrence} />
          <ApprovalsCard invitations={data.pendingInvitations ?? []} />
          <ActionsCard actions={data.openActions ?? []} />
        </div>
        {data.usage && (
          <div className="min-[1200px]:col-span-2">
            <UsageLine usage={data.usage} />
          </div>
        )}
      </div>
    </div>
  );
}

function HomeFirstRun({ agent, email }: { agent: AgentDto | null; email: string }) {
  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <Eyebrow dot>Welcome</Eyebrow>
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">
          Your agent is ready, {firstName(email)}.
        </h1>
        <p className="max-w-[62ch] text-base leading-relaxed text-text-muted">
          One step left: give it a meeting. Invite its address from your calendar, or paste a Google Meet link.
        </p>
      </header>

      <section aria-labelledby="agent-address" className="grid gap-5 rounded-[var(--radius-xl)] bg-band p-6 text-band-text md:p-8">
        <p className="inline-flex flex-wrap items-center gap-x-3 font-mono text-caption uppercase tracking-eyebrow text-band-muted">
          <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
          Your agent&apos;s address
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="agent-address" className="font-mono text-lead font-medium text-band-text [overflow-wrap:anywhere]">
            {agent?.address ?? "Set up your agent to see its address"}
          </h2>
          {agent && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void navigator.clipboard.writeText(agent.address).catch(() => undefined)}
              className="gap-1 rounded-full border-band-muted bg-transparent px-3 text-band-text hover:bg-band-text hover:text-band"
            >
              <Icon shape={ICONS.copy} className="size-4" />
              Copy address
            </Button>
          )}
        </div>
        <p className="text-base text-band-muted">It joins as &quot;{agent?.displayName ?? "MeetScript - recording"}&quot;, with camera and microphone off.</p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <Panel>
          <PanelHead title="Invite it from your calendar" />
          <div className="px-5 pb-5 pt-3 md:px-6">
            <ol className="grid gap-3 text-sm leading-snug text-text">
              <li className="flex items-start gap-3">
                <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full border border-border-control font-mono text-caption">1</span>
                Open an event in Google Calendar.
              </li>
              <li className="flex items-start gap-3">
                <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full border border-border-control font-mono text-caption">2</span>
                <span>
                  Add <span className="font-mono [overflow-wrap:anywhere]">{agent?.address ?? "your agent's address"}</span> as a guest.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full border border-border-control font-mono text-caption">3</span>
                Approve the invitation in your Inbox.
              </li>
            </ol>
          </div>
          <div className="border-t border-border px-5 py-2 md:px-6">
            <ArrowLink href="/app/inbox">Open the Inbox</ArrowLink>
          </div>
        </Panel>
        <Panel>
          <PanelHead title="Paste a Meet link" />
          <div className="px-5 pb-5 pt-3 md:px-6">
            <p className="max-w-[52ch] text-sm leading-snug text-text-muted">
              Send your agent to a meeting now, or pick a time. You confirm that participants know it records.
            </p>
          </div>
          <div className="border-t border-border px-5 py-2 md:px-6">
            <Button render={<a href="/app?join=1" onClick={(event: React.MouseEvent<HTMLAnchorElement>) => { event.preventDefault(); openJoin(); }} />} className="gap-2 rounded-full px-5">
              <Icon shape={ICONS.plus} className="size-5" />
              Join meeting
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function HomeEmpty({ agent }: { agent: AgentDto | null }) {
  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <Eyebrow dot strong>Your notebook</Eyebrow>
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Home</h1>
      </header>
      <Panel>
        <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
            <Icon shape={ICONS.notes} className="size-7" />
          </span>
          <h2 className="font-heading text-h2 font-normal leading-heading text-text">No meetings yet</h2>
          <p className="max-w-[48ch] text-text-muted">Your agent has not recorded anything yet. Invite it to a meeting, or paste a Google Meet link.</p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button render={<a href="/app?join=1" onClick={(event: React.MouseEvent<HTMLAnchorElement>) => { event.preventDefault(); openJoin(); }} />} className="gap-2 rounded-full px-5">
              <Icon shape={ICONS.plus} className="size-5" />
              Join meeting
            </Button>
            {agent && <CopyAddress address={agent.address} />}
          </div>
        </div>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel>
          <PanelHead title="Scheduled" />
          <div className="px-5 pb-5 pt-3 md:px-6">
            <p className="text-sm text-text-muted">Nothing scheduled. Approved invitations appear here with their time.</p>
          </div>
        </Panel>
        <Panel>
          <PanelHead title="Open actions" />
          <div className="px-5 pb-5 pt-3 md:px-6">
            <p className="text-sm text-text-muted">Actions found in minutes appear here with their source.</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function HomeLoading() {
  return (
    <div className="grid gap-6" data-ready="true">
      <h1 className="sr-only">Home</h1>
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
        Loading your notebook...
      </p>
      <div aria-hidden="true" className="grid gap-6">
        <div className="grid gap-3">
          <Skeleton className="h-7 w-2/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
        <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="grid gap-6">
            <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-7 w-3/5" />
              <Skeleton className="h-24 w-full" />
            </div>
            <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-16 w-full" />
            </div>
          </div>
          <div className="grid gap-6">
            <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-16 w-full" />
            </div>
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5">
                <Skeleton className="size-10 rounded-[var(--radius-sm)]" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-3 w-2/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function HomeError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <Eyebrow dot>Home</Eyebrow>
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Home</h1>
      </header>
      <Panel>
        <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
            <Icon shape={ICONS.offline} className="size-7" />
          </span>
          <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load your notebook.</h2>
          <p className="max-w-[52ch] text-text-muted" role="alert">
            {message || "Check your connection and try again. Your agent keeps its schedule while this page is offline."}
          </p>
          <Button type="button" variant="outline" onClick={onRetry} className="gap-2 rounded-full px-5">
            <Icon shape={ICONS.refresh} className="size-5" />
            Try again
          </Button>
        </div>
      </Panel>
    </div>
  );
}

const screenState = (state: State): string => {
  if (state.kind === "loading") return "loading";
  if (state.kind === "error") return "error";
  const data = state.data;
  const hasData = Boolean(data.continueCard || data.recentMeetings?.length || data.openActions?.length || data.nextOccurrence || data.pendingInvitations?.length);
  if (data.firstRun && !hasData) return "first-run";
  return hasData ? "default" : "empty";
};

/** The signed-in start page. Every state renders the same shell; only the body changes. */
function HomeScreen() {
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const [email, setEmail] = React.useState("");

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app"));
      return;
    }
    if (session.status !== "signed-in") return;
    setEmail(session.user.email);
    try {
      const response = await apiFetch("/api/home");
      const data = HomeSchema.parse(await response.json());
      let agent: AgentDto | null = null;
      try {
        const agentResponse = await apiFetch("/api/agent");
        agent = AgentResponseSchema.parse(await agentResponse.json()).agent;
      } catch {
        agent = null;
      }
      setState({ kind: "ready", data, agent });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "" });
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const current = screenState(state);
  return (
    <div data-testid="home-island" data-state={current} data-ready={state.kind === "loading" ? undefined : "true"}>
      {state.kind === "loading" && <HomeLoading />}
      {state.kind === "error" && <HomeError message={state.message} onRetry={() => void load()} />}
      {state.kind === "ready" && current === "first-run" && <HomeFirstRun agent={state.agent} email={email} />}
      {state.kind === "ready" && current === "empty" && <HomeEmpty agent={state.agent} />}
      {state.kind === "ready" && current === "default" && <HomeDefault data={state.data} agent={state.agent} email={email} />}
      <JoinDialog />
    </div>
  );
}

export function Home() {
  return (
    <ErrorBoundary component="Home">
      <HomeScreen />
    </ErrorBoundary>
  );
}
