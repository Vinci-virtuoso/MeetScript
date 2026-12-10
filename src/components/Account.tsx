"use client";

import * as React from "react";
import { cn } from "cn";
import { AgentPrefsResponseSchema, AgentResponseSchema, type AgentDto } from "@/schemas/agent";
import { SessionListSchema, type SessionDto } from "@/schemas/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { apiFetch, loadSession, signInUrl, type SessionState } from "@/lib/auth-client";
import { date, deviceName, relativeTime } from "@/lib/format";
import { applyTheme, readTheme, storeTheme, type Theme } from "@/scripts/theme";

type DataState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; agent: AgentDto | null; sessions: SessionDto[] };

const ICONS = {
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  desktop: <><rect x="5" y="5" width="14" height="10" rx="1.5" /><path d="M3 18.5h18" /></>,
  phone: <><rect x="7" y="3.5" width="10" height="17" rx="2.5" /><path d="M11 17.5h2" /></>,
  signout: <><path d="M14.5 4.5H18a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-3.5M10 8l-4 4 4 4M6 12h9.5" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  warn: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5M12 16h.01" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

function Panel({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <Card className={cn("gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0", className)} {...props}>
      {children}
    </Card>
  );
}

function PanelHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5 md:px-6 md:pt-6">
      <h2 className="text-base font-semibold leading-snug text-text">{title}</h2>
      {children}
    </div>
  );
}

function initials(email: string): string {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._+-]/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : local.slice(0, 2)).toUpperCase();
}

function isPhone(userAgent: string | null): boolean {
  return Boolean(userAgent && /iPhone|iPad|Android/.test(userAgent));
}

function ThemeChoice() {
  const [theme, setTheme] = React.useState<Theme>("system");
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const stored = readTheme();
    setTheme(stored);
    applyTheme(stored);
    setReady(true);
  }, []);

  function choose(next: string[]): void {
    const value = next[0];
    if (value !== "light" && value !== "dark" && value !== "system") return;
    setTheme(value);
    storeTheme(value);
    applyTheme(value);
  }

  return (
    <ToggleGroup aria-label="Theme" value={[theme]} onValueChange={choose} data-ready={ready ? "true" : undefined} data-testid="account-theme">
      <ToggleGroupItem value="light" aria-label="Light">Light</ToggleGroupItem>
      <ToggleGroupItem value="dark" aria-label="Dark">Dark</ToggleGroupItem>
      <ToggleGroupItem value="system" aria-label="System">System</ToggleGroupItem>
    </ToggleGroup>
  );
}

function ProfileCard({ session }: { session: Extract<SessionState, { status: "signed-in" }> }) {
  const { user } = session;
  return (
    <Panel>
      <PanelHead title="Profile" />
      <div className="grid gap-5 px-5 pb-5 pt-4 md:px-6">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-surface-selected text-base font-semibold tracking-label text-text">
            {initials(user.email)}
          </span>
          <div className="grid min-w-0 gap-1">
            <span className="text-base font-medium text-text [overflow-wrap:anywhere]">{user.email.split("@")[0]}</span>
            {user.createdAt ? <span className="font-mono text-meta text-text-muted">Member since {date(user.createdAt)}</span> : null}
          </div>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium text-text">Email</span>
          <p className="flex flex-wrap items-center gap-2 text-sm text-text">
            <span className="[overflow-wrap:anywhere]">{user.email}</span>
            <span className="inline-flex min-h-6 items-center gap-1 rounded-full bg-success-soft px-2 text-caption font-medium text-success">
              <Icon shape={ICONS.check} className="size-3.5" />
              Verified
            </span>
          </p>
        </div>
      </div>
    </Panel>
  );
}

