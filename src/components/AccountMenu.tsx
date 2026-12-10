"use client";

import * as React from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { cn } from "@/lib/utils";
import { applyTheme, readTheme, storeTheme, type Theme } from "../scripts/theme";
import { loadSession, signOut, subscribeSession, type SessionState } from "@/lib/auth-client";
import { APP_NAV } from "../site";

const APP_LINKS = APP_NAV.filter((page) => page.path !== "/app/actions");

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function initialsFor(email: string): string {
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}` : local.slice(0, 2);
  return (letters || "MS").toUpperCase();
}

const THEMES: Array<{ value: Theme; label: string; path: string }> = [
  { value: "light", label: "Light", path: "M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" },
  { value: "dark", label: "Dark", path: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" },
  { value: "system", label: "System", path: "M9 20h6M12 16.5V20" },
];

const ACCOUNT_ITEMS = [
  { kind: "link", href: "/account", label: "Account", icon: <Icon path="M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 19.5a7 7 0 0 1 14 0" /> },
  { kind: "link", href: "/app/agent", label: "Your agent", icon: <Icon path="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM15.5 12v1.25a2.25 2.25 0 0 0 4.5 0V12a8 8 0 1 0-3.2 6.4" /> },
  { kind: "link", href: "/app/settings/workspace", label: "Workspace settings", icon: <Icon path="M5 7h9M18 7h1M5 17h3M12 17h7M16 5v4M10 15v4" /> },
];

function AccountMenuBody({ next }: { next: string }) {
  const [session, setSession] = React.useState<SessionState>({ status: "loading" });
  const [ready, setReady] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [theme, setTheme] = React.useState<Theme>("system");
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const menuId = React.useId();

  React.useEffect(() => {
    setReady(true);
    setTheme(readTheme());
    const unsubscribe = subscribeSession(setSession);
    void loadSession();
    return unsubscribe;
  }, []);

  const close = React.useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) window.setTimeout(() => triggerRef.current?.focus(), 0);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menuRef.current?.contains(target) || triggerRef.current?.contains(target))) return;
      close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, close]);

  React.useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"],[role="menuitemradio"]');
    first?.focus();
  }, [open]);

  function menuItems(): HTMLElement[] {
    return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"],[role="menuitemradio"]') ?? []);
  }

  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const list = menuItems();
    const current = list.indexOf(document.activeElement as HTMLElement);
    const focusAt = (index: number) => {
      if (list.length === 0) return;
      const wrapped = (index + list.length) % list.length;
      list[wrapped]?.focus();
    };
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusAt(current + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusAt(current - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusAt(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusAt(list.length - 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab") {
      close(false);
    }
  }

  function chooseTheme(value: Theme): void {
    setTheme(value);
    storeTheme(value);
    applyTheme(value);
  }

  const wrapperProps = { "data-testid": "account-menu", "data-ready": ready ? "true" : undefined } as const;

  if (session.status === "loading") {
    return (
      <div {...wrapperProps} className="flex items-center">
        <span aria-hidden="true" data-testid="account-loading" className="block size-11 rounded-full bg-surface-subtle" />
      </div>
    );
  }

  if (session.status === "signed-out") {
    return (
      <div {...wrapperProps} className="flex items-center gap-2">
        <div data-testid="account-signed-out" className="contents">
        <a
          href={`/sign-in?next=${encodeURIComponent(next)}`}
          data-testid="account-sign-in"
          className="hidden min-h-11 items-center rounded-md px-3 text-base font-medium text-text underline-offset-4 hover:underline md:inline-flex"
        >
          Sign in
        </a>
        <a
          href={`/sign-in?intent=signup&next=${encodeURIComponent(next)}`}
          data-testid="account-sign-up"
          className="inline-flex min-h-11 items-center rounded-full border border-border-control px-4 text-sm font-semibold text-text transition-colors hover:bg-surface-subtle"
        >
          Sign up
        </a>
        </div>
      </div>
    );
  }

  const email = session.user.email;

  return (
    <div {...wrapperProps} className="relative flex items-center gap-2">
      <div data-testid="account-signed-in" className="flex items-center gap-1">
        <a
          href="/app"
          className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-text underline-offset-4 hover:underline min-[1200px]:hidden"
        >
          Open your notebook
        </a>
        <nav className="hidden items-center gap-1 min-[1200px]:flex" aria-label="Your notebook">
          {APP_LINKS.map((page) => (
            <a
              key={page.path}
              href={page.path}
              className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-text-muted transition-colors hover:bg-surface-subtle hover:text-text"
            >
              {page.label ?? page.title}
            </a>
          ))}
        </nav>
      </div>
      <button
        ref={triggerRef}
        type="button"
        data-testid="account-trigger"
        aria-label={`Account menu for ${email}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="grid size-11 place-items-center rounded-full border border-border-control bg-surface-subtle text-sm font-semibold tracking-label text-text transition-colors hover:bg-surface-selected"
      >
        <span aria-hidden="true">{initialsFor(email)}</span>
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKeyDown}
          className="absolute right-3 top-[calc(100%+8px)] z-50 grid w-[min(88vw,320px)] gap-1 rounded-[var(--radius-md)] border border-border bg-surface-raised p-1 shadow-[var(--shadow-md)] md:right-6"
        >
          <div aria-hidden="true" className="grid gap-0.5 px-3 py-2">
            <b className="text-sm font-semibold [overflow-wrap:anywhere] text-text">{email}</b>
            <span className="text-sm text-text-muted">Signed in</span>
          </div>
          <div role="separator" className="my-1 h-px bg-border" />
          {ACCOUNT_ITEMS.map((item) => (
            <a
              key={item.label}
              role="menuitem"
              tabIndex={-1}
              href={item.href}
              onClick={() => close(false)}
              className="flex min-h-11 items-center gap-3 rounded-[var(--radius-sm)] px-3 text-sm text-text hover:bg-surface-subtle"
            >
              {item.icon}
              {item.label}
            </a>
          ))}
          <div role="separator" className="my-1 h-px bg-border" />
          <div aria-hidden="true" className="px-3 pt-2 pb-1 text-sm text-text-muted">
            Theme
          </div>
          <div role="group" aria-label="Theme" className="flex items-center gap-1 px-1 pb-1">
            {THEMES.map((item) => (
              <button
                key={item.value}
                type="button"
                role="menuitemradio"
                aria-checked={theme === item.value}
                tabIndex={-1}
                onClick={() => chooseTheme(item.value)}
                className={cn(
                  "inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-medium transition-colors",
                  theme === item.value ? "bg-surface-raised text-text shadow-[var(--shadow-xs)]" : "text-text-muted hover:bg-surface-subtle hover:text-text",
                )}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0" aria-hidden="true">
                  {item.value === "light" ? <circle cx="12" cy="12" r="3.5" /> : null}
                  <path d={item.path} />
                  {item.value === "system" ? <rect x="3.5" y="4.5" width="17" height="12" rx="2" /> : null}
                </svg>
                {item.label}
              </button>
            ))}
          </div>
          <div role="separator" className="my-1 h-px bg-border" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={async () => {
              close(false);
              await signOut();
              location.assign("/signed-out");
            }}
            className="flex min-h-11 items-center gap-3 rounded-[var(--radius-sm)] px-3 text-sm text-text hover:bg-surface-subtle"
          >
            <Icon path="M14.5 4.5H18a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-3.5M10 8l-4 4 4 4M6 12h9.5" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** The public shell's account control: Sign in and Sign up when signed out; the notebook links and the
 * account menu when signed in. Sign out lands on /signed-out (S-9), a static page, because the landing is
 * prerendered and cannot read a query string on the server. */
export function AccountMenu({ next }: { next: string }) {
  return (
    <ErrorBoundary component="AccountMenu">
      <AccountMenuBody next={next} />
    </ErrorBoundary>
  );
}
