"use client"

import * as React from "react"
import { cn } from "cn"

interface CheckboxProps extends Omit<React.ComponentProps<"input">, "type" | "onChange"> {
  checked?: boolean
  onCheckedChange?: (checked: boolean) => void
}

// One 22 px box with an ink fill when checked and a real check mark drawn in the action text token.
// The label around it is the whole hit area; Space toggles it and the focus ring is the token ring.
function Checkbox({ checked, onCheckedChange, className, ...props }: CheckboxProps) {
  return (
    <span className={cn("relative inline-grid size-[22px] shrink-0 place-items-center", className)}>
      <input
        type="checkbox"
        data-slot="checkbox"
        checked={checked}
        onChange={(event) => onCheckedChange?.(event.target.checked)}
        className="peer size-[22px] cursor-pointer appearance-none rounded-[var(--radius-xs)] border border-border-control bg-surface-raised transition-colors checked:border-action checked:bg-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger"
        {...props}
      />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="pointer-events-none absolute size-3.5 text-action-text opacity-0 peer-checked:opacity-100"
      >
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    </span>
  )
}

export { Checkbox }
