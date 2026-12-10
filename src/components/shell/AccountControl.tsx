"use client";

import * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { loadSession, signOut, subscribeSession, type SessionState } from "@/lib/auth-client";

function initials(email: string): string {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._+-]/).filter(Boolean);
  const letters = (parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : local.slice(0, 2)).toUpperCase();
  return letters;
}

/** The application shell's account control: the initials avatar and the account menu. The raw
 * email stays inside the menu and on the account page, never in the top bar. */
export function AccountControl({ next }: { next: string }) {
  const [session, setSession] = React.useState<SessionState>({ status: "loading" });

  React.useEffect(() => {
    const unsubscribe = subscribeSession(setSession);
    void loadSession();
    return unsubscribe;
  }, []);

  if (session.status === "loading") {
    return <Skeleton className="size-11 rounded-full" aria-hidden="true" />;
  }

  if (session.status === "signed-out") {
    return (
      <a
        href={`/sign-in?next=${encodeURIComponent(next)}`}
        className="inline-flex min-h-11 items-center rounded-full border border-border-control px-4 text-sm font-semibold text-text no-underline"
      >
        Sign in
      </a>
    );
  }

  async function leave(): Promise<void> {
    await signOut();
    location.assign("/");
  }

  return (
    <details className="relative">
      <summary
        aria-label="Account menu"
        className="grid size-11 cursor-pointer list-none place-items-center rounded-full bg-surface-selected text-xs font-semibold tracking-label text-text marker:content-none [&::-webkit-details-marker]:hidden"
      >
        {initials(session.user.email)}
      </summary>
      <div className="absolute right-0 top-[calc(100%+var(--space-2))] z-30 grid min-w-60 gap-1 rounded-md border border-border bg-surface-raised p-1 shadow-pop">
        <p className="min-w-0 px-3 pb-2 pt-3 text-sm text-text-muted [overflow-wrap:anywhere]">{session.user.email}</p>
        <a href="/account" className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm text-text no-underline hover:bg-surface-subtle">
          Account
        </a>
        <a href="/app/agent" className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm text-text no-underline hover:bg-surface-subtle">
          Your agent
        </a>
        <a href="/app/settings/workspace" className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm text-text no-underline hover:bg-surface-subtle">
          Workspace settings
        </a>
        <button type="button" onClick={leave} className="inline-flex min-h-11 items-center rounded-sm px-3 text-left text-sm text-text hover:bg-surface-subtle">
          Sign out
        </button>
      </div>
    </details>
  );
}
