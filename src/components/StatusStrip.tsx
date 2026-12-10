"use client";

import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { offset } from "@/lib/format";

/**
 * The capture lifecycle strip shared with the meeting detail (ticket 019). It renders the state the
 * server reported and nothing else: a stage, a time or an audio signal appears only when the value
 * was observed. Stop is always a real button and never sits in an overflow menu.
 */
export type StatusStripStatus =
  | "scheduled"
  | "joining"
  | "waiting"
  | "recording"
  | "stopping"
  | "processing"
  | "ready"
  | "partial"
  | "auth_required"
  | "failed";

interface StatusStripProps {
  status: StatusStripStatus;
  /** Observed elapsed seconds; omit when the server has not measured any. */
  elapsed?: number;
  onStop?: () => void;
  /** The server's reason or next step, when it has one. */
  detail?: string;
  /** A secondary lifecycle action, e.g. Cancel the join while waiting. */
  action?: { label: string; onClick: () => void };
  className?: string;
}

interface Copy {
  label: string;
  detail: string;
  tone: "info" | "recording" | "success" | "warning" | "danger" | "neutral";
  icon: React.ReactNode;
}

const ICONS = {
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  join: <><path d="M15 4h4v4M19 4l-7 7" /><path d="M18 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5.5" /></>,
  wait: <><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4l2.5 1.5" /></>,
  stop: <><rect x="6.5" y="6.5" width="11" height="11" rx="2" /></>,
  processing: <><path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 8 5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 5-8 8.5s8 4.5 8 8.5" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  warning: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>,
  failed: <><circle cx="12" cy="12" r="8.5" /><path d="m9 9 6 6M15 9l-6 6" /></>,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

const COPY: Record<StatusStripStatus, Copy> = {
  scheduled: {
    label: "Scheduled",
    detail: "Your agent joins at the scheduled time without an open browser.",
    tone: "info",
    icon: ICONS.calendar,
  },
  joining: {
    label: "Joining the meeting",
    detail: "Your agent is connecting to the meeting.",
    tone: "info",
    icon: ICONS.join,
  },
  waiting: {
    label: "Waiting for admission",
    detail: 'The host must admit "MeetScript - recording".',
    tone: "info",
    icon: ICONS.wait,
  },
  recording: {
    label: "Audio recording",
    detail: "The recorder reports audio. Stop any time; the captured interval is kept.",
    tone: "recording",
    icon: ICONS.stop,
  },
  stopping: {
    label: "Stopping capture",
    detail: "Waiting for the recorder to confirm it left the meeting.",
    tone: "info",
    icon: ICONS.stop,
  },
  processing: {
    label: "Processing",
    detail: "The transcript, minutes and actions are being prepared from the captured audio.",
    tone: "info",
    icon: ICONS.processing,
  },
  ready: {
    label: "Minutes ready",
    detail: "The transcript and minutes are ready, with a source for every factual line.",
    tone: "success",
    icon: ICONS.check,
  },
  partial: {
    label: "Partial capture",
    detail: "Part of the audio was lost. The captured interval and the gap are shown; nothing is invented.",
    tone: "warning",
    icon: ICONS.warning,
  },
  auth_required: {
    label: "Authentication required",
    detail: "This meeting needs a Google sign-in. Your agent did not join and did not record.",
    tone: "danger",
    icon: ICONS.lock,
  },
  failed: {
    label: "Capture failed",
    detail: "The recorder reported a failure. The captured interval, if any, is kept and marked.",
    tone: "danger",
    icon: ICONS.failed,
  },
};

const TONE: Record<Copy["tone"], string> = {
  info: "bg-info-soft text-info border-transparent",
  recording: "bg-accent-subtle text-text border-transparent",
  success: "bg-success-soft text-success border-transparent",
  warning: "bg-warning-soft text-warning border-transparent",
  danger: "bg-danger-soft text-danger border-transparent",
  neutral: "bg-surface-raised text-text border-border",
};

export function StatusStrip({ status, elapsed, onStop, detail, action, className }: StatusStripProps) {
  const copy = COPY[status];
  return (
    <section
      aria-label="Capture status"
      data-status={status}
      className={cn(
        "grid gap-3 rounded-[var(--radius-lg)] border p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:px-5",
        TONE[copy.tone],
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {status === "recording" ? (
          <span aria-hidden="true" className="size-2.5 rounded-full bg-brand" />
        ) : (
          <Icon shape={copy.icon} />
        )}
        <p role="status" aria-live="polite" className="text-base font-semibold">
          {copy.label}
          {typeof elapsed === "number" && (status === "recording" || status === "waiting") && (
            <span className="ml-2 font-mono text-sm font-normal tabular-nums">
              {offset(elapsed)}
              {status === "waiting" ? " waiting" : " elapsed"}
            </span>
          )}
        </p>
        <p className="w-full text-sm leading-snug">{detail ?? copy.detail}</p>
      </div>
      {status === "recording" && onStop && (
        <Button type="button" variant="destructive" onClick={onStop} className="justify-self-start gap-2 rounded-full bg-danger-solid px-4 text-danger-solid-text hover:bg-danger-solid/90">
          <Icon shape={ICONS.stop} className="size-4" />
          Stop recording
        </Button>
      )}
      {status !== "recording" && action && (
        <Button type="button" variant="outline" onClick={action.onClick} className="justify-self-start gap-2 rounded-full px-4">
          {action.label}
        </Button>
      )}
    </section>
  );
}
