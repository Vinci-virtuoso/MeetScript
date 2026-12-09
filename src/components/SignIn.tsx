import * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Input } from "@/components/ui/input";
import { ApiClientError, loadSession, sendCode, verifyCode } from "@/lib/auth-client";
import { CodeVerifySchema, EmailSchema } from "@/schemas/auth";
import { cn } from "@/lib/utils";

export interface SignInProps {
  mode?: "sign-in" | "sign-up";
  step?: "email" | "code";
  next?: string;
  email?: string;
  cooldownSeconds?: number;
  provider?: string;
  oauthError?: string;
  githubEnabled?: boolean;
  googleEnabled?: boolean;
}

type Notice = { tone: "danger" | "info"; title: string; body: string };

const PROVIDER_LABELS: Record<string, string> = { google: "Google", github: "GitHub" };

/** Only a same-site path; anything else falls back to the app home. */
function safeNext(value: string | undefined): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/app";
}

function oauthNotice(provider: string | undefined, error: string | undefined): Notice | null {
  if (!error) return null;
  const name = PROVIDER_LABELS[provider ?? "github"] ?? "GitHub";
  const body =
    error === "access_denied"
      ? `You cancelled the sign-in. Try again, or use an email code.`
      : error === "oauth_no_email"
        ? `${name} shared no verified email. Add one there, or use an email code.`
        : error === "not_configured"
          ? `${name} sign-in is not set up on this deployment. Use an email code.`
          : `We could not verify the sign-in. Try again, or use an email code.`;
  return { tone: "danger", title: `${name} sign-in did not finish.`, body };
}

function InfoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5M12 16h.01" />
    </svg>
  );
}

function MailIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="m4.5 7 7.5 6 7.5-6" />
    </svg>
  );
}

function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" />
      <path d="M18 3.5v4h-4M6 20.5v-4h4" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

