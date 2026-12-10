"use client"

import * as React from "react"
import { cn } from "cn"

// The edit drawer is a native modal <dialog>: showModal gives the focus trap, the inert background,
// the Escape key and the top layer without a positioning library or an inline style. It enters from
// the end edge; on phones it fills the width, from 768 px it is a 440 px panel.
const SHEET_TITLE_ID = "action-sheet-title"

interface SheetProps {
  open: boolean
  title: string
  onOpenChange: (open: boolean) => void
  children?: React.ReactNode
  footer?: React.ReactNode
  side?: "end" | "start"
  testId?: string
  footerClassName?: string
}

function Sheet({ open, title, onOpenChange, children, footer, side = "end", testId, footerClassName }: SheetProps) {
  const ref = React.useRef<HTMLDialogElement>(null)
  const titleRef = React.useRef<HTMLHeadingElement>(null)

  React.useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      titleRef.current?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  React.useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const onCancel = (event: Event) => {
      event.preventDefault()
      onOpenChange(false)
    }
    dialog.addEventListener("cancel", onCancel)
    return () => dialog.removeEventListener("cancel", onCancel)
  }, [onOpenChange])

  return (
    <dialog
      ref={ref}
      aria-labelledby={SHEET_TITLE_ID}
      aria-modal="true"
      data-slot="sheet"
      data-side={side}
      data-testid={testId}
      data-ready="true"
      className={cn(
        "fixed inset-0 m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-0 text-text backdrop:bg-scrim",
        side === "end" ? "justify-items-end" : "justify-items-start",
      )}
    >
      <div className={cn("flex h-full min-h-0 w-full", side === "end" ? "justify-end" : "justify-start")}>
        <div
          className={cn(
            "flex h-full w-full flex-col overflow-y-auto overscroll-contain bg-surface-raised shadow-[var(--shadow-lg)]",
            side === "end" ? "border-l border-border md:max-w-[440px]" : "border-r border-border md:max-w-[320px]",
          )}
        >
          <header className="flex items-start justify-between gap-4 px-5 pb-2 pt-6">
            <h2
              id={SHEET_TITLE_ID}
              ref={titleRef}
              tabIndex={-1}
              className="font-heading text-h2 font-normal leading-heading text-text"
            >
              {title}
            </h2>
            <button
              type="button"
              aria-label="Close the editor"
              onClick={() => onOpenChange(false)}
              className="grid size-11 shrink-0 place-items-center rounded-full text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </header>
          <div className="grid gap-4 px-5 pb-5 pt-3">{children}</div>
          {footer && (
            <footer
              className={cn(
                "sticky bottom-0 flex flex-wrap-reverse items-center justify-end gap-3 border-t border-border bg-surface-raised px-5 py-4",
                footerClassName,
              )}
            >
              {footer}
            </footer>
          )}
        </div>
      </div>
    </dialog>
  )
}

export { Sheet, SHEET_TITLE_ID }
