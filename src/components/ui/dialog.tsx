"use client"

import * as React from "react"
import { cn } from "cn"

// The dialog is a native modal <dialog>: showModal gives the focus trap, the inert background, the
// Escape key and the top layer without a positioning library or an inline style. On phones it rises
// from the bottom; from 768 px it centres. Focus moves to the title and the caller restores the
// trigger.

const TITLE_ID = "join-dialog-title"

interface DialogProps {
  open: boolean
  title: string
  onOpenChange: (open: boolean) => void
  children?: React.ReactNode
  footer?: React.ReactNode
  className?: string
  testId?: string
  state?: string
  when?: string
  /** A destructive confirmation is an alertdialog; everything else is a dialog. */
  role?: "dialog" | "alertdialog"
}

function Dialog({ open, title, onOpenChange, children, footer, className, testId, state, when, role = "dialog" }: DialogProps) {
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
      aria-labelledby={TITLE_ID}
      aria-modal="true"
      role={role}
      data-slot="dialog"
      data-testid={testId}
      data-state={state}
      data-when={when}
      data-ready="true"
      className={cn(
        "fixed inset-0 m-0 mt-auto max-h-[calc(100%-var(--space-8))] w-full max-w-[var(--layout-dialog)] overflow-y-auto overscroll-contain rounded-t-[var(--radius-xl)] border-0 bg-surface-raised p-0 text-text shadow-[var(--shadow-lg)] backdrop:bg-scrim md:m-auto md:max-h-[calc(100%-var(--space-16))] md:rounded-[var(--radius-xl)]",
        className,
      )}
    >
      <header className="flex items-start justify-between gap-4 px-5 pb-2 pt-6 md:px-8 md:pt-8">
        <h2
          id={TITLE_ID}
          ref={titleRef}
          tabIndex={-1}
          className="font-heading text-h2 font-normal leading-heading text-text focus:outline-none"
        >
          {title}
        </h2>
        <button
          type="button"
          aria-label="Close the dialog"
          onClick={() => onOpenChange(false)}
          className="grid size-11 shrink-0 place-items-center rounded-full text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <div className="grid gap-4 px-5 pb-5 pt-3 md:px-8 md:pb-6">{children}</div>
      {footer && (
        <footer className="sticky bottom-0 flex flex-wrap-reverse items-center justify-end gap-3 border-t border-border bg-surface-raised px-5 py-4 md:px-8 md:pb-6">
          {footer}
        </footer>
      )}
    </dialog>
  )
}

export { Dialog, TITLE_ID }
