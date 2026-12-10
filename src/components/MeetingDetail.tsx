"use client";

import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { StatusStrip, type StatusStripStatus } from "@/components/StatusStrip";
import { ReceiptStub } from "@/components/ReceiptStub";
import { ApiClientError, apiFetch, publicFetch } from "@/lib/auth-client";
import { clockTime, date, offset, shortDay } from "@/lib/format";
import {
  guestMeetingUrl,
  meetingAudioUrl,
  meetingDetailUrl,
  meetingRecapsUrl,
  meetingStopUrl,
  meetingTranscriptUrl,
  type MeetingAction,
  type MeetingDetailResponse,
  type MeetingMinutes,
  type MinutesBody,
  type MinutesClaim,
  type RecapDeliveryDto,
  type RecapsResponse,
  type TranscriptResponse,
} from "@/schemas/meeting-detail";
import { MeetingDetailResponseSchema, RecapsResponseSchema, TranscriptResponseSchema, GuestMeetingResponseSchema, type GuestMeetingResponse } from "@/schemas/meeting-detail";

const ICONS = {
  back: <path d="m15 6-6 6 6 6" />,
  download: <><path d="M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>,
  processing: <><path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 8 5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 5-8 8.5s8 4.5 8 8.5" /></>,
  wait: <><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4l2.5 1.5" /></>,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" />,
  micOff: <><path d="M9 9v2.5a3 3 0 0 0 5.1 2.1M15 10V6.5a3 3 0 0 0-5.6-1.5" /><path d="M6.5 11.5a5.5 5.5 0 0 0 9.4 3.9M17.5 11.5a5.5 5.5 0 0 1-.3 1.8M12 17v3M4 4l16 16" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  chat: <><path d="M5 18.5V6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H9z" /><path d="M9 9h6M9 12h4" /></>,
  retry: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  trash: <><path d="M5 7h14M10 7V5h4v2M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7" /></>,
  send: <><path d="M20 4 3.5 10.5l6.5 2.5 2.5 6.5z" /><path d="m10 13 4.5-4.5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4l2.5 1.5" /></>,
  home: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

type Tab = "minutes" | "transcript" | "audio" | "actions" | "recap";
const TABS: Tab[] = ["minutes", "transcript", "audio", "actions", "recap"];
const GUEST_TABS: Tab[] = ["minutes", "transcript"];
const TAB_LABELS: Record<Tab, string> = {
  minutes: "Minutes",
  transcript: "Transcript",
  audio: "Audio",
  actions: "Actions",
  recap: "Recap",
};

function isTab(value: string | null): value is Tab {
  return value !== null && (TABS as string[]).includes(value);
}

type View =
  | { kind: "loading" }
  | { kind: "error"; message: string; requestId: string | null }
  | { kind: "ready"; detail: MeetingDetailResponse }
  | { kind: "guest"; guest: GuestMeetingResponse };

const STATUS_BADGE: Record<string, { label: string; tone: string; shape: React.ReactNode }> = {
  ready: { label: "Minutes ready", tone: "bg-success-soft text-success", shape: ICONS.check },
  recording: { label: "Recording", tone: "bg-accent-subtle text-text", shape: null },
  waiting: { label: "Waiting for admission", tone: "bg-info-soft text-info", shape: ICONS.wait },
  joining: { label: "Joining the meeting", tone: "bg-info-soft text-info", shape: ICONS.wait },
  stopping: { label: "Stopping capture", tone: "bg-info-soft text-info", shape: ICONS.stop },
  processing: { label: "Processing", tone: "bg-info-soft text-info", shape: ICONS.processing },
  partial: { label: "Partial", tone: "bg-warning-soft text-warning", shape: ICONS.alert },
  auth_required: { label: "Authentication required", tone: "bg-danger-soft text-danger", shape: ICONS.lock },
  failed: { label: "No audio", tone: "bg-surface-subtle text-text-muted", shape: ICONS.micOff },
  scheduled: { label: "Scheduled", tone: "bg-info-soft text-info", shape: ICONS.clock },
};

const DELIVERY: Record<string, { label: string; tone: string; shape: React.ReactNode }> = {
  queued: { label: "Queued", tone: "bg-surface-subtle text-text-muted", shape: ICONS.clock },
  accepted: { label: "Accepted by the provider", tone: "bg-info-soft text-info", shape: ICONS.send },
  delivered: { label: "Delivered", tone: "bg-success-soft text-success", shape: ICONS.check },
  failed: { label: "Failed", tone: "bg-danger-soft text-danger", shape: ICONS.alert },
  suppressed: { label: "Suppressed", tone: "bg-surface text-text-muted ring-1 ring-border-control", shape: ICONS.micOff },
};

const ACTION_STATUS: Record<string, string> = { open: "Open", done: "Done", completed: "Done", cancelled: "Cancelled" };

const STRIP_STATUS: Record<string, StatusStripStatus> = {
  scheduled: "scheduled",
  joining: "joining",
  waiting: "waiting",
  recording: "recording",
  stopping: "stopping",
  processing: "processing",
  ready: "ready",
  partial: "partial",
  auth_required: "auth_required",
  failed: "failed",
};

/** A source offset as mm:ss or h:mm:ss with a two digit minute, the design's mono stamp. */
function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function timeZoneName(value: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" }).formatToParts(new Date(value));
  return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
}

function initials(value: string): string {
  const local = value.includes("@") ? (value.split("@")[0] ?? value) : value;
  const parts = local.split(/[\s._+-]+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("");
}

function percentClass(seconds: number, total: number): string {
  if (total <= 0) return "w-0";
  const percent = Math.min(100, Math.max(0, Math.round((seconds / total) * 100)));
  if (percent === 0) return "w-0";
  if (percent <= 12) return "w-[10%]";
  if (percent <= 25) return "w-1/4";
  if (percent <= 50) return "w-1/2";
  if (percent <= 75) return "w-3/4";
  return "w-full";
}

interface Nav {
  tab: Tab;
  segment: number | null;
}

function readNav(): Nav {
  if (typeof location === "undefined") return { tab: "minutes", segment: null };
  const params = new URLSearchParams(location.search);
  const tab = params.get("tab");
  const raw = Number(params.get("segment"));
  return {
    tab: isTab(tab) ? tab : "minutes",
    segment: Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : null,
  };
}

function DetailSkeleton() {
  return (
    <div className="grid gap-6">
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span aria-hidden="true" className="size-4 rounded-full border-2 border-current border-r-transparent" />
        Loading the meeting
      </p>
      <div aria-hidden="true" className="grid gap-6">
        <div className="grid gap-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-3/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
        <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_var(--layout-evidence)]">
          <div className="grid gap-3">
            <Skeleton className="h-24 w-full rounded-[var(--radius-md)]" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-24 w-full rounded-[var(--radius-md)]" />
          </div>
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
          <Icon shape={ICONS.micOff} className="size-7" />
        </span>
        <h1 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load this meeting.</h1>
        <p className="max-w-[48ch] text-text-muted">Check your connection and try again. Nothing in the meeting changed.</p>
        <p className="max-w-[48ch] text-sm text-text-muted">{message}</p>
        <Button type="button" onClick={onRetry} className="mt-2 gap-2 rounded-full px-5">
          <Icon shape={ICONS.retry} />
          Try again
        </Button>
      </div>
    </div>
  );
}

function EmptyMeeting({ onDelete }: { onDelete: () => void }) {
  const [confirming, setConfirming] = React.useState(false);
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
      <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
          <Icon shape={ICONS.micOff} className="size-7" />
        </span>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">No minutes for this meeting</h2>
        <p className="max-w-[48ch] text-text-muted">
          Your agent left before any audio was saved, so there is nothing to write up. This happens when a meeting ends before the host admits the agent.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <a href="/app/meetings" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-control px-5 text-sm font-semibold text-text no-underline hover:bg-surface-subtle">
            <Icon shape={ICONS.back} />
            Back to meetings
          </a>
          {confirming ? (
            <span role="alertdialog" aria-label="Delete this meeting?" className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-danger px-4 py-2">
              <span className="text-sm text-text">Delete this meeting and its minutes? This cannot be undone.</span>
              <Button type="button" variant="destructive" onClick={onDelete} className="gap-2 rounded-full bg-danger-solid text-danger-solid-text hover:bg-danger">
                <Icon shape={ICONS.trash} />
                Delete meeting
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirming(false)} className="rounded-full">
                Keep meeting
              </Button>
            </span>
          ) : (
            <Button type="button" variant="ghost" onClick={() => setConfirming(true)} className="gap-2 rounded-full text-danger">
              <Icon shape={ICONS.trash} />
              Delete this meeting
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const badge = STATUS_BADGE[status] ?? STATUS_BADGE.ready!;
  return (
    <span className={cn("inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-caption font-medium", badge.tone)}>
      {status === "recording" ? <span aria-hidden="true" className="size-2 rounded-full bg-brand" /> : <Icon shape={badge.shape} className="size-3.5" />}
      {badge.label}
    </span>
  );
}

function ClaimSources({
  claim,
  hrefFor,
  label,
  activeSeconds,
}: {
  claim: MinutesClaim;
  hrefFor: (seconds: number) => string;
  label: string;
  activeSeconds: number | null;
}) {
  if (claim.sources.length === 0) return null;
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {claim.sources.map((source) => (
        <ReceiptStub
          key={`${source.seconds}-${source.segmentId ?? "offset"}`}
          seconds={source.seconds}
          href={hrefFor(source.seconds)}
          label={label}
          current={activeSeconds === source.seconds}
        />
      ))}
    </span>
  );
}

function MinutesView({
  minutes,
  hrefFor,
  activeSeconds,
  onAskHref,
  transcript,
  meta,
  onPlay,
  partial,
  guest,
}: {
  minutes: MeetingMinutes;
  hrefFor: (seconds: number) => string;
  activeSeconds: number | null;
  onAskHref: string;
  transcript: TranscriptResponse | null;
  meta: MetaLine;
  onPlay: (seconds: number) => void;
  partial: { startSeconds: number; endSeconds: number } | null;
  guest: boolean;
}) {
  const body: MinutesBody = minutes.body;
  const firstClaim = body.sections.flatMap((section) => section.claims)[0] ?? null;
  const activeClaim =
    (activeSeconds === null
      ? null
      : body.sections.flatMap((section) => section.claims).find((claim) => claim.sources.some((source) => source.seconds === activeSeconds))) ??
    firstClaim;
  const activeSource = activeClaim?.sources[0] ?? null;
  const citedSegment = activeSource
    ? transcript?.segments.find((segment) => segment.id === activeSource.segmentId) ??
      (activeSource.segmentId === null ? null : transcript?.segments.find((segment) => segment.startsMs <= activeSource.seconds * 1000 && segment.endsMs >= activeSource.seconds * 1000) ?? null)
    : null;

  return (
    <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_var(--layout-evidence)] min-[1200px]:gap-8">
      <div className="grid max-w-[var(--layout-prose)] gap-8">
        <section className="grid gap-3">
          <h2 className="sr-only">Summary</h2>
          <p className="minutes-summary font-heading text-2xl font-normal leading-heading text-text">{body.summary}</p>
          <p className="font-mono text-meta text-text-muted">
            {body.draft === false ? "Minutes" : "AI-generated draft"} - minutes v{minutes.version} - cites transcript v{minutes.transcriptVersion}
          </p>
        </section>

        {body.sections.map((section) => (
          <React.Fragment key={section.kind}>
          <section className="grid gap-3">
            <h3 className="font-mono text-caption uppercase tracking-eyebrow text-text-muted">{section.kind}</h3>
            {section.claims.length === 0 ? (
              <p className="flex items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-border-control px-4 py-3 text-sm text-text-muted">
                <Icon shape={ICONS.info} />
                No evidence found. Nobody {section.kind === "Risks" ? "named a risk" : "raised this"} in this meeting.
              </p>
            ) : (
              section.claims.map((claim, index) => {
                const isActive = activeClaim === claim;
                return (
                  <div
                    key={`${section.kind}-${index}-${claim.text.slice(0, 16)}`}
                    className={cn(
                      "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-t border-border py-3 leading-relaxed",
                      isActive && "-mx-3 rounded-[var(--radius-md)] border-t-transparent bg-accent-subtle px-3",
                    )}
                  >
                    <p className="text-text">
                      {claim.text}
                      {(claim.owner || claim.due) && (
                        <span className="text-text-muted">
                          {" "}
                          {claim.owner ? `Owner: ${claim.owner}` : "Owner: unassigned"}
                          {" - "}
                          {claim.due ? `Due: ${claim.due}` : "No due date found"}
                        </span>
                      )}
                    </p>
                    <ClaimSources claim={claim} hrefFor={hrefFor} label={meta.title} activeSeconds={isActive ? activeSource?.seconds ?? null : null} />
                  </div>
                );
              })
            )}
          </section>
          {partial && section.kind === "Actions" && (
            <p className="flex items-center gap-3 rounded-[var(--radius-md)] bg-warning-soft px-4 py-3 text-sm text-warning">
              <Icon shape={ICONS.alert} />
              <span>
                Audio from {clock(partial.startSeconds)} to {clock(partial.endSeconds)} was lost. Nothing from that range appears in these minutes.
              </span>
            </p>
          )}
          </React.Fragment>
        ))}
      </div>

      <aside className="grid content-start gap-4 min-[1200px]:sticky min-[1200px]:top-[calc(var(--size-header)+var(--space-6))]" aria-label={guest ? "Get your own agent" : "Source"}>
        {guest ? (
          <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
            <h2 className="text-base font-semibold text-text">Get your own agent</h2>
            <p className="text-sm text-text-muted">MeetScript joins your Google Meet calls and sends minutes like these, with a source for every line.</p>
            <a href="/sign-in?intent=signup" className="inline-flex min-h-11 w-fit items-center rounded-full bg-action px-5 text-sm font-semibold text-action-text no-underline">
              Get your meeting agent
            </a>
          </div>
        ) : (
          <>
        {activeClaim && activeSource && (
          <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-text">Source for decision 1</span>
              <ReceiptStub seconds={activeSource.seconds} href={hrefFor(activeSource.seconds)} label={meta.title} current />
            </div>
            <div className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-[var(--radius-md)] bg-accent-subtle px-4 py-3 shadow-[inset_3px_0_0_var(--color-accent)]">
              <a href={hrefFor(activeSource.seconds)} className="min-h-7 self-start font-mono text-meta text-link underline">
                {clock(activeSource.seconds)}
              </a>
              <span className="text-sm font-semibold text-text">{citedSegment?.speaker ?? "Unknown speaker"}</span>
              <p className="col-start-2 max-w-[var(--layout-prose)] leading-relaxed text-text">
                {citedSegment?.text ?? "The transcript segment opens from its source."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => onPlay(activeSource.seconds)}
              className="w-full gap-2 rounded-full"
            >
              <Icon shape={ICONS.play} className="size-4" />
              Play from {clock(activeSource.seconds)}
            </Button>
            <a href={hrefFor(activeSource.seconds)} className="inline-flex min-h-11 items-center gap-2 font-medium text-text no-underline">
              Open in the transcript
              <Icon shape={ICONS.arrow} />
            </a>
          </div>
        )}

        <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
          <span className="text-sm font-medium text-text">Ask about this meeting</span>
          <a href={onAskHref} className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] bg-surface-subtle px-4 text-sm font-medium text-text no-underline">
            <Icon shape={ICONS.chat} className="size-4" />
            What did we decide about mobile?
          </a>
        </div>
          </>
        )}
      </aside>
    </div>
  );
}

