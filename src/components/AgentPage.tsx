"use client";

import * as React from "react";
import { cn } from "cn";
import {
  AgentPatchSchema,
  AgentResponseSchema,
  OrganizersResponseSchema,
  type AgentDto,
  type OrganizerPolicyDto,
} from "@/schemas/agent";
import { EmailSchema } from "@/schemas/auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { date } from "@/lib/format";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; agent: AgentDto | null; organizers: OrganizerPolicyDto[]; email: string };

type Tone = "success" | "warning" | "danger" | "neutral";
type Mode = "auto" | "ask";

const RECORDING_SUFFIX = " - recording";

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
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

const ICONS = {
  ready: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  warning: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  danger: <><circle cx="12" cy="12" r="8.5" /><path d="m6 6 12 12" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5M12 16h.01" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  dots: <><path d="M6 12h.01M12 12h.01M18 12h.01" /></>,
  check: <><path d="m5 12.5 4.5 4.5L19 7.5" /></>,
  people: <><circle cx="9" cy="9" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 6.2a3 3 0 0 1 0 5.6M17 14.2a5.5 5.5 0 0 1 3.5 4.8" /></>,
  offline: <><path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
} as const;

const TONES: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-surface-subtle text-text",
};

function statusOf(status: string): { label: string; tone: Tone; shape: React.ReactNode } {
  if (status === "ready") return { label: "Ready", tone: "success", shape: ICONS.ready };
  if (status === "suspended") return { label: "Suspended", tone: "danger", shape: ICONS.danger };
  if (status === "setup_required" || status === "setup-required") return { label: "Set up", tone: "warning", shape: ICONS.warning };
  return { label: status || "Unknown", tone: "neutral", shape: ICONS.info };
}

function StatusBadge({ status, onBand = false }: { status: string; onBand?: boolean }) {
  const info = statusOf(status);
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-caption font-medium",
        onBand ? "bg-band-text text-band" : TONES[info.tone],
      )}
    >
      <Icon shape={info.shape} className="size-3.5" />
      {info.label}
    </span>
  );
}

/** "priya.raman@example.com" -> "Priya Raman"; the address stays the source of truth. */
function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  return local
    .split(/[._+-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function initialsOf(name: string, email: string): string {
  const source = name.trim() || email;
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
      <Icon shape={ICONS.warning} className="mt-0.5 size-4" />
      {children}
    </p>
  );
}

function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <Card className={cn("gap-0 rounded-[var(--radius-lg)] border border-border bg-surface py-0 shadow-xs ring-0", className)}>
      {children}
    </Card>
  );
}

function PanelHead({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="grid gap-1 px-5 pb-4 pt-5 md:px-6 md:pt-6">
      <h2 className="text-base font-semibold leading-snug text-text">{title}</h2>
      {desc && <p className="text-sm text-text-muted">{desc}</p>}
    </div>
  );
}

function AgentHero({
  agent,
  email,
  onCopy,
  copied,
}: {
  agent: AgentDto;
  email: string;
  onCopy: () => void;
  copied: string | null;
}) {
  const created = agent.createdAt ? date(agent.createdAt) : null;
  return (
    <section aria-labelledby="agent-name" className="grid gap-5 rounded-[var(--radius-lg)] bg-band p-5 text-band-text md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex flex-wrap items-center gap-2 font-mono text-caption uppercase tracking-eyebrow text-band-muted">
          <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
          Your agent
        </p>
        <StatusBadge status={agent.status} onBand />
      </div>
      <h1
        id="agent-name"
        className="font-heading text-title-sm font-normal leading-title tracking-title text-band-text md:text-title"
      >
        {agent.displayName}
      </h1>
      <div className="flex flex-wrap items-center gap-3">
        {agent.addressStatus === "pending" ? <p>Your agent's address is being set up</p> : <>
        <span className="font-mono text-lead font-medium text-band-text [overflow-wrap:anywhere]">{agent.address}</span>
        <Button
          type="button"
          variant="outline"
          onClick={onCopy}
          className="gap-2 rounded-full border-band-muted bg-transparent text-band-text hover:bg-band-text hover:text-band"
        >
          <Icon shape={ICONS.copy} className="size-4" />
          Copy address
        </Button>
        </>}
      </div>
      {copied && (
        <p role="status" className="text-sm text-band-muted">
          {copied}
        </p>
      )}
      <p className="text-sm text-band-muted">
        Owned by {email}
        {created ? ` · created ${created}` : ""} · this address is never reused
      </p>
    </section>
  );
}

