"use client";

import * as React from "react";
import { ReceiptStub } from "@/components/ReceiptStub";
import { shortDay } from "@/lib/format";
import type { ChatMessage, ChatSource } from "@/schemas/chat";

function sourceHref(source: ChatSource): string {
  return `/app/meetings/${source.meetingId}?tab=transcript&segment=${source.seconds}`;
}

function candidatesLabel(count: number): string {
  if (count === 2) return "Show the two meetings";
  if (count === 1) return "Show the meeting";
  return "Show the meetings";
}

function SourceChips({ sources }: { sources: ChatSource[] }) {
  if (sources.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle">
      {sources.map((source) => (
        <ReceiptStub key={`${source.meetingId}-${source.segmentId}`} seconds={source.seconds} href={sourceHref(source)} label={source.meetingTitle} />
      ))}
    </span>
  );
}

function NoEvidence({ message }: { message: ChatMessage }) {
  const [open, setOpen] = React.useState(false);
  const candidates = message.candidates ?? [];
  return (
    <div className="grid gap-3">
      <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-dashed border-border-control px-4 py-3 text-sm text-text-muted">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 size-5 shrink-0" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        <span>{message.body}</span>
      </div>
      {candidates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-control px-4 text-sm font-semibold text-text transition-colors hover:bg-surface-subtle min-[768px]:min-h-9"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            {candidatesLabel(candidates.length)}
          </button>
        </div>
      )}
      {open && candidates.length > 0 && (
        <ul className="grid gap-1">
          {candidates.map((candidate) => (
            <li key={candidate.meetingId}>
              <a href={`/app/meetings/${candidate.meetingId}`} className="inline-flex min-h-11 items-center text-sm font-medium text-link underline underline-offset-4">
                {candidate.meetingTitle}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * One chat message. A user question is the ink bubble; an assistant answer is prose with its receipt
 * stubs, an explicit abstention when the server found no evidence, and a quiet streaming marker that
 * never moves. The full source list lives in the Sources panel beside the thread.
 */
export function Message({ message, streaming = false }: { message: ChatMessage; streaming?: boolean }) {
  if (message.role === "user") {
    return (
      <div className="grid max-w-[72ch] justify-self-end" data-message-role="user">
        <div className="rounded-[var(--radius-lg)_var(--radius-lg)_var(--radius-xs)_var(--radius-lg)] bg-action px-4 py-3 leading-snug text-action-text [overflow-wrap:anywhere]">
          {message.body}
        </div>
      </div>
    );
  }

  if (message.abstained) {
    return (
      <div className="grid max-w-[72ch] gap-3" data-message-role="assistant">
        <NoEvidence message={message} />
      </div>
    );
  }

  return (
    <div className="grid max-w-[72ch] gap-3" data-message-role="assistant">
      <p className="max-w-[68ch] whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">
        {message.body}
        {message.sources.length > 0 && (
          <>
            {" "}
            <SourceChips sources={message.sources} />
          </>
        )}
        {streaming && <span className="ml-1 inline-block h-4 w-1 translate-y-0.5 bg-text" aria-hidden="true" />}
      </p>
    </div>
  );
}

/** One card in the Sources panel: the meeting, its receipt stub, the exact quote and who said it. */
export function SourceCard({ source }: { source: ChatSource }) {
  return (
    <li className="grid gap-2 rounded-[var(--radius-md)] border border-border bg-surface-raised p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="font-semibold [overflow-wrap:anywhere]">{source.meetingTitle}</b>
        <ReceiptStub seconds={source.seconds} href={sourceHref(source)} label={source.meetingTitle} />
      </div>
      <blockquote className="leading-relaxed text-text">&ldquo;{source.quote}&rdquo;</blockquote>
      <span className="text-caption text-text-muted">
        {source.speaker ?? "Unknown speaker"}
        {source.date ? ` \u00b7 ${shortDay(source.date)}` : ""}
      </span>
    </li>
  );
}
