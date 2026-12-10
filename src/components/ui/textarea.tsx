"use client"

import * as React from "react"
import { cn } from "cn"

// The action notes field: 16 px text (stops iOS zoom), a token control edge and the shared focus
// ring. It grows vertically only, never horizontally.
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "min-h-28 w-full resize-y rounded-[var(--radius-md)] border border-border-control bg-surface-raised px-4 py-3 text-base leading-normal text-text placeholder:text-text-muted hover:border-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-muted aria-invalid:border-danger aria-invalid:shadow-[inset_0_0_0_1px_var(--color-danger)]",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
