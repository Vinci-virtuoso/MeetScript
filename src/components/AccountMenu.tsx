"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadSession, signOut, subscribeSession, type SessionState } from "@/lib/auth-client";
import { APP_NAV } from "../site";

const APP_LINKS = APP_NAV.filter((page) => page.path !== "/app/actions");

function initials(email: string): string {
  return email.slice(0, 2).toUpperCase();
}

/** The public header's account group: Sign in and Sign up signed out, app links and the account
 * menu signed in. The raw email stays inside the menu and on the account page, never in the nav. */
export function AccountMenu({ next }: { next: string }) {
  const [session, setSession] = React.useState<SessionState>({ status: "loading" });

  React.useEffect(() => {
    const unsubscribe = subscribeSession(setSession);
    void loadSession();
    return unsubscribe;
  }, []);

  if (session.status === "loading") {
    return <Skeleton className="h-11 w-28" aria-hidden="true" data-testid="account-loading" />;
  }

  if (session.status === "signed-out") {
    return (
      <div className="flex items-center gap-2" data-testid="account-signed-out" data-ready="true">
        <a
          href={`/sign-in?next=${encodeURIComponent(next)}`}
          className="hidden min-h-11 items-center px-3 text-sm font-medium text-text underline-offset-4 hover:underline md:inline-flex"
        >
          Sign in
        </a>
        <Button
          render={<a href={`/sign-in?intent=signup&next=${encodeURIComponent(next)}`} />}
          variant="outline"
          className="min-h-11 rounded-full border-border-control px-5"
          data-testid="account-sign-up"
        >
          Sign up
        </Button>
      </div>
    );
  }

  async function leave(): Promise<void> {
    await signOut();
    location.assign("/");
  }

  return (
    <div className="flex items-center gap-2" data-testid="account-signed-in" data-ready="true">
      <a
        href="/app"
        className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-text underline-offset-4 hover:underline min-[1200px]:hidden"
      >
        Open your notebook
      </a>
      <div className="hidden items-center gap-1 min-[1200px]:flex" aria-label="Your notebook">
        {APP_LINKS.map((page) => (
          <a
            key={page.path}
            href={page.path}
            className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-text-muted transition-colors hover:bg-surface-subtle hover:text-text"
          >
            {page.label ?? page.title}
          </a>
        ))}
      </div>
      <details className="relative" data-testid="account-menu">
        <summary
          aria-label="Account menu"
          className="grid size-11 cursor-pointer list-none place-items-center rounded-full bg-surface-selected text-xs font-semibold tracking-label text-text marker:content-none [&::-webkit-details-marker]:hidden"
        >
          {initials(session.user.email)}
        </summary>
        <div className="absolute right-0 top-[calc(100%+var(--space-2))] z-30 grid min-w-60 gap-1 rounded-md border border-border bg-surface-raised p-1 shadow-pop">
          <p className="min-w-0 [overflow-wrap:anywhere] px-3 pb-2 pt-3 text-sm text-text-muted">{session.user.email}</p>
          <a href="/account" className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm text-text hover:bg-surface-subtle">
            Account
          </a>
          <a href="/app/agent" className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm text-text hover:bg-surface-subtle">
            Your agent
          </a>
          <a href="/app/settings/workspace" className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm text-text hover:bg-surface-subtle">
            Workspace settings
          </a>
          <button
            type="button"
            onClick={leave}
            className="inline-flex min-h-11 items-center rounded-sm px-3 text-left text-sm text-text hover:bg-surface-subtle"
          >
            Sign out
          </button>
        </div>
      </details>
    </div>
  );
}