function OrganizerRow({
  organizer,
  userEmail,
  busy,
  onChangeMode,
}: {
  organizer: OrganizerPolicyDto;
  userEmail: string;
  busy: boolean;
  onChangeMode: () => void;
}) {
  const name = nameFromEmail(organizer.organizerEmail);
  const external = organizer.organizerEmail.split("@")[1] !== userEmail.split("@")[1];
  const auto = organizer.mode === "auto";
  const [local, domain] = organizer.organizerEmail.split("@");
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-border px-5 py-4 first:border-t-0 md:grid-cols-[auto_minmax(0,1fr)_auto] md:px-6">
      <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full bg-surface-selected text-caption font-semibold tracking-label text-text">
        {initialsOf(name, organizer.organizerEmail)}
      </span>
      <div className="grid min-w-0 gap-0.5">
        <span className="text-base font-medium leading-snug text-text [overflow-wrap:anywhere]">{name}</span>
        <span className="text-meta text-text-muted [overflow-wrap:anywhere]">
          {local}@<wbr />
          {domain}
          {external ? " · external" : ""}
        </span>
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-1 md:justify-end">
        <span
          className={cn(
            "inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-caption font-medium",
            auto ? "bg-success-soft text-success" : "bg-transparent text-text shadow-[inset_0_0_0_1px_var(--color-border-control)]",
          )}
        >
          {auto && <Icon shape={ICONS.check} className="size-3.5" />}
          {auto ? "Approve automatically" : "Ask each time"}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Change policy for ${name}`}
          aria-busy={busy ? "true" : undefined}
          disabled={busy}
          onClick={onChangeMode}
          className="rounded-full text-text-muted hover:text-text"
        >
          <Icon shape={ICONS.dots} className="size-5" />
        </Button>
      </div>
    </li>
  );
}

function AgentLoading() {
  return (
    <div className="grid gap-6" data-ready="true">
      <h1 className="sr-only">Your agent</h1>
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
        Loading your agent...
      </p>
      <div aria-hidden="true" className="grid gap-6">
        <div className="grid gap-4 rounded-[var(--radius-lg)] bg-band p-5 md:p-8">
          <Skeleton className="h-3 w-28 bg-surface-subtle" />
          <Skeleton className="h-10 w-3/5 bg-surface-subtle" />
          <Skeleton className="h-6 w-2/5 bg-surface-subtle" />
        </div>
        <div className="grid gap-4 min-[768px]:grid-cols-2">
          <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-6">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-6">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AgentError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Your agent</h1>
      </header>
      <Panel>
        <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
            <Icon shape={ICONS.offline} className="size-7" />
          </span>
          <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load your agent.</h2>
          <p role="alert" className="max-w-[52ch] text-text-muted">
            {message || "Check your connection and try again. Your agent keeps working while this page is unavailable."}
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

/** The Agent page: address, status, default workspace, approved organizers and the name setting. */
function AgentScreen() {
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const [displayName, setDisplayName] = React.useState("");
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [writeError, setWriteError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [organizerEmail, setOrganizerEmail] = React.useState("");
  const [organizerError, setOrganizerError] = React.useState<string | null>(null);
  const [organizerMode, setOrganizerMode] = React.useState<Mode>("auto");
  const [organizerBusy, setOrganizerBusy] = React.useState(false);
  const [policyBusy, setPolicyBusy] = React.useState<string | null>(null);
  const organizerRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/agent"));
      return;
    }
    if (session.status !== "signed-in") return;
    const email = session.user.email;
    try {
      const agentResponse = await apiFetch("/api/agent");
      const agent = AgentResponseSchema.parse(await agentResponse.json()).agent;
      const organizersResponse = await apiFetch("/api/agent/organizers");
      const organizers = OrganizersResponseSchema.parse(await organizersResponse.json()).organizers;
      setDisplayName(baseName(agent.displayName));
      setState({ kind: "ready", agent, organizers, email });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 404) {
        setState({ kind: "ready", agent: null, organizers: [], email });
        return;
      }
      setState({ kind: "error", message: error instanceof Error ? error.message : "" });
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function refreshOrganizers(): Promise<OrganizerPolicyDto[] | null> {
    try {
      const response = await apiFetch("/api/agent/organizers");
      const organizers = OrganizersResponseSchema.parse(await response.json()).organizers;
      setState((current) => (current.kind === "ready" ? { ...current, organizers } : current));
      return organizers;
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : "The organizer list did not refresh. Try again.");
      return null;
    }
  }

  async function saveName(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const base = displayName.trim();
    if (!base) {
      setNameError("Name your agent.");
      document.getElementById("display-name")?.focus();
      return;
    }
    setNameError(null);
    setWriteError(null);
    setSaved(false);
    setSaving(true);
    try {
      const body = AgentPatchSchema.parse({ displayName: fullName(base) });
      const response = await apiFetch("/api/agent", { method: "PATCH", body: JSON.stringify(body) });
      const agent = AgentResponseSchema.parse(await response.json()).agent;
      setState((current) => (current.kind === "ready" ? { ...current, agent } : current));
      setDisplayName(baseName(agent.displayName));
      setSaved(true);
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : "The change was not saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function addOrganizer(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = EmailSchema.safeParse(organizerEmail);
    if (!parsed.success) {
      setOrganizerError("Use a work email address such as priya.raman@fennellabs.io.");
      organizerRef.current?.focus();
      return;
    }
    setOrganizerError(null);
    setWriteError(null);
    setOrganizerBusy(true);
    try {
      const body = AgentPatchSchema.parse({ organizerPolicy: { organizerEmail: parsed.data, mode: organizerMode } });
      await apiFetch("/api/agent", { method: "PATCH", body: JSON.stringify(body) });
      const organizers = await refreshOrganizers();
      if (organizers) {
        setAdding(false);
        setOrganizerEmail("");
        setOrganizerMode("auto");
        setSaved(true);
      }
    } catch (error) {
      setOrganizerError(error instanceof Error ? error.message : "The organizer was not added. Try again.");
    } finally {
      setOrganizerBusy(false);
    }
  }

  async function changeMode(organizer: OrganizerPolicyDto): Promise<void> {
    setPolicyBusy(organizer.id);
    setWriteError(null);
    try {
      const body = AgentPatchSchema.parse({
        organizerPolicy: { organizerEmail: organizer.organizerEmail, mode: organizer.mode === "auto" ? "ask" : "auto" },
      });
      await apiFetch("/api/agent", { method: "PATCH", body: JSON.stringify(body) });
      await refreshOrganizers();
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : "The policy was not changed. Try again.");
    } finally {
      setPolicyBusy(null);
    }
  }

  async function copyAddress(address: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
      setCopied("Address copied.");
    } catch {
      setCopied("Could not copy the address. Select it and copy it.");
    }
  }

  if (state.kind === "loading") {
    return (
      <div data-testid="agent-island" data-state="loading">
        <AgentLoading />
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div data-testid="agent-island" data-state="error" data-ready="true">
        <AgentError message={state.message} onRetry={() => void load()} />
      </div>
    );
  }

  const { agent, organizers, email } = state;
  const phase = !agent
    ? "setup-required"
    : agent.status === "suspended"
      ? "suspended"
      : agent.status === "setup_required" || agent.status === "setup-required"
        ? "setup-required"
        : organizers.length === 0
          ? "empty"
          : "default";
  const workspaceName = agent?.defaultWorkspaceName ?? "your workspace";

  return (
    <div className="grid gap-6" data-testid="agent-island" data-state={phase} data-ready="true">
      {phase === "setup-required" && (
        <Alert className="gap-2 rounded-[var(--radius-md)] border-transparent bg-warning-soft p-4 text-warning">
          <Icon shape={ICONS.warning} />
          <AlertTitle>{agent ? "Finish setting up your agent." : "Set up your agent."}</AlertTitle>
          <AlertDescription>
            {agent
              ? `Approve the recording disclosure for ${workspaceName} before your agent can join meetings.`
              : "Name your first workspace and approve the recording disclosure before your agent can join meetings."}
          </AlertDescription>
          <div className="col-start-2 mt-2 flex flex-wrap gap-2">
            <Button render={<a href="/onboarding" />} className="rounded-full px-4">
              {agent ? "Approve the disclosure" : "Set up your agent"}
            </Button>
          </div>
        </Alert>
      )}

      {phase === "suspended" && agent && (
        <Alert variant="destructive" className="gap-2 rounded-[var(--radius-md)] p-4">
          <Icon shape={ICONS.danger} />
          <AlertTitle>Your agent is suspended.</AlertTitle>
          <AlertDescription>
            An owner stopped it. It joins nothing, and no meeting is scheduled while it is suspended. Only an owner can turn it back on.
          </AlertDescription>
        </Alert>
      )}

      {agent && <AgentHero agent={agent} email={email} onCopy={() => void copyAddress(agent.address)} copied={copied} />}

      {writeError && (
        <Alert variant="destructive" className="gap-2 rounded-[var(--radius-md)] p-4">
          <Icon shape={ICONS.warning} />
          <AlertTitle>The change was not saved.</AlertTitle>
          <AlertDescription>{writeError}</AlertDescription>
        </Alert>
      )}

      {agent && (
        <div className="grid gap-4 min-[768px]:grid-cols-2">
          <Panel>
            <PanelHead title="Approved organizers" desc="Automatic approval covers up to 10 meetings a week from each organizer." />
            {organizers.length === 0 ? (
              <div className="grid justify-items-start gap-3 px-5 pb-6 pt-2 md:px-6">
                <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
                  <Icon shape={ICONS.people} className="size-7" />
                </span>
                <h2 className="font-heading text-h2 font-normal leading-heading text-text">No approved organizers yet</h2>
                <p className="max-w-[48ch] text-text-muted">
                  Invitations from anyone wait in your Inbox until you approve them. Approve an organizer to let their invitations through within your limits.
                </p>
              </div>
            ) : (
              <ul className="grid">
                {organizers.map((organizer) => (
                  <OrganizerRow
                    key={organizer.id}
                    organizer={organizer}
                    userEmail={email}
                    busy={policyBusy === organizer.id}
                    onChangeMode={() => void changeMode(organizer)}
                  />
                ))}
              </ul>
            )}
            <div className="mt-auto border-t border-border px-5 py-4 md:px-6">
              <Button type="button" variant="outline" onClick={() => setAdding((open) => !open)} className="gap-2 rounded-full" aria-expanded={adding}>
                <Icon shape={ICONS.plus} className="size-4" />
                Add an organizer
              </Button>
            </div>
            {adding && (
              <form onSubmit={(event) => void addOrganizer(event)} className="grid gap-3 border-t border-border px-5 py-4 md:px-6" noValidate>
                <div className="grid gap-2">
                  <label htmlFor="organizer-email" className="text-sm font-medium">
                    Organizer email
                  </label>
                  <Input
                    id="organizer-email"
                    ref={organizerRef}
                    type="email"
                    value={organizerEmail}
                    placeholder="priya.raman@fennellabs.io"
                    aria-invalid={organizerError ? true : undefined}
                    aria-describedby={organizerError ? "organizer-email-error" : undefined}
                    onChange={(event) => {
                      setOrganizerEmail(event.target.value);
                      if (organizerError) setOrganizerError(null);
                    }}
                  />
                  {organizerError && <FieldError id="organizer-email-error">{organizerError}</FieldError>}
                </div>
                <ToggleGroup
                  aria-label="Approval for this organizer"
                  value={[organizerMode]}
                  onValueChange={(value) => setOrganizerMode((value[0] as Mode) ?? "auto")}
                >
                  <ToggleGroupItem value="auto">Approve automatically</ToggleGroupItem>
                  <ToggleGroupItem value="ask">Ask each time</ToggleGroupItem>
                </ToggleGroup>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={organizerBusy} aria-busy={organizerBusy ? "true" : undefined} className="rounded-full px-4">
                    {organizerBusy ? "Adding..." : "Add organizer"}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setAdding(false)} className="rounded-full">
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </Panel>

          <Panel>
            <PanelHead
              title="Settings"
              desc={`The display name joins as "${fullName(baseName(agent.displayName))}"; the suffix cannot be removed. The default workspace receives new invitations, and changing it never moves meetings you already accepted.`}
            />
            <form onSubmit={(event) => void saveName(event)} className="grid gap-4 px-5 pb-5 md:px-6" noValidate>
              <div className="grid gap-2">
                <label htmlFor="display-name" className="text-sm font-medium">
                  Display name
                </label>
                <Input
                  id="display-name"
                  type="text"
                  value={displayName}
                  maxLength={60}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? "display-name-error" : undefined}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    if (nameError) setNameError(null);
                    setSaved(false);
                  }}
                />
                {nameError && <FieldError id="display-name-error">{nameError}</FieldError>}
              </div>
              <div className="grid gap-2">
                <span className="text-sm font-medium text-text">Default workspace</span>
                <span className="flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border-control bg-surface-raised px-4 text-base text-text">
                  <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{agent.defaultWorkspaceName ?? "Not set"}</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" disabled={saving} aria-busy={saving ? "true" : undefined} className="rounded-full px-5">
                  {saving ? "Saving..." : "Save changes"}
                </Button>
                {saved && (
                  <p role="status" className="text-sm text-text-muted">
                    Saved.
                  </p>
                )}
              </div>
            </form>
          </Panel>
        </div>
      )}

      {!agent && (
        <Panel>
          <div className="grid justify-items-start gap-4 px-5 py-10 md:px-8 md:py-16">
            <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
              <Icon shape={ICONS.people} className="size-7" />
            </span>
            <h2 className="font-heading text-h2 font-normal leading-heading text-text">Your agent is not set up yet.</h2>
            <p className="max-w-[52ch] text-text-muted">Name your first workspace and approve the recording disclosure to create the agent address.</p>
            <Button render={<a href="/onboarding" />} className="rounded-full px-5">
              Set up your agent
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

function baseName(displayName: string): string {
  const value = displayName.trim();
  return value.endsWith(RECORDING_SUFFIX) ? value.slice(0, -RECORDING_SUFFIX.length).trim() : value;
}

function fullName(value: string): string {
  const trimmed = value.trim();
  return trimmed.endsWith(RECORDING_SUFFIX) ? trimmed : `${trimmed}${RECORDING_SUFFIX}`;
}

export function AgentPage() {
  return (
    <ErrorBoundary component="AgentPage">
      <AgentScreen />
    </ErrorBoundary>
  );
}