function AgentPanel({ agent }: { agent: AgentDto | null }) {
  return (
    <Panel data-testid="agent-card">
      <PanelHead title="Your agent" />
      <div className="px-5 pb-5 pt-4 md:px-6">
        {agent ? (
          <div className="grid gap-3">
            <p className="text-sm text-text-muted [overflow-wrap:anywhere]">{agent.displayName}</p>
            <dl className="grid gap-3 text-sm">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                <dt className="text-text-muted">Address</dt>
                <dd className="text-right font-mono text-text [overflow-wrap:anywhere]">{agent.address}</dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                <dt className="text-text-muted">Status</dt>
                <dd className="text-right">
                  <span className="inline-flex min-h-6 items-center gap-1 rounded-full bg-success-soft px-2 text-caption font-medium text-success">
                    <Icon shape={ICONS.check} className="size-3.5" />
                    {agent.status === "ready" ? "Ready" : agent.status}
                  </span>
                </dd>
              </div>
              {agent.defaultWorkspaceName ? (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <dt className="text-text-muted">Default workspace</dt>
                  <dd className="text-right font-medium text-text [overflow-wrap:anywhere]">{agent.defaultWorkspaceName}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : (
          <p className="text-sm text-text-muted">No agent yet. Set it up to attend your meetings and write minutes.</p>
        )}
      </div>
      <div className="border-t border-border px-5 py-2 md:px-6">
        <a href="/app/agent" className="inline-flex min-h-11 items-center gap-2 font-medium text-text no-underline">
          {agent ? "Manage your agent" : "Set up your agent"}
          <Icon shape={ICONS.arrow} className="size-5" />
        </a>
      </div>
    </Panel>
  );
}

/** The recap failure email opt-in. Off for a new account; the write keeps the old state on failure. */
function RecapFailureSwitch({ agent }: { agent: AgentDto | null }) {
  const [on, setOn] = React.useState(agent?.recapFailureEmail ?? false);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState<boolean | null>(null);
  const labelId = "recap-failure-label";
  const descId = "recap-failure-desc";

  React.useEffect(() => {
    setOn(agent?.recapFailureEmail ?? false);
  }, [agent]);

  async function store(next: boolean): Promise<void> {
    setBusy(true);
    setFailed(null);
    try {
      const response = await apiFetch("/api/agent/prefs", { method: "PATCH", body: JSON.stringify({ recapFailureEmail: next }) });
      const { prefs } = AgentPrefsResponseSchema.parse(await response.json());
      setOn(prefs.recapFailureEmail);
    } catch {
      // The switch keeps the stored value and the cause sits under it with a retry.
      setFailed(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel data-testid="recap-failure-card">
      <PanelHead title="Email notifications" />
      <div className="px-5 pb-5 pt-4 md:px-6">
        <div className="flex min-h-11 items-center justify-between gap-4">
          <span id={labelId} className="text-sm font-medium leading-snug text-text">
            Email me when a recap cannot be sent
          </span>
          <Switch
            checked={on}
            disabled={busy}
            aria-labelledby={labelId}
            aria-describedby={descId}
            onCheckedChange={(next) => void store(next)}
          />
        </div>
        <p id={descId} className="pt-2 text-caption leading-normal text-text-muted">
          One email per failed recap, with the cause and a link to retry. Nothing else.
        </p>
        {failed !== null && (
          <div className="flex flex-wrap items-center gap-2 pt-3">
            {/* The live region carries only the sentence; the retry sits beside it, not inside. */}
            <span role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
              <Icon shape={ICONS.warn} className="mt-0.5 size-4" />
              <span>Unable to save the email notification setting. Check your connection and try again.</span>
            </span>
            <Button type="button" variant="outline" onClick={() => void store(failed)} className="gap-1 rounded-full">
              <Icon shape={ICONS.refresh} className="size-4" />
              Try again
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}

function DeviceRow({
  session,
  failed,
  onRevoke,
}: {
  session: SessionDto;
  failed: string | null;
  onRevoke: (session: SessionDto) => void;
}) {
  const name = deviceName(session.userAgent);
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 border-t border-border px-5 py-4 first:border-t-0 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:px-6">
      <span aria-hidden="true" className="grid size-10 place-items-center rounded-[var(--radius-sm)] bg-surface-subtle text-text">
        <Icon shape={isPhone(session.userAgent) ? ICONS.phone : ICONS.desktop} />
      </span>
      <div className="grid min-w-0 gap-1">
        <span className="font-medium text-text [overflow-wrap:anywhere]">{name}</span>
        <p className="text-sm text-text-muted">{session.current ? `This device · last used ${relativeTime(session.lastUsedAt)}` : `Last used ${relativeTime(session.lastUsedAt)}`}</p>
        {failed && (
          <span role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
            <Icon shape={ICONS.warn} className="mt-0.5 size-4" />
            <span>Unable to sign out this device. Check your connection and try again.</span>
          </span>
        )}
      </div>
      <div className="col-span-2 md:col-span-1">
        {session.current ? (
          <span className="inline-flex min-h-6 items-center rounded-full border border-border-control px-2 text-caption font-medium text-text">Current</span>
        ) : failed ? (
          <Button type="button" variant="outline" onClick={() => onRevoke(session)} className="gap-1 rounded-full">
            <Icon shape={ICONS.refresh} className="size-4" />
            Try again
          </Button>
        ) : (
          <Button type="button" variant="ghost" aria-label={`Sign out ${name}`} onClick={() => onRevoke(session)} className="rounded-full">
            Sign out
          </Button>
        )}
      </div>
    </li>
  );
}

function AccountReady({ session, agent, sessions, onRetry }: { session: Extract<SessionState, { status: "signed-in" }>; agent: AgentDto | null; sessions: SessionDto[]; onRetry: () => void }) {
  const [rows, setRows] = React.useState(sessions);
  const [failedId, setFailedId] = React.useState<string | null>(null);
  const [signOutError, setSignOutError] = React.useState("");

  React.useEffect(() => setRows(sessions), [sessions]);

  async function revoke(row: SessionDto): Promise<void> {
    setFailedId(null);
    try {
      await apiFetch(`/auth/web/sessions/${row.id}/revoke`, { method: "POST" });
      setRows((current) => current.filter((item) => item.id !== row.id));
    } catch {
      setFailedId(row.id);
    }
  }

  async function signOutEverywhere(): Promise<void> {
    setSignOutError("");
    try {
      await apiFetch("/auth/web/logout-all", { method: "POST" });
      location.assign("/");
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : "Check your connection and try again.");
    }
  }

  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Account</h1>
        <p className="max-w-[62ch] text-base leading-relaxed text-text-muted">Your profile, your agent and the devices that are signed in.</p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <ProfileCard session={session} />
        <AgentPanel agent={agent} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <RecapFailureSwitch agent={agent} />
        <Panel>
          <PanelHead title="Appearance" />
          <div className="grid gap-2 px-5 pb-5 pt-4 md:px-6">
            <span className="text-sm font-medium text-text">Theme</span>
            <ThemeChoice />
          </div>
        </Panel>
      </div>

      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5 md:px-6 md:pt-6">
          <div className="grid gap-1">
            <h2 className="text-base font-semibold leading-snug text-text">Signed-in devices</h2>
            <p className="text-sm text-text-muted">Signing out everywhere ends every session, including this one.</p>
          </div>
        </div>
        <ul className="mt-2 grid">
          {rows.length === 0 ? (
            <li className="px-5 py-4 text-sm text-text-muted md:px-6">No devices are signed in.</li>
          ) : (
            rows.map((row) => <DeviceRow key={row.id} session={row} failed={failedId === row.id ? failedId : null} onRevoke={(item) => void revoke(item)} />)
          )}
        </ul>
        {signOutError && (
          <p role="alert" className="px-5 pb-2 text-sm text-danger md:px-6">
            {signOutError}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4 md:px-6">
          <Button type="button" variant="outline" onClick={() => void signOutEverywhere()} className="gap-2 rounded-full border-danger text-danger">
            <Icon shape={ICONS.signout} className="size-5" />
            Sign out everywhere
          </Button>
        </div>
      </Panel>

      <Panel className="border-danger">
        <PanelHead title="Delete your account" />
        <div className="px-5 pb-5 pt-3 md:px-6">
          <p className="max-w-[62ch] text-sm leading-relaxed text-text">
            Deleting your account removes your agent, its meetings and their minutes. It is available once you transfer
            ownership of your workspace or delete the workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4 md:px-6">
          <Button type="button" variant="outline" disabled className="rounded-full border-danger text-danger">
            Delete account
          </Button>
          <a href="/app/settings/members" className="text-sm font-medium text-link underline underline-offset-4">
            Transfer ownership
          </a>
        </div>
      </Panel>
    </div>
  );
}

function AccountLoading() {
  return (
    <div className="grid gap-6" data-ready="true">
      <h1 className="sr-only">Account</h1>
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
        Loading your account...
      </p>
      <div aria-hidden="true" className="grid gap-6">
        <div className="grid gap-3">
          <Skeleton className="h-7 w-2/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-16 w-full" />
          </div>
          <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-16 w-full" />
          </div>
        </div>
        <div className="grid gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs">
          <Skeleton className="h-3 w-1/3" />
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-[var(--radius-sm)]" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-2/5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AccountError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Account</h1>
        <p className="max-w-[62ch] text-base leading-relaxed text-text-muted">Your profile, your agent and the devices that are signed in.</p>
      </header>
      <Panel>
        <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
            <Icon shape={ICONS.warn} className="size-7" />
          </span>
          <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load your account.</h2>
          <p className="max-w-[52ch] text-text-muted" role="alert">
            {message || "Check your connection and try again."}
          </p>
          <Button type="button" variant="outline" onClick={onRetry} className="gap-2 rounded-full px-5">
            <Icon shape={ICONS.refresh} className="size-5" />
            Try again
          </Button>
        </div>
      </Panel>
    </div>
  );
}

function AccountScreen() {
  const [session, setSession] = React.useState<SessionState>({ status: "loading" });
  const [state, setState] = React.useState<DataState>({ kind: "loading" });

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    const next = await loadSession();
    setSession(next);
    if (next.status === "signed-out") {
      location.replace(signInUrl("/account"));
      return;
    }
    if (next.status !== "signed-in") {
      setState({ kind: "loading" });
      return;
    }
    try {
      const response = await apiFetch("/api/me/sessions");
      const { sessions } = SessionListSchema.parse(await response.json());
      let agent: AgentDto | null = null;
      try {
        const agentResponse = await apiFetch("/api/agent");
        agent = AgentResponseSchema.parse(await agentResponse.json()).agent;
      } catch {
        agent = null;
      }
      setState({ kind: "ready", agent, sessions });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "" });
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const current = state.kind === "loading" ? "loading" : state.kind === "error" ? "error" : "default";
  return (
    <div data-testid="account-island" data-state={current} data-ready={state.kind === "loading" ? undefined : "true"}>
      {state.kind === "loading" && <AccountLoading />}
      {state.kind === "error" && <AccountError message={state.message} onRetry={() => void load()} />}
      {state.kind === "ready" && session.status === "signed-in" && (
        <AccountReady session={session} agent={state.agent} sessions={state.sessions} onRetry={() => void load()} />
      )}
    </div>
  );
}

export function Account() {
  return (
    <ErrorBoundary component="Account">
      <AccountScreen />
    </ErrorBoundary>
  );
}