function Spinner({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

const PRIMARY = "min-h-[var(--size-control-lg)] w-full rounded-full bg-action px-5 text-base font-semibold text-action-text shadow-[var(--shadow-key)] transition-colors hover:bg-action-hover";
const OUTLINE = "min-h-[var(--size-control)] w-full rounded-full border-border-control bg-transparent text-sm font-semibold text-text hover:bg-surface-subtle";
const LINK = "font-medium text-link underline underline-offset-2";
const QUIET_LINK = "font-medium text-text-muted underline decoration-border-control underline-offset-2 hover:text-text";

function SignInBody({
  mode = "sign-in",
  step: initialStep = "email",
  next: rawNext,
  email: initialEmail,
  cooldownSeconds = 0,
  provider,
  oauthError,
  githubEnabled = false,
  googleEnabled = false,
}: SignInProps) {
  const next = safeNext(rawNext);
  const [step, setStep] = React.useState<"email" | "code">(initialStep);
  const [email, setEmail] = React.useState(initialEmail ?? "");
  const [code, setCode] = React.useState("");
  const [cooldownLeft, setCooldownLeft] = React.useState(Math.max(0, Math.floor(cooldownSeconds)));
  const [busy, setBusy] = React.useState<"send" | "verify" | "resend" | null>(null);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<Notice | null>(() => oauthNotice(provider, oauthError));
  const [status, setStatus] = React.useState<string | null>(null);
  const [locked, setLocked] = React.useState(false);
  const [expired, setExpired] = React.useState(false);
  const [attemptsLeft, setAttemptsLeft] = React.useState(5);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => setReady(true), []);

  React.useEffect(() => {
    void loadSession().then((session) => {
      if (session.status === "signed-in") location.replace(next);
    });
  }, [next]);

  React.useEffect(() => {
    if (step !== "code" || cooldownLeft <= 0) return;
    const id = window.setTimeout(() => setCooldownLeft((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [step, cooldownLeft]);

  const signUp = mode === "sign-up";
  const wrongCode = Boolean(fieldError) && !expired && !locked;

  function nextQuery(): string {
    return `&next=${encodeURIComponent(next)}`;
  }

  function codeUrl(value: string, cooldown: number): string {
    return `/sign-in/code?email=${encodeURIComponent(value)}&cooldown=${cooldown}${nextQuery()}`;
  }

  function resetMessages(): void {
    setFieldError(null);
    setNotice(null);
    setStatus(null);
  }

  function rateLimitBody(error: ApiClientError): string {
    const seconds = Number(error.fields.retryAfterSeconds ?? 60);
    return `Wait ${Number.isFinite(seconds) ? seconds : 60} seconds, then try again.`;
  }

  async function submitEmail(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    resetMessages();
    const parsed = EmailSchema.safeParse(email);
    if (!parsed.success) {
      setFieldError("Enter a full email address, such as name@company.com.");
      return;
    }
    setBusy("send");
    try {
      const { cooldownSeconds: cooldown } = await sendCode(parsed.data, typeof navigator === "undefined" ? undefined : navigator.language);
      setEmail(parsed.data);
      setCode("");
      setAttemptsLeft(5);
      setLocked(false);
      setExpired(false);
      setStep("code");
      setCooldownLeft(cooldown);
      history.replaceState(null, "", codeUrl(parsed.data, cooldown));
    } catch (err) {
      const error = err as ApiClientError;
      if (error.code === "invalid_email") setFieldError("Enter a full email address, such as name@company.com.");
      else if (error.code === "too_many_requests") setNotice({ tone: "danger", title: "Too many codes requested.", body: rateLimitBody(error) });
      else setNotice({ tone: "danger", title: "The code was not sent.", body: "Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  }

  async function resend(): Promise<void> {
    if (busy) return;
    resetMessages();
    setCode("");
    setAttemptsLeft(5);
    setLocked(false);
    setExpired(false);
    setBusy("resend");
    try {
      const { cooldownSeconds: cooldown } = await sendCode(email);
      setCooldownLeft(cooldown);
      setStatus(`A new code is on its way to ${email}.`);
    } catch (err) {
      const error = err as ApiClientError;
      setNotice({
        tone: "danger",
        title: "A new code was not sent.",
        body: error.code === "too_many_requests" ? rateLimitBody(error) : "Check your connection and try again.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function submitCode(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || locked) return;
    resetMessages();
    const parsed = CodeVerifySchema.safeParse({ email, code });
    if (!parsed.success) {
      setFieldError("Enter the 6 digits from the email.");
      return;
    }
    setBusy("verify");
    try {
      await verifyCode(parsed.data.email, parsed.data.code);
      location.assign(next);
    } catch (err) {
      const error = err as ApiClientError;
      if (error.code === "invalid_code") {
        const left = Math.max(0, attemptsLeft - 1);
        setAttemptsLeft(left);
        setFieldError(
          `That code does not match. Check the latest email from MeetScript and try again. You have ${left} ${left === 1 ? "try" : "tries"} left.`,
        );
      } else if (error.code === "code_expired") {
        setExpired(true);
        setFieldError("This code expired after 10 minutes. Send a new code to continue.");
      } else if (error.code === "too_many_attempts") {
        setLocked(true);
        setCode("");
        setNotice({
          tone: "danger",
          title: "This code is locked after 5 wrong tries.",
          body: "For your safety we stopped accepting it. Send a new code to the same address to try again.",
        });
      } else if (error.code === "too_many_requests") {
        setNotice({ tone: "danger", title: "Too many attempts from this network.", body: rateLimitBody(error) });
      } else {
        setNotice({ tone: "danger", title: "Sign-in did not finish.", body: "Check your connection and try again." });
      }
    } finally {
      setBusy(null);
    }
  }

  const testId = step === "email" ? "sign-in-email" : "sign-in-code";
  const changeHref = `/sign-in${signUp ? "?intent=signup&" : "?"}email=${encodeURIComponent(email)}${nextQuery()}`;
  const freshHref = `/sign-in${signUp ? "?intent=signup&" : "?"}next=${encodeURIComponent(next)}`;
  const googleHref = `/auth/web/google/start?next=${encodeURIComponent(next)}`;
  const showProviders = githubEnabled || googleEnabled;
  const showResendRow = wrongCode || (!expired && !locked && cooldownLeft === 0);
  const activeSlot = code.length;
  const checking = busy === "verify";

  return (
    <div data-testid={testId} data-ready={ready ? "true" : undefined} className="mx-auto grid w-full max-w-[var(--layout-auth)] gap-6">
      <header className="grid gap-3">
        <p className="flex flex-wrap items-center gap-2 font-mono text-caption uppercase tracking-eyebrow text-text-muted">
          <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
          {step === "email" ? (signUp ? "Create your agent" : "Sign in") : "Step 2 of 2"}
        </p>
        <h1 className="font-heading text-title-sm leading-title tracking-title text-text md:text-title">
          {step === "email" ? (signUp ? "Get your meeting agent." : "Sign in with an email code.") : "Check your email."}
        </h1>
        {step === "email" ? (
          <p className="text-base leading-relaxed text-text-muted">
            {signUp
              ? "Enter your work email. We send a 6-digit code, and your account and your agent’s address are ready when you confirm it."
              : "We send a 6-digit code to your email. It works for 10 minutes. There is no password."}
          </p>
        ) : (
          <p className="inline-flex max-w-full items-center gap-2 rounded-full bg-surface-subtle px-3 py-2 text-sm text-text">
            <MailIcon className="size-4 shrink-0" />
            <span className="min-w-0">
              Sent to <b className="font-medium [overflow-wrap:anywhere]">{email}</b>
            </span>
            <a className={LINK} href={changeHref}>
              Change
            </a>
          </p>
        )}
      </header>

      {notice && (
        <Alert variant={notice.tone === "danger" ? "destructive" : "default"} className="rounded-[var(--radius-md)] border-0 px-4 py-3">
          <InfoIcon className="size-5" />
          <AlertTitle>{notice.title}</AlertTitle>
          <AlertDescription>
            <p>{notice.body}</p>
          </AlertDescription>
        </Alert>
      )}

      {step === "email" ? (
        <form onSubmit={submitEmail} noValidate className="grid gap-5">
          <div className="grid gap-2">
            <label htmlFor="email" className="text-sm font-medium leading-snug text-text">
              Work email
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? "email-error" : undefined}
              className="bg-surface-raised"
            />
            {fieldError && (
              <p id="email-error" role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
                <InfoIcon className="mt-0.5 size-4 shrink-0" />
                <span>{fieldError}</span>
              </p>
            )}
          </div>
          <Button type="submit" aria-busy={busy === "send" ? "true" : undefined} className={PRIMARY}>
            {busy === "send" ? <Spinner /> : null}
            {busy === "send" ? "Sending the code…" : signUp ? "Send sign-up code" : "Send sign-in code"}
          </Button>
          {busy === "send" && (
            <p role="status" className="sr-only">
              Sending the code
            </p>
          )}
        </form>
      ) : (
        <form onSubmit={submitCode} noValidate className="grid gap-4">
          <div className="grid gap-2">
            <label htmlFor="code" className="text-sm font-medium leading-snug text-text">
              6-digit code
            </label>
            <div
              className="relative grid w-full max-w-[360px] grid-cols-6 gap-2"
            >
              <input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={fieldError ? "code-error" : undefined}
                disabled={locked}
                className="absolute inset-0 z-10 h-full w-full rounded-[var(--radius-md)] border-0 bg-transparent p-0 text-transparent caret-transparent opacity-0 focus-visible:outline-none"
              />
              {Array.from({ length: 6 }).map((_, index) => {
                const filled = index < code.length;
                const active = index === activeSlot && !locked;
                return (
                  <span
                    key={index}
                    aria-hidden="true"
                    className={cn(
                      "grid aspect-[5/6] min-h-[52px] place-items-center rounded-[var(--radius-md)] border bg-surface-raised font-mono text-h3 tabular-nums transition-transform duration-200 ease-out",
                      filled ? "border-text" : "border-border-control",
                      active && "border-focus shadow-[0_0_0_1px_var(--color-focus)]",
                      fieldError && !locked && "border-danger",
                      locked && "border-dashed border-border-control bg-surface-subtle text-text-muted",
                      checking && index % 2 === 1 && "-translate-y-0.5",
                    )}
                  >
                    {filled ? code[index] : active ? <span className="block h-[22px] w-0.5 bg-text" /> : null}
                  </span>
                );
              })}
            </div>
            {fieldError && (
              <p id="code-error" role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
                <InfoIcon className="mt-0.5 size-4 shrink-0" />
                <span>{fieldError}</span>
              </p>
            )}
          </div>

          {expired || locked ? (
            <Button type="button" onClick={resend} aria-busy={busy === "resend" ? "true" : undefined} className={PRIMARY}>
              {busy === "resend" ? <Spinner /> : <RefreshIcon className="size-5" />}
              {busy === "resend" ? "Sending a new code…" : "Send a new code"}
            </Button>
          ) : (
            <Button type="submit" aria-busy={checking ? "true" : undefined} className={PRIMARY}>
              {checking ? <Spinner /> : null}
              {checking ? "Checking the code…" : "Verify and sign in"}
            </Button>
          )}

          {!fieldError && !expired && !locked && (
            <p className="text-sm leading-snug text-text-muted">
              The code works for 10 minutes.
              {cooldownLeft > 0 ? ` You can ask for a new code in ${cooldownLeft} ${cooldownLeft === 1 ? "second" : "seconds"}.` : ""}
            </p>
          )}

          {showResendRow && (
            <Button type="button" onClick={resend} variant="ghost" className="mx-auto inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-text">
              <RefreshIcon className="size-5" />
              Send a new code
            </Button>
          )}

          {busy === "resend" || busy === "verify" ? (
            <p role="status" className="sr-only">
              {busy === "resend" ? "Sending a new code" : "Checking the code"}
            </p>
          ) : null}
          {status && (
            <p role="status" className="text-sm leading-snug text-text-muted">
              {status}
            </p>
          )}
        </form>
      )}

      {step === "email" && showProviders && (
        <div className="grid gap-4">
          <div className="flex items-center gap-3 text-xs text-text-muted">
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
            <span>or</span>
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
          </div>
          {googleEnabled && (
            <Button render={<a href={googleHref} />} variant="outline" className={OUTLINE}>
              Continue with Google
            </Button>
          )}
          {githubEnabled && (
            <Button render={<a href="/auth/web/github/start" />} variant="outline" className={OUTLINE}>
              Continue with GitHub
            </Button>
          )}
        </div>
      )}

      {step === "email" && signUp && (
        <ul className="grid gap-1 text-base leading-normal text-text">
          {["An agent address for your invitations", "Minutes that link to the transcript", "No paid plans and no card"].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckIcon className="mt-1 size-5 shrink-0 text-text" />
              {item}
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-2 border-t border-border pt-5 text-sm leading-normal text-text-muted">
        {step === "email" ? (
          signUp ? (
            <p>
              Already have an account?{" "}
              <a className={LINK} href={`/sign-in?next=${encodeURIComponent(next)}`}>
                Sign in
              </a>
            </p>
          ) : (
            <p>
              New to MeetScript?{" "}
              <a className={LINK} href={`/sign-in?intent=signup&next=${encodeURIComponent(next)}`}>
                Create your agent
              </a>
            </p>
          )
        ) : (
          <p>
            No email after a minute? Check spam, or{" "}
            <a className={LINK} href={freshHref}>
              use a different address
            </a>
            .
          </p>
        )}
        {step === "email" && (
          <p>
            By continuing you accept the{" "}
            <a className={QUIET_LINK} href="/terms">
              terms
            </a>{" "}
            and the{" "}
            <a className={QUIET_LINK} href="/privacy">
              privacy notice
            </a>
            .
          </p>
        )}
      </div>
    </div>
  );
}

/** The sign-in and code screens, inside one island so the error boundary catches a failed render. */
export function SignIn(props: SignInProps) {
  return (
    <ErrorBoundary component="SignIn">
      <SignInBody {...props} />
    </ErrorBoundary>
  );
}
