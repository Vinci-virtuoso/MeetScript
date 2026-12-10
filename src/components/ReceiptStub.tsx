import * as React from "react";
import { cn } from "cn";

interface Props {
  /** The source offset in seconds; printed as mm:ss or h:mm:ss. */
  seconds: number;
  href: string;
  /** What the stub points at, for the accessible name. */
  label: string;
}

/**
 * The receipt stub: a dashed source chip that opens the exact transcript segment. Its accessible
 * name says "Source: 03:24 in the transcript of <meeting>"; the visible label stays the time.
 */
export function ReceiptStub({ seconds, href, label, current = false }: Props & { current?: boolean }): React.ReactElement {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const time = h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return (
    <a
      href={href}
      aria-label={`Source: ${time} in the transcript of ${label}`}
      aria-current={current ? "true" : undefined}
      className={cn(
        "relative inline-flex min-h-7 items-center gap-1 rounded-[var(--radius-xs)] border border-dashed border-border-control bg-surface px-2 font-mono text-meta tabular-nums text-text no-underline transition-colors",
        "before:absolute before:-inset-y-2 before:-inset-x-1 before:content-['']",
        "hover:border-solid hover:border-text focus-visible:border-solid focus-visible:border-text",
        current && "border-solid border-text bg-accent-subtle",
      )}
    >
      {time}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true">
        <path d="M7 17 17 7M8 7h9v9" />
      </svg>
    </a>
  );
}
