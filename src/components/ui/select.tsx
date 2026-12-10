"use client"

import * as React from "react"
import { cn } from "cn"

export interface SelectItem {
  value: string
  label: string
}

interface SelectProps {
  value: string
  items: SelectItem[]
  onValueChange: (value: string) => void
  /** The id of the visible label; the trigger takes its accessible name from it. */
  labelId?: string
  id?: string
  disabled?: boolean
  className?: string
  /** Keep the open list in flow (the action drawer) instead of overlaying what follows. */
  inline?: boolean
}

// A listbox select on a real button: arrows move between options, Enter or Space picks, Escape
// closes and returns focus to the trigger. No native <select> (the design forbids it) and no inline
// positioning style.
function Select({ value, items, onValueChange, labelId, id, disabled, className, inline = false }: SelectProps) {
  const [open, setOpen] = React.useState(false)
  const wrapperRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const optionRefs = React.useRef<Array<HTMLLIElement | null>>([])
  const generatedId = React.useId()
  const listId = `${generatedId}-list`
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  )
  const selected = items[selectedIndex]

  const focusOption = React.useCallback(
    (index: number) => {
      const bounded = Math.min(Math.max(index, 0), items.length - 1)
      optionRefs.current[bounded]?.focus()
    },
    [items.length],
  )

  React.useEffect(() => {
    if (open) focusOption(selectedIndex)
  }, [open, selectedIndex, focusOption])

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [open])

  function choose(next: string): void {
    onValueChange(next)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function onTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      setOpen(true)
    } else if (event.key === "Escape" && open) {
      event.preventDefault()
      setOpen(false)
    }
  }

  function onOptionKeyDown(event: React.KeyboardEvent<HTMLLIElement>, index: number): void {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      focusOption(index + 1)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      focusOption(index - 1)
    } else if (event.key === "Home") {
      event.preventDefault()
      focusOption(0)
    } else if (event.key === "End") {
      event.preventDefault()
      focusOption(items.length - 1)
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      const item = items[index]
      if (item) choose(item.value)
    } else if (event.key === "Escape") {
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    } else if (event.key === "Tab") {
      setOpen(false)
    }
  }

  return (
    <div ref={wrapperRef} className={cn("relative min-w-0", className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onTriggerKeyDown}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border-control bg-surface-raised px-4 text-left text-base text-text transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-muted"
      >
        <span className="truncate">{selected?.label ?? ""}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          className={cn(
            "z-[var(--z-dropdown)] mt-1 grid w-full gap-0.5 rounded-[var(--radius-md)] border border-border bg-surface-raised p-1 shadow-[var(--shadow-md)]",
            inline ? "relative" : "absolute",
          )}
        >
          {items.map((item, index) => (
            <li
              key={item.value}
              ref={(node) => {
                optionRefs.current[index] = node
              }}
              role="option"
              aria-selected={item.value === value}
              tabIndex={-1}
              onClick={() => choose(item.value)}
              onKeyDown={(event) => onOptionKeyDown(event, index)}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-3 text-sm text-text outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring aria-selected:bg-surface-selected aria-selected:font-medium"
            >
              {item.label}
              {item.value === value && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0" aria-hidden="true">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { Select }
