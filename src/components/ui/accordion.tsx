"use client";

// The landing FAQ. One trigger per question, a hidden panel bound by aria-controls, and the chevron
// turning 180 degrees on open. The first answer is open, as the mockup draws it. The component is a
// single React root behind its own ErrorBoundary, like every other MeetScript island.
import * as React from "react";
import { cn } from "cn";
import { ErrorBoundary } from "@/components/ErrorBoundary";

export interface AccordionItem {
  /** The stable id, used for the trigger and the panel ids. */
  id: string;
  question: string;
  answer: string;
}

interface Props {
  items: AccordionItem[];
  /** The item open on first render. */
  defaultOpen?: string;
}

function AccordionList({ items, defaultOpen }: Props) {
  const [open, setOpen] = React.useState<string | null>(defaultOpen ?? null);

  return (
    <div className="border-t border-border" data-testid="faq" data-ready="true">
      {items.map((item) => {
        const expanded = open === item.id;
        return (
          <div data-motion="FAQ item" className="border-b border-border" key={item.id}>
            <h3>
              <button
                type="button"
                id={`${item.id}-trigger`}
                aria-expanded={expanded}
                aria-controls={`${item.id}-panel`}
                onClick={() => setOpen(expanded ? null : item.id)}
                className="flex min-h-16 w-full cursor-pointer items-center justify-between gap-4 border-0 bg-transparent py-4 text-left text-lead font-medium text-text"
              >
                {item.question}
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={cn(
                    "size-5 shrink-0 transition-transform duration-200",
                    expanded && "rotate-180",
                  )}
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </h3>
            <div
              id={`${item.id}-panel`}
              role="region"
              aria-labelledby={`${item.id}-trigger`}
              hidden={!expanded}
              className="max-w-[var(--layout-prose)] pb-5 text-base leading-normal text-text-muted"
            >
              <p>{item.answer}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The FAQ island: the ErrorBoundary keeps a failed render from taking the landing with it. */
export function Accordion({ items, defaultOpen }: Props) {
  return (
    <ErrorBoundary component="Accordion">
      <AccordionList items={items} defaultOpen={defaultOpen} />
    </ErrorBoundary>
  );
}
