"use client";

// The shared chrome of the four settings screens (S-21 to S-24): the page heading with the workspace
// name, the settings pill nav, the loading label, the error card with its request id, the toast and
// the icons. One copy for four pages keeps the settings area consistent with the shell.
import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const SETTINGS_LINKS = [
  { href: "/app/settings/workspace", label: "Workspace" },
  { href: "/app/settings/members", label: "Members" },
  { href: "/app/settings/privacy", label: "Privacy" },
  { href: "/app/settings/usage", label: "Usage" },
  { href: "/app/settings/delivery", label: "Delivery" },
] as const;

export const ICONS = {
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.4 2.4 4.6-4.8" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5M12 16h.01" />
    </>
  ),
  retry: (
    <>
      <path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" />
      <path d="M18 3.5v4h-4M6 20.5v-4h4" />
    </>
  ),
  offline: (
    <path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" />
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  trash: (
    <>
      <path d="M5 7h14M10 7V5h4v2M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7" />
    </>
  ),
  download: <path d="M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />,
  edit: (
    <>
      <path d="M15.5 5.5 18.5 8.5 9 18H6v-3z" />
      <path d="m13.5 7.5 3 3" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="9" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 6.2a3 3 0 0 1 0 5.6M17 14.2a5.5 5.5 0 0 1 3.5 4.8" />
    </>
  ),
  envelope: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="m4.5 7 7.5 6 7.5-6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  dots: <path d="M6 12h.01M12 12h.01M18 12h.01" />,
  gauge: (
    <>
      <path d="M4.5 16a8 8 0 1 1 15 0" />
      <path d="m12 13 3.5-4.5" />
      <circle cx="12" cy="13.5" r="1.2" />
    </>
  ),
  chevron: <path d="m6 9 6 6 6-6" />,
} as const;

export function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-5 shrink-0", className)}
      aria-hidden="true"
    >
      {shape}
    </svg>
  );
}

export function SettingsHeading({ workspaceName, hydrated }: { workspaceName: string | null; hydrated: boolean }) {
  return (
    <header className="grid gap-2">
      <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">
        Settings
      </h1>
      {workspaceName ? (
        <p className="text-base text-text-muted">{workspaceName}</p>
      ) : (
        <span className={cn("block h-4 w-32 rounded bg-skeleton", hydrated && "bg-skeleton")} aria-hidden="true" />
      )}
    </header>
  );
}

export function SettingsNav({ current }: { current: string }) {
  return (
    <nav aria-label="Settings" className="flex flex-wrap gap-2">
      {SETTINGS_LINKS.map((item) => {
        const active = item.href === current;
        return (
          <a
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium text-text-muted no-underline",
              active && "bg-action text-action-text",
            )}
          >
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}

export function SettingsLoadingLabel({ label }: { label: string }) {
  return (
    <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
      <span
        className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
        aria-hidden="true"
      />
      {label}
    </p>
  );
}

export function SettingsError({
  title,
  message,
  requestId,
  onRetry,
}: {
  title: string;
  message: string;
  requestId: string | null;
  onRetry: () => void;
}) {
  return (
    <Card className="gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0">
      <div className="grid justify-items-start gap-3 px-5 py-10 md:px-8 md:py-12">
        <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
          <Icon shape={ICONS.offline} className="size-7" />
        </div>
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">{title}</h2>
        <p className="max-w-[48ch] text-base leading-relaxed text-text-muted">{message}</p>
        <Button variant="outline" className="mt-1 min-h-11 rounded-full px-4 text-sm font-semibold" onClick={onRetry}>
          <Icon shape={ICONS.retry} className="size-4" />
          Try again
        </Button>
        {requestId && (
          <p className="font-mono text-meta text-text-muted">
            Request ID <span className="text-text">{requestId}</span>
          </p>
        )}
      </div>
    </Card>
  );
}

export function SettingsToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      data-testid="settings-toast"
      role="status"
      className="pointer-events-auto fixed inset-x-4 bottom-24 z-[60] mx-auto flex w-[min(100%,420px)] flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-action px-4 py-3 text-sm text-action-text shadow-[var(--shadow-lg)] md:inset-x-auto md:bottom-8 md:right-8"
    >
      {message}
    </div>
  );
}

export function SettingsCard({
  children,
  className,
  ...rest
}: React.ComponentProps<"div"> & { className?: string }) {
  return (
    <Card
      className={cn("gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0", className)}
      {...rest}
    >
      {children}
    </Card>
  );
}

export function SettingsCardHeader({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="grid gap-1 px-5 pt-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="text-sm leading-snug text-text-muted">{description}</p>}
    </div>
  );
}

/** "maya.okafor@fennellabs.io" -> "MO", the member and session avatar. */
export function initialsOf(name: string, email: string | null = null): string {
  const source = name.trim() || email || "Member";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0]!.charAt(0);
    const last = parts[parts.length - 1]!.charAt(0);
    return `${first}${last}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
