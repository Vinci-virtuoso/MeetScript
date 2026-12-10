"use client"

import * as React from "react"
import { cn } from "cn"

interface SwitchProps extends Omit<React.ComponentProps<"button">, "onChange" | "role"> {
  checked?: boolean
  onCheckedChange?: (checked: boolean) => void
}

// One switch: a 46 by 28 track with a 22 px knob, the whole button a 44 px touch target on phones.
// Space toggles it, the name describes the on state (the caller passes a label), and the track is
// the ink action token when on against the control border token when off, never colour alone.
function Switch({ checked = false, onCheckedChange, className, disabled, ...props }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        "relative h-11 w-[46px] shrink-0 cursor-pointer rounded-full p-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 top-1/2 h-7 -translate-y-1/2 rounded-full transition-colors",
          checked ? "bg-action" : "bg-border-control",
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-[3px] top-1/2 size-[22px] -translate-y-1/2 rounded-full bg-surface-raised shadow-xs transition-transform",
          checked && "translate-x-[18px]",
        )}
      />
    </button>
  )
}

export { Switch }