interface MetaLine {
  title: string;
  occurredAt: number;
  durationSeconds: number | null;
  access: string | null;
  status: string;
}

function metaText(meta: MetaLine): string {
  const day = shortDay(meta.occurredAt);
  const zone = timeZoneName(meta.occurredAt);
  const start = clockTime(meta.occurredAt);
  const range =
    meta.durationSeconds && meta.durationSeconds > 0
      ? `${start}-${clockTime(meta.occurredAt + meta.durationSeconds * 1000)}${zone ? ` ${zone}` : ""}`
      : `${start}${zone ? ` ${zone}` : ""}`;
  const access = meta.access === "workspace" ? "Workspace" : meta.access === "private" ? "Private" : "";
  return [day, range, access].filter(Boolean).join(" - ").replace(/ - /g, " \u00b7 ");
}

function MetaRow({ meta }: { meta: MetaLine }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-text-muted">
      <span className="font-mono tabular-nums">{metaText(meta)}</span>
      <StatusBadge status={meta.status} />
    </p>
  );
}

function Player({
  id,
  from,
  total,
  onPlay,
  playing,
  error,
}: {
  id: string;
  from: number;
  total: number;
  onPlay?: () => void;
  playing: boolean;
  error: string | null;
}) {
  const [speed, setSpeed] = React.useState(1);
  return (
    <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="icon" variant="outline" aria-label={`Play from ${clock(from)}`} onClick={onPlay} className="rounded-full">
          <Icon shape={ICONS.play} className="size-4" />
        </Button>
        <span className="font-mono text-meta tabular-nums text-text-muted">
          {clock(from)} / {clock(total)}
        </span>
        <div aria-hidden="true" className="h-1.5 min-w-[140px] flex-1 rounded-full bg-surface-subtle">
          <div className={cn("h-full rounded-full bg-text", percentClass(from, total))} />
        </div>
        <button
          type="button"
          aria-label={`Playback speed, ${speed}x`}
          onClick={() => setSpeed((value) => (value === 1 ? 1.25 : value === 1.25 ? 1.5 : value === 1.5 ? 2 : 1))}
          className="inline-flex min-h-11 min-w-[64px] items-center justify-between gap-2 rounded-full border border-border-control px-3 text-sm text-text"
        >
          {speed}x
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
      {playing && (
        <audio
          controls
          src={meetingAudioUrl(id, from)}
          onError={() => undefined}
          className="w-full"
        />
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

function TranscriptView({
  id,
  meta,
  transcript,
  segment,
  playing,
  onPlay,
  audioError,
  readOnly,
}: {
  id: string;
  meta: MetaLine;
  transcript: TranscriptResponse;
  segment: number | null;
  playing: boolean;
  onPlay: () => void;
  audioError: string | null;
  readOnly: boolean;
}) {
  const [search, setSearch] = React.useState("");
  const query = search.trim().toLowerCase();
  const segments = query
    ? transcript.segments.filter((row) => row.text.toLowerCase().includes(query) || row.speaker.toLowerCase().includes(query))
    : transcript.segments;
  const total = meta.durationSeconds ?? Math.max(0, Math.round((transcript.segments.at(-1)?.endsMs ?? 0) / 1000));
  const from = segment ?? Math.round((transcript.highlight?.startsMs ?? 0) / 1000);
  const named = new Set(transcript.segments.filter((row) => !row.speaker.toLowerCase().includes("unknown")).map((row) => row.speaker));
  const unknown = new Set(transcript.segments.filter((row) => row.speaker.toLowerCase().includes("unknown")).map((row) => row.speaker));

  return (
    <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_var(--layout-evidence)] min-[1200px]:gap-8">
      <div className="grid content-start gap-4">
        {!readOnly && (
          <div className="field grid gap-2">
            <label className="sr-only" htmlFor={`q-${id}`}>
              Search the transcript
            </label>
            <div className="input-group relative flex items-center">
              <Icon shape={ICONS.search} className="pointer-events-none absolute left-4 text-text-muted" />
              <input
                id={`q-${id}`}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search titles and transcripts"
                className="h-11 w-full rounded-[var(--radius-md)] border border-border-control bg-surface-raised py-0 pl-11 pr-4 text-base text-text placeholder:text-text-muted"
              />
            </div>
          </div>
        )}

        {!readOnly && <Player id={id} from={from} total={total} playing={playing} onPlay={onPlay} error={audioError} />}

        <div className="grid">
          {segments.length === 0 ? (
            <p className="py-3 text-sm text-text-muted">No segment matches {query ? `"${search.trim()}"` : "this search"}.</p>
          ) : (
            segments.map((row) => {
              const cited = row.id === transcript.highlight?.segmentId || (segment !== null && row.startsMs <= segment * 1000 && segment * 1000 < row.endsMs);
              return (
                <div
                  key={row.id}
                  data-testid={`segment-${row.id}`}
                  data-cited={cited ? "true" : "false"}
                  aria-current={cited ? "true" : undefined}
                  className={cn(
                    "grid grid-cols-[64px_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-[var(--radius-md)] px-4 py-3",
                    cited && "bg-accent-subtle shadow-[inset_3px_0_0_var(--color-accent)]",
                  )}
                >
                  <a
                    href={`?tab=transcript&segment=${Math.round(row.startsMs / 1000)}`}
                    className="relative min-h-7 self-start font-mono text-meta tabular-nums text-link underline before:absolute before:-inset-x-1 before:-inset-y-2 before:content-['']"
                    aria-label={`Play from ${clock(Math.round(row.startsMs / 1000))}`}
                  >
                    {clock(Math.round(row.startsMs / 1000))}
                  </a>
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
                    {row.speaker}
                    {cited && <span className="rounded-full bg-surface px-2 text-caption font-medium text-text">Cited by decision 1</span>}
                  </span>
                  <p className="col-start-2 max-w-[var(--layout-prose)] leading-relaxed text-text">{row.text}</p>
                </div>
              );
            })
          )}
        </div>
      </div>

      <aside className="grid content-start gap-4 min-[1200px]:sticky min-[1200px]:top-[calc(var(--size-header)+var(--space-6))]">
        <section className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
          <h2 className="text-base font-semibold text-text">Transcript</h2>
          <dl className="grid gap-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-muted">Version</dt>
              <dd className="font-medium text-text">v{transcript.transcript.version}, original</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-muted">Speakers</dt>
              <dd className="font-medium text-text">
                {named.size} named, {unknown.size || (transcript.segments.some((row) => row.speaker.toLowerCase().includes("unknown")) ? 1 : 0)} unknown
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-muted">Audio kept until</dt>
              <dd className="font-medium text-text">{date(meta.occurredAt + 30 * 86_400_000)}</dd>
            </div>
          </dl>
        </section>
      </aside>
    </div>
  );
}

function AudioView({ id, detail, meta, playing, onPlay, audioError }: { id: string; detail: MeetingDetailResponse; meta: MetaLine; playing: boolean; onPlay: () => void; audioError: string | null }) {
  const audio = detail.audio;
  const total = meta.durationSeconds ?? 0;
  if (audio.state === "none") {
    return (
      <div className="grid gap-4">
        <p className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3 text-sm text-text">
          <Icon shape={ICONS.micOff} />
          This meeting has no audio. There is no recording to play.
        </p>
      </div>
    );
  }
  if (audio.state === "expired") {
    return (
      <div className="grid gap-4">
        <p className="flex items-start gap-3 rounded-[var(--radius-md)] bg-warning-soft px-4 py-3 text-sm text-warning" role="status">
          <Icon shape={ICONS.alert} />
          <span>
            <b className="block font-semibold">The audio expired on {audio.expiresAt ? date(audio.expiresAt) : "the retention date"}.</b>
            The transcript stays.
          </span>
        </p>
      </div>
    );
  }
  return (
    <div className="grid gap-4">
      <p className="flex items-center gap-2 text-sm text-text-muted">
        <Icon shape={ICONS.lock} className="size-4" />
        Playback is authorized for this meeting.
      </p>
      <Player id={id} from={0} total={total} playing={playing} onPlay={onPlay} error={audioError} />
      <div className="grid gap-2 rounded-[var(--radius-lg)] border border-border bg-surface p-4">
        <label htmlFor={`seek-${id}`} className="text-sm font-medium text-text">
          Seek in the recording
        </label>
        <input id={`seek-${id}`} type="range" min={0} max={Math.max(1, total)} defaultValue={0} step={1} className="h-11 w-full accent-text" />
        <p className="font-mono text-meta text-text-muted">
          00:00 / {clock(total)}
        </p>
      </div>
    </div>
  );
}

function ActionsView({ actions, hrefFor, meta }: { actions: MeetingAction[]; hrefFor: (seconds: number) => string; meta: MetaLine }) {
  return (
    <div className="grid gap-4">
      <h2 className="text-base font-semibold text-text">Actions from this meeting</h2>
      {actions.length === 0 ? (
        <p className="text-sm text-text-muted">No actions found in this meeting.</p>
      ) : (
        <ul className="grid overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
          {actions.map((action) => (
            <li key={action.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-t border-border px-5 py-4 first:border-t-0">
              <div className="grid gap-1">
                <span className="text-base font-medium text-text">{action.title}</span>
                <span className="text-sm text-text-muted">
                  {action.ownerName ? `Owner: ${action.ownerName}` : "Owner: unassigned"} -{" "}
                  {action.dueDate ? `Due ${date(action.dueDate)}` : "No due date found"} - {ACTION_STATUS[action.status] ?? action.status}
                </span>
              </div>
              {action.seconds !== null && <ReceiptStub seconds={action.seconds} href={hrefFor(action.seconds)} label={meta.title} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RecapView({
  recaps,
  minutes,
  onRetry,
  notice,
  retrying,
}: {
  recaps: RecapsResponse | null;
  minutes: MeetingMinutes | null;
  onRetry: (delivery: RecapDeliveryDto) => void;
  notice: string | null;
  retrying: boolean;
}) {
  if (!recaps) {
    return (
      <div className="grid gap-3" role="status">
        <p className="text-sm text-text-muted">Loading the recap deliveries</p>
        <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
      </div>
    );
  }
  return (
    <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_var(--layout-evidence)] min-[1200px]:gap-8">
      <div className="grid content-start gap-4">
        <p className="text-sm text-text-muted">
          {recaps.deliveries.length > 0
            ? `Sent automatically at ${clockTime(recaps.deliveries[0]!.updatedAt)} to the approved recipient list (version ${recaps.recap?.recipientListVersion ?? 1}). One email per person.`
            : "No recap has been sent for this meeting yet. One email per person when it is."}
        </p>
        {notice && (
          <p role="status" className="rounded-[var(--radius-md)] bg-success-soft px-4 py-3 text-sm text-success">
            {notice}
          </p>
        )}
        <section className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
          <header className="px-5 pt-5">
            <h2 className="text-base font-semibold text-text">Recipients</h2>
          </header>
          <ul className="grid pt-3">
            {recaps.deliveries.length === 0 ? (
              <li className="px-5 py-4 text-sm text-text-muted">No recap was sent for this meeting.</li>
            ) : (
              recaps.deliveries.map((delivery) => {
                const state = DELIVERY[delivery.status] ?? DELIVERY.queued!;
                return (
                  <li key={delivery.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-t border-border px-5 py-3 first:border-t-0 min-[768px]:grid-cols-[auto_minmax(0,1fr)_auto]">
                    <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-surface-selected text-caption font-semibold text-text">
                      {initials(delivery.recipientName ?? delivery.recipientEmail)}
                    </span>
                    <div className="grid gap-0.5">
                      <span className="text-base font-medium text-text">{delivery.recipientName ?? delivery.recipientEmail}</span>
                      <span className="text-caption text-text-muted">
                        {delivery.recipientEmail}
                        {delivery.status === "delivered" && delivery.providerKey ? ` - Delivery event ${clockTime(delivery.updatedAt)}` : ""}
                        {delivery.status === "accepted" ? " - No delivery evidence yet" : ""}
                        {delivery.status === "failed" && delivery.lastError ? ` - ${delivery.lastError}` : ""}
                        {delivery.status === "suppressed" ? " - Suppressed after a bounce" : ""}
                      </span>
                    </div>
                    <span className="col-start-2 flex flex-wrap items-center gap-2 min-[768px]:col-start-3">
                      <span className={cn("inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-caption font-medium", state.tone)}>
                        <Icon shape={state.shape} className="size-3.5" />
                        {state.label}
                      </span>
                      {delivery.status === "failed" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={retrying}
                          onClick={() => onRetry(delivery)}
                          aria-label={`Retry send: ${delivery.recipientName ?? delivery.recipientEmail}`}
                          className="gap-1 rounded-full"
                        >
                          <Icon shape={ICONS.retry} className="size-4" />
                          Retry send
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        </section>
        <p className="text-caption text-text-muted">Delivered means the provider reported delivery. An accepted email can still bounce.</p>
      </div>

      <aside className="grid content-start gap-4">
        <section className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
          <h2 className="text-base font-semibold text-text">Recap</h2>
          <dl className="grid gap-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-muted">Content</dt>
              <dd className="font-medium text-text">{minutes ? `Minutes v${minutes.version}` : "No minutes yet"}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-muted">Recipient list</dt>
              <dd className="font-medium text-text">{recaps.recap?.recipientListVersion ? `Version ${recaps.recap.recipientListVersion}` : "Version 1"}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-muted">Resend on new minutes</dt>
              <dd className="font-medium text-text">Never automatic</dd>
            </div>
          </dl>
        </section>
      </aside>
    </div>
  );
}

function StatusPanel({
  detail,
  onStop,
  onCancel,
  onSeeGap,
}: {
  detail: MeetingDetailResponse;
  onStop: () => void;
  onCancel: () => void;
  onSeeGap: () => void;
}) {
  const status = detail.status;
  const strip = STRIP_STATUS[status];
  if (!strip || status === "ready" || status === "failed") return null;
  const capture = detail.capture;
  const detailText =
    status === "recording"
      ? capture?.lastUpdateAt
        ? `The recorder reports audio. Last update ${Math.max(0, Math.round((Date.now() - capture.lastUpdateAt) / 1000))} s ago.`
        : "The recorder reports audio."
      : status === "waiting"
        ? "The meeting is open and the agent is waiting in the lobby."
        : status === "partial"
          ? "Part of the audio was lost. The captured interval is kept and nothing is invented."
          : undefined;

  return (
    <div className="grid gap-3">
      <div data-testid="status-strip" data-status={strip}>
        <StatusStrip
          status={strip}
          elapsed={capture?.elapsedSeconds ?? undefined}
          detail={detailText}
          onStop={status === "recording" ? onStop : undefined}
          action={
            status === "waiting"
              ? { label: "Cancel the join", onClick: onCancel }
              : status === "partial"
                ? { label: "See the gap", onClick: onSeeGap }
                : undefined
          }
        />
      </div>
      {capture && capture.stages.length > 0 && (
        <ul className="grid gap-2 pl-4 text-sm">
          {capture.stages.map((stage) => (
            <li key={stage.label} className={cn("flex items-center gap-2", stage.state === "pending" ? "text-text-muted" : "text-text")}>
              {stage.state === "done" ? (
                <Icon shape={ICONS.check} className="size-4" />
              ) : stage.state === "running" ? (
                <Icon shape={ICONS.wait} className="size-4" />
              ) : (
                <Icon shape={ICONS.clock} className="size-4" />
              )}
              {stage.label}
            </li>
          ))}
        </ul>
      )}
      {status === "waiting" && (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-info-soft px-4 py-3 text-sm text-info">
          <Icon shape={ICONS.info} />
          <p className="font-semibold">Admit the agent from the Google Meet participant panel.</p>
          <p className="col-start-2">If nobody admits it within 10 minutes, the agent leaves and records nothing.</p>
        </div>
      )}
      {status === "auth_required" && (
        <section className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs">
          <header className="px-5 pt-5">
            <h2 className="text-base font-semibold text-text">What you can do</h2>
          </header>
          <div className="grid gap-3 px-5 py-4 text-sm">
            <p className="flex items-center gap-2">
              <Icon shape={ICONS.arrow} className="size-4" />
              Ask the host to let guests join, then paste the link again.
            </p>
            <p className="flex items-center gap-2">
              <Icon shape={ICONS.arrow} className="size-4" />
              Take notes another way for this meeting.
            </p>
            <p className="text-text-muted">MeetScript never signs in with a personal Google account and never bypasses an admission check.</p>
          </div>
          <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
            <a href="/app?join=1" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-action px-5 text-sm font-semibold text-action-text no-underline">
              <Icon shape={ICONS.plus} />
              Paste the link again
            </a>
            <a href="/app/meetings" className="inline-flex min-h-11 items-center gap-2 font-medium text-text no-underline">
              Back to meetings
              <Icon shape={ICONS.arrow} />
            </a>
          </footer>
        </section>
      )}
      {status === "processing" && (
        <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5" aria-hidden="true">
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      )}
    </div>
  );
}

function ExportButton({ title, minutes }: { title: string; minutes: MeetingMinutes | null }) {
  if (!minutes) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="gap-2 rounded-full"
      onClick={() => {
        const lines = [`${title}`, "", minutes.body.summary, ""];
        for (const section of minutes.body.sections) {
          lines.push(section.kind.toUpperCase());
          for (const claim of section.claims) {
            lines.push(`- ${claim.text} ${claim.sources.map((source) => `[${clock(source.seconds)}]`).join(" ")}`.trim());
          }
          lines.push("");
        }
        const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.txt`;
        link.click();
        URL.revokeObjectURL(url);
      }}
    >
      <Icon shape={ICONS.download} />
      Export
    </Button>
  );
}

function DetailBody({ id, guest }: { id: string; guest: boolean }): React.ReactElement {
  const [view, setView] = React.useState<View>({ kind: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  const [nav, setNav] = React.useState<Nav>({ tab: "minutes", segment: null });
  const [transcript, setTranscript] = React.useState<TranscriptResponse | null>(null);
  const [recaps, setRecaps] = React.useState<RecapsResponse | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [audioError, setAudioError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [retrying, setRetrying] = React.useState(false);

  // The URL is the tab state: read it after hydration so a reload or a back button keeps the tab.
  React.useEffect(() => {
    setNav(readNav());
    const onPop = () => {
      setNav(readNav());
      setPlaying(false);
      setAudioError(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    setView({ kind: "loading" });
    const run = async () => {
      try {
        if (guest) {
          // A recap's source link carries the grant in the page URL; it has to reach the read that
          // authorizes the one meeting, or a verified recipient sees the neutral refusal.
          const grant = new URLSearchParams(location.search).get("grant");
          const response = await publicFetch(guestMeetingUrl(id, grant));
          const data = GuestMeetingResponseSchema.parse(await response.json());
          if (cancelled) return;
          setView({ kind: "guest", guest: data });
          setTranscript(data.transcript);
          const viewer = document.querySelector("[data-guest-viewer]");
          if (viewer) viewer.textContent = data.viewerEmail;
          return;
        }
        const response = await apiFetch(meetingDetailUrl(id));
        const detail = MeetingDetailResponseSchema.parse(await response.json());
        if (cancelled) return;
        setView({ kind: "ready", detail });
        const crumb = document.querySelector("[data-page-title]");
        if (crumb) crumb.textContent = detail.meeting.title;
        document.title = `${detail.meeting.title} | MeetScript`;
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiClientError && error.status === 401) {
          window.location.assign(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`);
          return;
        }
        const message = error instanceof Error ? error.message : "The meeting could not be loaded.";
        const requestId = error instanceof ApiClientError && typeof error.fields.requestId === "string" ? error.fields.requestId : null;
        setView({ kind: "error", message, requestId });
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [id, guest, attempt]);

  // Load the transcript when the minutes cite it or the transcript tab is open.
  React.useEffect(() => {
    if (guest || view.kind !== "ready") return;
    const wants = view.detail.minutes !== null || nav.tab === "transcript" || nav.segment !== null;
    if (!wants || transcript) return;
    let cancelled = false;
    const load = async () => {
      try {
        const response = await apiFetch(meetingTranscriptUrl(id, { segment: nav.segment ?? undefined }));
        const data = TranscriptResponseSchema.parse(await response.json());
        if (!cancelled) setTranscript(data);
      } catch {
        // A meeting without a transcript simply has no source rail.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [guest, view, nav.tab, nav.segment, transcript, id]);

  React.useEffect(() => {
    if (nav.tab !== "recap" || recaps || view.kind !== "ready") return;
    let cancelled = false;
    const load = async () => {
      try {
        const response = await apiFetch(meetingRecapsUrl(id));
        const data = RecapsResponseSchema.parse(await response.json());
        if (!cancelled) setRecaps(data);
      } catch {
        if (!cancelled) setRecaps({ recap: null, deliveries: [] });
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [nav.tab, recaps, view.kind, id]);

  const selectTab = React.useCallback((tab: Tab) => {
    setNav({ tab, segment: null });
    setPlaying(false);
    setAudioError(null);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    url.searchParams.delete("segment");
    window.history.pushState({}, "", url);
  }, []);

  const stopCapture = React.useCallback(async () => {
    try {
      const response = await apiFetch(meetingStopUrl(id), { method: "POST", body: "{}" });
      const data = (await response.json()) as { status: string };
      setView((current) =>
        current.kind === "ready" ? { kind: "ready", detail: { ...current.detail, status: data.status } } : current,
      );
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : "The stop request failed.");
    }
  }, [id]);

  const retryDelivery = React.useCallback(
    async (delivery: RecapDeliveryDto) => {
      setRetrying(true);
      try {
        const response = await apiFetch(meetingRecapsUrl(id), { method: "POST", body: JSON.stringify({ resend: true }) });
        const data = RecapsResponseSchema.parse(await response.json());
        setRecaps(data);
        setNotice(`Send queued for ${delivery.recipientName ?? delivery.recipientEmail}.`);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "The retry failed.");
      } finally {
        setRetrying(false);
      }
    },
    [id],
  );

  const deleteMeeting = React.useCallback(async () => {
    try {
      await apiFetch(`/api/meetings/${encodeURIComponent(id)}`, { method: "DELETE" });
      window.location.assign("/app/meetings");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The meeting could not be deleted.");
    }
  }, [id]);

  if (view.kind === "loading") {
    return (
      <div data-testid="meeting-detail" data-state="loading">
        <DetailSkeleton />
      </div>
    );
  }
  if (view.kind === "error") {
    return (
      <div data-testid="meeting-detail" data-state="error">
        <ErrorState message={view.message} onRetry={() => setAttempt((value) => value + 1)} />
      </div>
    );
  }

  const guestMode = view.kind === "guest";
  const met = guestMode ? view.guest.meeting : view.detail.meeting;
  const status = guestMode ? view.guest.meeting.status : view.detail.status;
  const minutes = guestMode ? view.guest.minutes : view.detail.minutes;
  const actions = guestMode ? [] : view.detail.actions;
  const meta: MetaLine = {
    title: met.title,
    occurredAt: met.occurredAt,
    durationSeconds: met.durationSeconds,
    access: met.access,
    status,
  };
  const tabs = guestMode ? GUEST_TABS : TABS;
  const activeTab = guestMode ? (nav.tab === "transcript" ? "transcript" : "minutes") : nav.tab;
  const hrefFor = (seconds: number) =>
    `/app/meetings/${encodeURIComponent(id)}?${guestMode ? "guest=1&" : ""}tab=transcript&segment=${seconds}`;
  const askHref = `/app/chat?q=${encodeURIComponent(`What did we decide in ${met.title}?`)}`;
  const noMinutes = !minutes;
  const audioExpired = view.kind === "ready" ? view.detail.audio.state === "expired" : false;
  const showTabs = !noMinutes || ["recording", "processing", "stopping"].includes(status);

  return (
    <div data-testid="meeting-detail" data-state={guestMode ? "guest" : "ready"} className="grid gap-5 md:gap-6">
      {guestMode && (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-info-soft px-4 py-3 text-sm text-info">
          <Icon shape={ICONS.lock} />
          <p className="font-semibold">Shared with you by {view.guest.sharedBy ?? "the organizer"}. Read-only.</p>
          <p className="col-start-2">You can read the minutes and the transcript of this one meeting. Audio and other meetings are not shared.</p>
        </div>
      )}

      <header className="grid gap-3">
        {!guestMode && (
          <a href="/app/meetings" className="inline-flex min-h-11 items-center gap-1 text-sm text-text-muted no-underline">
            <Icon shape={ICONS.back} className="size-4" />
            Meetings
          </a>
        )}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-2">
            <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">{met.title}</h1>
            <MetaRow meta={meta} />
          </div>
          {!guestMode && <ExportButton title={met.title} minutes={minutes} />}
        </div>
      </header>

      {!guestMode && (
        <StatusPanel
          detail={view.detail}
          onStop={() => void stopCapture()}
          onCancel={() => void stopCapture()}
          onSeeGap={() => selectTab("transcript")}
        />
      )}

      {guestMode && activeTab === "transcript" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a href={`/app/meetings/${encodeURIComponent(id)}?guest=1`} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-text no-underline">
            <Icon shape={ICONS.back} className="size-4" />
            Back to the minutes
          </a>
          <p className="text-sm text-text-muted">Read-only transcript. Audio is not shared.</p>
        </div>
      )}

      {!guestMode && showTabs && (
        <div className="tabs-list -mx-4 flex gap-1 overflow-x-auto border-b border-border px-4 md:mx-0 md:px-0 [scrollbar-width:none]" role="tablist" aria-label="Meeting">
          {tabs.map((tab) => {
            const selected = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`tab-${tab}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(tab)}
                onKeyDown={(event) => {
                  const index = tabs.indexOf(tab);
                  const next = event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length] : event.key === "ArrowLeft" ? tabs[(index - 1 + tabs.length) % tabs.length] : event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1] : null;
                  if (next) {
                    event.preventDefault();
                    selectTab(next);
                    document.getElementById(`tab-${next}`)?.focus();
                  }
                }}
                className={cn(
                  "relative inline-flex min-h-11 items-center gap-2 whitespace-nowrap px-2 text-sm font-medium md:px-3",
                  selected ? "text-text after:absolute after:inset-x-2 after:-bottom-px md:after:inset-x-3 after:h-0.5 after:rounded-full after:bg-text" : "text-text-muted",
                )}
              >
                {TAB_LABELS[tab]}
                {tab === "actions" && actions.length > 0 && (
                  <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-surface-subtle px-1.5 font-mono text-caption tabular-nums text-text">{actions.length}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {noMinutes ? (
        status === "processing" ? (
          <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5" aria-hidden="true">
            <Skeleton className="h-3 w-[80%]" />
            <Skeleton className="h-3 w-[72%]" />
            <Skeleton className="h-3 w-[64%]" />
          </div>
        ) : status === "auth_required" || status === "waiting" || status === "recording" || status === "stopping" ? null : (
          <EmptyMeeting onDelete={() => void deleteMeeting()} />
        )
      ) : activeTab === "minutes" ? (
        <div role="tabpanel" id="panel-minutes" aria-labelledby="tab-minutes">
          <MinutesView
            minutes={minutes}
            partial={view.kind === "guest" ? null : view.detail.partial?.gap ?? null}
            guest={guestMode}
            hrefFor={hrefFor}
            activeSeconds={nav.segment}
            onAskHref={askHref}
            transcript={transcript}
            meta={meta}
            onPlay={(seconds) => {
              setPlaying(true);
              setAudioError(audioExpired ? "The audio expired under retention. The transcript stays." : "Recording playback is not open in this build. The transcript stays.");
              selectTab("transcript");
              const url = new URL(window.location.href);
              url.searchParams.set("segment", String(seconds));
              window.history.pushState({}, "", url);
              setNav({ tab: "transcript", segment: seconds });
            }}
          />
        </div>
      ) : activeTab === "transcript" && transcript ? (
        <div role="tabpanel" id="panel-transcript" aria-labelledby="tab-transcript">
          <TranscriptView
            id={id}
            meta={meta}
            transcript={transcript}
            segment={nav.segment}
            playing={playing}
            onPlay={() => {
              setPlaying(true);
              setAudioError(audioExpired ? "The audio expired under retention. The transcript stays." : "Recording playback is not open in this build. The transcript stays.");
            }}
            audioError={audioError}
            readOnly={guestMode}
          />
        </div>
      ) : activeTab === "transcript" ? (
        <div role="tabpanel" id="panel-transcript" aria-labelledby="tab-transcript" className="grid gap-3">
          <p className="text-sm text-text-muted" role="status">
            Loading the transcript
          </p>
          <Skeleton className="h-24 w-full rounded-[var(--radius-md)]" />
        </div>
       ) : activeTab === "audio" && view.kind === "ready" ? (
        <div role="tabpanel" id="panel-audio" aria-labelledby="tab-audio">
          <AudioView
            id={id}
            detail={view.detail}
            meta={meta}
            playing={playing}
            onPlay={() => {
              setPlaying(true);
              setAudioError(audioExpired ? "The audio expired under retention. The transcript stays." : "Recording playback is not open in this build. The transcript stays.");
            }}
            audioError={audioError}
          />
        </div>
      ) : activeTab === "actions" ? (
        <div role="tabpanel" id="panel-actions" aria-labelledby="tab-actions">
          <ActionsView actions={actions} hrefFor={hrefFor} meta={meta} />
        </div>
      ) : (
        <div role="tabpanel" id="panel-recap" aria-labelledby="tab-recap">
          <RecapView recaps={recaps} minutes={minutes} onRetry={(delivery) => void retryDelivery(delivery)} notice={notice} retrying={retrying} />
        </div>
      )}

    </div>
  );
}

export function MeetingDetail({ id, guest = false }: { id: string; guest?: boolean }): React.ReactElement {
  return (
    <ErrorBoundary component="MeetingDetail">
      <DetailBody id={id} guest={guest} />
    </ErrorBoundary>
  );
}
