"use client";

import * as React from "react";
import { cn } from "cn";

const ICONS = {
  layers: <><path d="m12 4 8.5 4.5L12 13 3.5 8.5z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  alert: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5M12 16h.01" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-4 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

export interface TraceProps {
  state: "running" | "done" | "error";
  /** The question a completed trace belongs to, for the "meetings that mention ..." line. */
  question?: string;
  searchedMeetings: number;
  foundMeetings: number;
  reading: number;
  used: number;
}

/** The part of the question after "about", for the retrieval line. */
function subject(question: string | undefined): string {
  if (!question) return "";
  const match = question.match(/\babout\s+(.+?)(?:\s+on\b|\s+for\b|\s+in\b|[?.!]|$)/i);
  return match?.[1]?.trim() ?? "";
}

function sourcesLabel(count: number): string {
  return count === 1 ? "1 source" : `${count} sources`;
}

function TraceLines({ state, foundMeetings, reading, question }: { state: "running" | "done" | "error"; foundMeetings: number; reading: number; question?: string }) {
  const topic = subject(question);
  return (
    <div className="grid gap-1 border-l border-border-control pl-3 text-sm">
      <div className="flex min-h-8 items-center gap-2 text-text-muted">
        <Icon shape={ICONS.check} />
        <span className="text-text">Question sent</span>
      </div>
      {!(state === "error" && foundMeetings === 0) && (
        <div className="flex min-h-8 items-center gap-2 text-text-muted">
          <Icon shape={ICONS.check} />
          <span className="text-text">{topic ? `Found ${foundMeetings} meetings that mention ${topic}` : `Found ${foundMeetings} meetings`}</span>
        </div>
      )}
      {state === "running" ? (
        <div className="flex min-h-8 items-center gap-2 text-text-muted">
          <span className="spinner size-4 rounded-full border-2 border-current border-e-transparent" aria-hidden="true" />
          <span className="text-text">{`Reading ${reading} transcript ${reading === 1 ? "passage" : "passages"}`}</span>
        </div>
      ) : state === "error" ? (
        <div className="flex min-h-8 items-center gap-2 text-danger">
          <Icon shape={ICONS.alert} />
          <span>Failed to write the answer</span>
        </div>
      ) : (
        <div className="flex min-h-8 items-center gap-2 text-text-muted">
          <Icon shape={ICONS.check} />
          <span className="text-text">{`Read ${reading} transcript ${reading === 1 ? "passage" : "passages"}`}</span>
        </div>
      )}
    </div>
  );
}

/**
 * The chat activity trace: question sent, meetings found and passages read. Lines bind to real
 * retrieval counts only. A finished trace collapses to one button; a running or failed trace stays
 * open so the reader sees the current step and its polite announcement.
 */
export function Trace({ state, question, searchedMeetings, foundMeetings, reading, used }: TraceProps) {
  const [open, setOpen] = React.useState(false);

  if (state !== "done") {
    return (
      <div aria-live="polite" data-testid="chat-trace">
        <TraceLines state={state} foundMeetings={foundMeetings} reading={reading} question={question} />
      </div>
    );
  }

  return (
    <div data-testid="chat-trace">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-8 items-center gap-2 text-sm text-text-muted"
      >
        <Icon shape={ICONS.layers} />
        <span>{`Searched ${searchedMeetings} meetings \u00b7 used ${sourcesLabel(used)}`}</span>
        <Icon shape={ICONS.chevron} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && <TraceLines state="done" foundMeetings={foundMeetings} reading={reading} question={question} />}
    </div>
  );
}
