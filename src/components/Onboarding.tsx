"use client";

import * as React from "react";
import { cn } from "cn";
import {
  AgentResponseSchema,
  OnboardingResponseSchema,
  type AgentDto,
  type OnboardingWorkspace,
} from "@/schemas/agent";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";
import { date } from "@/lib/format";

/** The display hints an invitation link may carry; the token itself stays opaque to this screen. */
export interface InvitationOffer {
  token: string;
  workspace: string;
  invitedBy: string;
  invitedByEmail?: string;
  expires: string;
  expired: boolean;
}

export interface OnboardingProps {
  consentVersion: string;
  invitation?: InvitationOffer;
}

type State =
  | { kind: "loading" }
  | { kind: "ready"; agent: AgentDto | null }
  | { kind: "created"; agent: AgentDto; workspace: OnboardingWorkspace }
  | { kind: "error"; message: string };

const ICONS = {
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  back: <><path d="M19 12H5M11 6l-6 6 6 6" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7 7.5 6 7.5-6" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  offline: <><path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.1M12 19.5h.01M2 9a14 14 0 0 1 3.5-2.4M22 9a14 14 0 0 0-10-4.3" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
} as const;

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

const STEPS = ["Workspace", "Recording disclosure", "Your agent"];

function Steps({ current }: { current: number }) {
  return (
    <ol aria-label="Setup steps" className="flex flex-wrap gap-x-2 gap-y-2">
      {STEPS.map((label, index) => {
        const step = index + 1;
        const done = step < current;
        return (
          <li
            key={label}
            aria-current={step === current ? "step" : undefined}
            className={cn(
              "inline-flex items-center gap-2 text-sm text-text-muted",
              step === current && "font-medium text-text",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-grid size-6 place-items-center rounded-full font-mono text-caption shadow-[inset_0_0_0_1px_var(--color-border-control)]",
                step === current && "bg-action text-action-text shadow-none",
              )}
            >
              {done ? <Icon shape={ICONS.check} className="size-3.5" /> : step}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

function PageHead({ eyebrow, title, body }: { eyebrow?: string; title: string; body?: React.ReactNode }) {
  return (
    <header className="grid gap-3">
      {eyebrow && (
        <p className="inline-flex flex-wrap items-center gap-2 font-mono text-caption uppercase tracking-eyebrow text-text-muted">
          <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
          {eyebrow}
        </p>
      )}
      <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">{title}</h1>
      {body && <div className="max-w-[62ch] text-lead leading-relaxed text-text-muted">{body}</div>}
    </header>
  );
}

function Disclosure({ version, workspaceName }: { version: string; workspaceName: string }) {
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium text-text">Disclosure, version {version}</p>
      <blockquote className="rounded-[var(--radius-md)] border border-border bg-surface-sunken px-4 py-3 font-mono text-sm leading-snug text-text [overflow-wrap:anywhere]">
        This meeting is recorded by MeetScript for {workspaceName.trim() || "your workspace"}. The agent appears as
        &quot;MeetScript - recording&quot; with camera and microphone off. Say &quot;stop recording&quot; or leave the
        meeting if you do not agree.
      </blockquote>
    </div>
  );
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
      <Icon shape={ICONS.alert} className="mt-0.5 size-4" />
      {children}
    </p>
  );
}

function AgentResult({
  agent,
  version,
  workspaceName,
  onCopy,
  copied,
}: {
  agent: AgentDto;
  version: string;
  workspaceName: string;
  onCopy: () => void;
  copied: string | null;
}) {
  return (
    <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-6">
      <Disclosure version={version} workspaceName={workspaceName} />
      <p className="text-sm text-text-muted">Recording disclosure approved. Your first workspace is ready.</p>
      <div className="grid gap-3 border-t border-border pt-4">
        <h2 className="font-heading text-h2 font-normal leading-heading text-text">Meet your agent</h2>
        {agent.addressStatus === "pending" ? <p>Your agent's address is being set up</p> : <>
        <p className="text-sm text-text-muted">Add this address to a calendar invitation, or give it to the organizers you work with.</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-lead font-medium text-text [overflow-wrap:anywhere]">{agent.address}</span>
          <Button type="button" variant="outline" onClick={onCopy} className="gap-2 rounded-full">
            <Icon shape={ICONS.copy} className="size-4" />
            Copy address
          </Button>
        </div>
        </>}
        {copied && (
          <p role="status" className="text-sm text-text-muted">
            {copied}
          </p>
        )}
        <div className="pt-2">
          <Button render={<a href="/app" />} className="gap-2 rounded-full px-5">
            Open your notebook
            <Icon shape={ICONS.arrow} className="size-5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function OnboardingLoading() {
  return (
    <div className="grid gap-8" data-ready="true">
      <h1 className="sr-only">Onboarding</h1>
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
        Loading your setup...
      </p>
      <div aria-hidden="true" className="grid gap-8">
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-40 rounded-full" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <div className="grid gap-3">
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
        <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-6">
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    </div>
  );
}

/** The onboarding card: workspace name, recording disclosure and the agent address. */
function OnboardingScreen({ consentVersion, invitation }: OnboardingProps) {
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const [email, setEmail] = React.useState("");
  const [workspaceName, setWorkspaceName] = React.useState("");
  const [consent, setConsent] = React.useState(false);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [consentError, setConsentError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [accepted, setAccepted] = React.useState(false);
  const [leftInvitation, setLeftInvitation] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);
  const consentRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl(`/onboarding${location.search}`));
      return;
    }
    if (session.status !== "signed-in") return;
    setEmail(session.user.email);
    try {
      const response = await apiFetch("/api/agent");
      const agent = AgentResponseSchema.parse(await response.json()).agent;
      setState({ kind: "ready", agent });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 404) {
        setState({ kind: "ready", agent: null });
        return;
      }
      setState({ kind: "error", message: error instanceof Error ? error.message : "" });
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const ready = state.kind === "ready" ? state : null;
  const agent = state.kind === "created" ? state.agent : (ready?.agent ?? null);
  const shownWorkspace =
    state.kind === "created" ? state.workspace.name : (agent?.defaultWorkspaceName ?? workspaceName);

  let phase: "loading" | "default" | "invitation" | "error" | "success" = "loading";
  if (state.kind === "loading") phase = "loading";
  else if (state.kind === "error") phase = "error";
  else if (agent) phase = "success";
  else if (invitation?.expired && !leftInvitation) phase = "error";
  else if (invitation && !accepted && !leftInvitation) phase = "invitation";
  else phase = "default";

  async function copyAddress(): Promise<void> {
    if (!agent) return;
    try {
      await navigator.clipboard.writeText(agent.address);
      setCopied("Address copied.");
    } catch {
      setCopied("Could not copy the address. Select it and copy it.");
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const name = workspaceName.trim();
    const nextNameError = name ? null : "Name your first workspace.";
    const nextConsentError = consent ? null : "Approve the recording disclosure to continue.";
    setNameError(nextNameError);
    setConsentError(nextConsentError);
    setSubmitError(null);
    if (nextNameError) {
      nameRef.current?.focus();
      return;
    }
    if (nextConsentError) {
      consentRef.current?.focus();
      return;
    }

    setBusy(true);
    try {
      const response = await apiFetch("/api/onboarding", {
        method: "POST",
        body: JSON.stringify({ workspaceName: name, consentVersion }),
      });
      const data = OnboardingResponseSchema.parse(await response.json());
      setState({ kind: "created", agent: data.agent, workspace: data.workspace });
    } catch (error) {
      if (error instanceof ApiClientError && Array.isArray(error.fields.issues)) {
        for (const issue of error.fields.issues as { path?: string; message?: string }[]) {
          if (issue.path === "workspaceName") setNameError(issue.message ?? "Name your first workspace.");
          else if (issue.path === "consentVersion") setConsentError(issue.message ?? "Approve the current recording disclosure.");
        }
      }
      setSubmitError(error instanceof Error ? error.message : "Your workspace was not created. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (phase === "loading") {
    return (
      <div data-testid="onboarding-island" data-state="loading">
        <OnboardingLoading />
      </div>
    );
  }

  if (phase === "error" && state.kind === "error") {
    return (
      <div className="grid gap-8" data-testid="onboarding-island" data-state="error" data-ready="true">
        <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Unable to load your onboarding.</h1>
        <div className="grid justify-items-start gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-8">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-surface-subtle text-text">
            <Icon shape={ICONS.offline} className="size-7" />
          </span>
          <h2 className="font-heading text-h2 font-normal leading-heading text-text">Your setup could not load.</h2>
          <p role="alert" className="max-w-[52ch] text-text-muted">
            {state.message || "Check your connection and try again. Nothing was created."}
          </p>
          <Button type="button" variant="outline" onClick={() => void load()} className="gap-2 rounded-full px-5">
            <Icon shape={ICONS.refresh} className="size-5" />
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "error" && invitation?.expired && !agent) {
    return (
      <div className="grid gap-8" data-testid="onboarding-island" data-state="error" data-ready="true">
        <Steps current={1} />
        <PageHead title="This invitation expired." />
        <Alert variant="destructive" className="gap-2 rounded-[var(--radius-md)] p-4">
          <Icon shape={ICONS.clock} />
          <AlertTitle>The invitation to {invitation.workspace} expired on {invitation.expires}.</AlertTitle>
          <AlertDescription>
            Ask {invitation.invitedBy} for a new invitation, or create your own workspace now and join {invitation.workspace} later.
          </AlertDescription>
        </Alert>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => setLeftInvitation(true)} className="rounded-full px-5">
            Create my own workspace
          </Button>
          {invitation.invitedByEmail && (
            <Button render={<a href={`mailto:${invitation.invitedByEmail}`} />} variant="outline" className="gap-2 rounded-full">
              <Icon shape={ICONS.mail} className="size-4" />
              Email {invitation.invitedBy}
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (phase === "invitation" && invitation) {
    return (
      <div className="grid gap-8" data-testid="onboarding-island" data-state="invitation" data-ready="true">
        <Steps current={1} />
        <PageHead
          eyebrow="Invitation"
          title={`Join ${invitation.workspace}.`}
          body={
            <p>
              {invitation.invitedBy} invited <b className="font-medium text-text">{email}</b> to {invitation.workspace} as a member. You get your own agent either way.
            </p>
          }
        />
        <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-6">
          <dl className="grid gap-3 text-sm">
            {[
              ["Workspace", invitation.workspace],
              ["Role", "Member"],
              ["Invited by", invitation.invitedBy],
              ["Invitation expires", invitation.expires],
            ].map(([term, value]) => (
              <div key={term} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                <dt className="text-text-muted">{term}</dt>
                <dd className="text-right font-medium text-text [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button type="button" onClick={() => setAccepted(true)} className="rounded-full px-5">
            Accept the invitation
          </Button>
          <a href="/onboarding" className="inline-flex min-h-11 items-center gap-2 font-medium text-text no-underline">
            Create my own workspace instead
            <Icon shape={ICONS.arrow} className="size-5" />
          </a>
        </div>
      </div>
    );
  }

  if (phase === "success" && agent) {
    return (
      <div className="grid gap-8" data-testid="onboarding-island" data-state="success" data-ready="true">
        <Steps current={3} />
        <PageHead title="How will people know they are recorded?" />
        <AgentResult
          agent={agent}
          version={consentVersion}
          workspaceName={shownWorkspace || "your workspace"}
          onCopy={() => void copyAddress()}
          copied={copied}
        />
      </div>
    );
  }

  return (
    <form className="grid gap-8" data-testid="onboarding-island" data-state="default" data-ready="true" onSubmit={(event) => void submit(event)} noValidate>
      <Steps current={2} />
      <PageHead
        title="How will people know they are recorded?"
        body={
          <p>
            Your agent reads this disclosure in the meeting chat when it joins. Approve it once for {workspaceName.trim() || "your workspace"}; you can change it later.
          </p>
        }
      />
      <div className="grid gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-6">
        <Disclosure version={consentVersion} workspaceName={workspaceName} />
        <div className={cn("grid gap-2", nameError && "text-danger")}>
          <label htmlFor="workspace-name" className="text-sm font-medium">
            Workspace name
          </label>
          <Input
            id="workspace-name"
            ref={nameRef}
            type="text"
            value={workspaceName}
            placeholder="Product team"
            autoComplete="organization"
            maxLength={60}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? "workspace-name-error" : undefined}
            onChange={(event) => {
              setWorkspaceName(event.target.value);
              if (nameError) setNameError(null);
            }}
          />
          {nameError && <FieldError id="workspace-name-error">{nameError}</FieldError>}
        </div>
        <div className="grid gap-2">
          <label htmlFor="recording-consent" className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
            <span className="relative mt-0.5 grid size-[22px] flex-none place-items-center">
              <input
                id="recording-consent"
                ref={consentRef}
                type="checkbox"
                checked={consent}
                aria-invalid={consentError ? true : undefined}
                aria-describedby={consentError ? "recording-consent-error" : undefined}
                onChange={(event) => {
                  setConsent(event.target.checked);
                  if (consentError) setConsentError(null);
                }}
                className="peer size-[22px] appearance-none rounded-[var(--radius-xs)] border border-border-control bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus checked:border-action checked:bg-action"
              />
              <Icon shape={ICONS.check} className="pointer-events-none absolute size-3.5 text-action-text opacity-0 peer-checked:opacity-100" />
            </span>
            <span className="text-sm leading-snug text-text">
              I may record meetings for this workspace, and I will tell participants before the agent records.
            </span>
          </label>
          {consentError && <FieldError id="recording-consent-error">{consentError}</FieldError>}
        </div>
      </div>
      {submitError && (
        <Alert variant="destructive" className="gap-2 rounded-[var(--radius-md)] p-4">
          <Icon shape={ICONS.alert} />
          <AlertTitle>Your workspace was not created.</AlertTitle>
          <AlertDescription>{submitError} Your input is kept, so you can try again.</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button type="submit" disabled={busy} aria-busy={busy ? "true" : undefined} className="gap-2 rounded-full px-5">
          {busy ? "Creating your workspace..." : "Approve and continue"}
          {!busy && <Icon shape={ICONS.arrow} className="size-5" />}
        </Button>
        <Button render={<a href="/" />} variant="ghost" className="gap-2 rounded-full">
          <Icon shape={ICONS.back} className="size-5" />
          Back
        </Button>
      </div>
    </form>
  );
}

export function Onboarding(props: OnboardingProps) {
  return (
    <ErrorBoundary component="Onboarding">
      <OnboardingScreen {...props} />
    </ErrorBoundary>
  );
}
