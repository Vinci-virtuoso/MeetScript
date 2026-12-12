"use client";

import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, type SelectItem } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ApiClientError, apiFetch, loadSession } from "@/lib/auth-client";
import { count } from "@/lib/format";
import { JoinResponseSchema, formatResetDate, type JoinResponse } from "@/schemas/join";
import { UsageResponseSchema, type UsageResponse } from "@/schemas/usage";

const ICON = {
  alert: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  warning: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  check: <><path d="m5 12.5 4.5 4.5L19 7.5" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2 text-sm leading-snug text-danger">
      <Icon shape={ICON.alert} className="mt-0.5 size-4" />
      <span>{children}</span>
    </p>
  );
}

type Phase =
  | { kind: "checking" }
  | { kind: "check-failed"; message: string }
  | { kind: "unavailable" }
  | { kind: "quota"; resetsAt: number; limitSeconds: number }
  | { kind: "form" }
  | { kind: "submitting" }
  | { kind: "error"; fields: Record<string, string> }
  | { kind: "duplicate"; meeting: JoinResponse["meeting"] }
  | { kind: "success"; meeting: JoinResponse["meeting"] };

const DURATIONS: SelectItem[] = [
  { value: "30", label: "30 minutes" },
  { value: "45", label: "45 minutes" },
  { value: "60", label: "60 minutes" },
  { value: "90", label: "90 minutes" },
  { value: "120", label: "120 minutes" },
];

const RECIPIENTS: SelectItem[] = [
  { value: "you", label: "You only" },
  { value: "approved", label: "Approved recipients only" },
];

const BASE_ZONES = ["UTC", "Europe/London", "Europe/Berlin", "America/New_York", "Asia/Tokyo"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function localDateInput(daysAhead = 1): string {
  const value = new Date();
  value.setDate(value.getDate() + daysAhead);
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function zoneLabel(zone: string): string {
  try {
    const part = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(new Date())
      .find((item) => item.type === "timeZoneName")?.value;
    return part ? `${zone} (${part})` : zone;
  } catch {
    return zone;
  }
}

/** The selected wall clock in the selected zone as the UTC instant the server stores. */
function zonedTimeToUtc(dateValue: string, timeValue: string, timeZone: string): Date {
  const [year, month, day] = dateValue.split("-").map(Number);
  const [hour, minute] = timeValue.split(":").map(Number);
  const guess = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0, 0, 0);
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(guess));
    const get = (type: string): number => Number(parts.find((item) => item.type === type)?.value ?? 0);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
    return new Date(guess - (asUtc - guess));
  } catch {
    return new Date(guess);
  }
}

function scheduledNotice(dateValue: string, timeValue: string, timeZone: string): string {
  const start = zonedTimeToUtc(dateValue, timeValue, timeZone);
  try {
    const time = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
      timeZoneName: "short",
    }).format(start);
    const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone }).format(start);
    return `Your agent joins at ${time} on ${day}.`;
  } catch {
    return "Your agent joins at the time you chose.";
  }
}

function PreviewLinkField() {
  const [value, setValue] = React.useState("");
  return (
    <div className="grid gap-2">
      <label htmlFor="join-url-unavailable" className="text-sm font-medium leading-snug text-text">Google Meet link</label>
      <Input
        id="join-url-unavailable"
        type="url"
        inputMode="url"
        placeholder="https://meet.google.com/abc-defg-hij"
        autoComplete="off"
        aria-describedby="join-preview-description"
        className="font-mono"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </div>
  );
}

function JoinDialogScreen() {
  const [open, setOpen] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>({ kind: "checking" });
  const [email, setEmail] = React.useState<string | null>(null);
  const [usage, setUsage] = React.useState<UsageResponse | null>(null);

  const [url, setUrl] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [when, setWhen] = React.useState<"now" | "scheduled">("now");
  const [access, setAccess] = React.useState<"private" | "workspace">("private");
  const [durationMinutes, setDurationMinutes] = React.useState("60");
  const [recipients, setRecipients] = React.useState("you");
  const [consent, setConsent] = React.useState(true);
  const [date, setDate] = React.useState(() => localDateInput());
  const [time, setTime] = React.useState("16:00");
  const [timeZone, setTimeZone] = React.useState("UTC");
  const [zones, setZones] = React.useState<string[]>(BASE_ZONES);

  const triggerRef = React.useRef<HTMLElement | null>(null);

  const openFromTrigger = React.useCallback(() => {
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  React.useEffect(() => {
    if (new URLSearchParams(location.search).get("join") === "1") {
      triggerRef.current = null;
      setOpen(true);
    }
    window.addEventListener("meetscript:join", openFromTrigger);
    return () => window.removeEventListener("meetscript:join", openFromTrigger);
  }, [openFromTrigger]);

  const checkCapture = React.useCallback(async () => {
    setPhase({ kind: "checking" });
    try {
      const response = await apiFetch("/api/usage");
      const data = UsageResponseSchema.parse(await response.json());
      setUsage(data);
      if (!data.captureEnabled) setPhase({ kind: "unavailable" });
      else if (data.remainingSeconds <= 0) setPhase({ kind: "quota", resetsAt: data.resetsAt, limitSeconds: data.limitSeconds });
      else setPhase({ kind: "form" });
    } catch (error) {
      setPhase({
        kind: "check-failed",
        message: error instanceof ApiClientError ? error.message : "Check your connection and try again.",
      });
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    setUrl("");
    setTitle("");
    setWhen("now");
    setAccess("private");
    setDurationMinutes(usage ? String(Math.min(60, usage.durationCap)) : "60");
    setRecipients("you");
    setConsent(true);
    const zone = browserTimeZone();
    setTimeZone(zone);
    setZones((current) => (current.includes(zone) ? current : [zone, ...current]));
    setDate(localDateInput());
    setTime("16:00");
    void checkCapture();
    // The usage read is the only input to the reset; re-running it on every usage change would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, checkCapture]);

  React.useEffect(() => {
    if (!open || email) return;
    void loadSession().then((session) => {
      if (session.status === "signed-in") setEmail(session.user.email);
    });
  }, [open, email]);

  const close = React.useCallback(() => {
    setOpen(false);
    const trigger = triggerRef.current;
    triggerRef.current = null;
    if (trigger) requestAnimationFrame(() => trigger.focus());
  }, []);

  function handleOpenChange(next: boolean): void {
    if (next) setOpen(true);
    else close();
  }

  const submitting = phase.kind === "submitting";
  const errors = phase.kind === "error" ? phase.fields : {};
  const consentError = errors.consent ?? errors.consentVersion;
  const notice = scheduledNotice(date, time, timeZone);
  const duration = Number(durationMinutes);

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting || phase.kind === "unavailable" || phase.kind === "quota" || phase.kind === "success" || phase.kind === "duplicate") {
      return;
    }
    setPhase({ kind: "submitting" });
    const consentVersion = usage?.consentVersion ?? "";
    try {
      const startsAt = when === "scheduled" ? zonedTimeToUtc(date, time, timeZone) : null;
      const response = await apiFetch("/api/meetings", {
        method: "POST",
        body: JSON.stringify({
          url,
          ...(title.trim() ? { title: title.trim() } : {}),
          timezone: timeZone,
          visibility: access,
          durationMinutes: duration,
          when,
          ...(startsAt ? { startsAt: startsAt.toISOString() } : {}),
          recipients: recipients === "you" && email ? [email] : [],
          consent,
          consentVersion,
        }),
      });
      const data = JoinResponseSchema.parse(await response.json());
      if (data.duplicate) setPhase({ kind: "duplicate", meeting: data.meeting });
      else setPhase({ kind: "success", meeting: data.meeting });
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.code === "capture_unavailable") {
          setPhase({ kind: "unavailable" });
          return;
        }
        if (error.code === "quota_exhausted") {
          setPhase({
            kind: "quota",
            resetsAt: typeof error.fields.resetsAt === "number" ? error.fields.resetsAt : Date.now(),
            limitSeconds: typeof error.fields.limitSeconds === "number" ? error.fields.limitSeconds : 120_000,
          });
          return;
        }
        const issues = Array.isArray(error.fields.issues)
          ? (error.fields.issues as Array<{ path?: unknown; message?: unknown }>)
          : [];
        const fields: Record<string, string> = {};
        for (const issue of issues) {
          if (typeof issue.path === "string" && typeof issue.message === "string") fields[issue.path] = issue.message;
        }
        if (Object.keys(fields).length === 0) fields.url = error.message;
        setPhase({ kind: "error", fields });
        return;
      }
      setPhase({ kind: "error", fields: { url: "Check your connection and try again." } });
    }
  }

  React.useEffect(() => {
    if (phase.kind !== "error") return;
    const target = phase.fields.url ? "join-url" : phase.fields.consent || phase.fields.consentVersion ? "join-consent" : null;
    if (target) document.getElementById(target)?.focus();
  }, [phase]);

  const dialogTitle = phase.kind === "success" ? "Sent" : "Join a meeting";

  const footer = (() => {
    if (phase.kind === "checking") {
      return <Button type="button" variant="outline" onClick={close} className="rounded-full">Cancel</Button>;
    }
    if (phase.kind === "check-failed") {
      return (
        <>
          <Button type="button" variant="outline" onClick={close} className="rounded-full">Cancel</Button>
          <Button type="button" onClick={() => void checkCapture()} className="gap-2 rounded-full px-5">
            <Icon shape={ICON.refresh} className="size-5" />
            Try again
          </Button>
        </>
      );
    }
    if (phase.kind === "unavailable") {
      return (
        <>
          <Button type="button" variant="outline" onClick={close} className="rounded-full">Cancel</Button>
          <Button render={<a href="/sample" />} className="rounded-full px-5">Read the sample meeting</Button>
        </>
      );
    }
    if (phase.kind === "quota") {
      return (
        <>
          <Button type="button" variant="outline" onClick={close} className="rounded-full">Cancel</Button>
          <Button type="button" disabled className="rounded-full px-5">Join meeting</Button>
        </>
      );
    }
    if (phase.kind === "success") {
      return (
        <>
          <Button type="button" variant="outline" onClick={close} className="rounded-full">Close</Button>
          <Button render={<a href={`/app/meetings/${phase.meeting.id}`} />} className="gap-2 rounded-full px-5">
            Open the meeting
            <Icon shape={ICON.arrow} className="size-5" />
          </Button>
        </>
      );
    }
    if (phase.kind === "duplicate") {
      return (
        <>
          <Button type="button" variant="outline" onClick={close} className="rounded-full">Cancel</Button>
          <Button render={<a href={`/app/meetings/${phase.meeting.id}`} />} className="gap-2 rounded-full px-5">
            Open the meeting
            <Icon shape={ICON.arrow} className="size-5" />
          </Button>
        </>
      );
    }
    return (
      <>
        <Button type="button" variant="outline" onClick={close} className="rounded-full">Cancel</Button>
        <Button type="submit" form="join-form" aria-busy={submitting ? "true" : undefined} className="gap-2 rounded-full px-5">
          {submitting ? (
            <>
              <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
              <span>Sending your agent...</span>
            </>
          ) : (
            when === "scheduled" ? (
              <>
                <Icon shape={ICON.calendar} className="size-5" />
                Schedule the join
              </>
            ) : (
              "Join meeting"
            )
          )}
        </Button>
      </>
    );
  })();

  return (
    <Dialog
      open={open}
      title={dialogTitle}
      onOpenChange={handleOpenChange}
      footer={footer}
      testId="join-dialog"
      state={phase.kind}
      when={when}
    >
      {phase.kind === "checking" && (
        <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
          <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
          Checking live capture...
        </p>
      )}

      {phase.kind === "check-failed" && (
        <div role="alert" className="grid gap-1 rounded-[var(--radius-md)] bg-danger-soft px-4 py-3 text-sm leading-snug text-danger">
          <p className="font-semibold">Unable to check live capture.</p>
          <p>{phase.message}</p>
        </div>
      )}

      {phase.kind === "unavailable" && (
        <div role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-warning-soft px-4 py-3 text-sm leading-snug text-warning">
          <Icon shape={ICON.alert} className="mt-0.5" />
          <p className="font-semibold">Live capture is not open yet.</p>
          <p className="col-start-2">Your agent cannot join meetings until the private pilot ends. The sample meeting shows what you will get.</p>
          <p id="join-preview-description" className="col-start-2">Preview only: this link isn't saved and your agent won't join yet.</p>
        </div>
      )}

      {open && phase.kind === "unavailable" && <PreviewLinkField />}

      {phase.kind === "quota" && (
        <div role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-warning-soft px-4 py-3 text-sm leading-snug text-warning">
          <Icon shape={ICON.warning} className="mt-0.5" />
          <p className="font-semibold">This month&apos;s {count(phase.limitSeconds / 60)} operational minutes are used.</p>
          <p className="col-start-2">
            Joins open again on {formatResetDate(phase.resetsAt)}. There is nothing to buy; the limit keeps the service safe for everyone.
          </p>
          <p className="col-start-2">
            <a href="/app/settings/usage" className="font-medium underline underline-offset-4">See usage</a>
          </p>
        </div>
      )}

      {(phase.kind === "form" || phase.kind === "submitting" || phase.kind === "error" || phase.kind === "quota") && (
        <form id="join-form" onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          <div className="grid gap-2">
            <label htmlFor="join-url" className="text-sm font-medium leading-snug text-text">Google Meet link</label>
            <Input
              id="join-url"
              type="url"
              inputMode="url"
              value={url}
              placeholder="https://meet.google.com/abc-defg-hij"
              onChange={(event) => {
                setUrl(event.target.value);
                if (errors.url) setPhase({ kind: "form" });
              }}
              aria-invalid={errors.url ? true : undefined}
              aria-describedby={errors.url ? "join-url-error" : undefined}
              className={cn("font-mono", errors.url && "border-danger")}
            />
            {errors.url && <FieldError id="join-url-error">{errors.url}</FieldError>}
          </div>

          {phase.kind !== "quota" && (
            <div className="grid gap-2">
              <label htmlFor="join-title" className="text-sm font-medium leading-snug text-text">
                Title <span className="font-normal text-text-muted">(optional)</span>
              </label>
              <Input
                id="join-title"
                type="text"
                value={title}
                placeholder="Customer interview: Halvorsen Logistics"
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          )}

          {phase.kind !== "quota" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <span className="text-sm font-medium leading-snug text-text">When</span>
                <ToggleGroup
                  aria-label="When"
                  value={[when]}
                  onValueChange={(value) => {
                    const next = value[0];
                    if (next === "now" || next === "scheduled") setWhen(next);
                  }}
                  className="flex w-full"
                >
                  <ToggleGroupItem value="now" className="flex-1 px-2">Now</ToggleGroupItem>
                  <ToggleGroupItem value="scheduled" className="flex-1 px-2">Scheduled</ToggleGroupItem>
                </ToggleGroup>
              </div>
              <div className="grid gap-2">
                <span className="text-sm font-medium leading-snug text-text">Who can open it</span>
                <ToggleGroup
                  aria-label="Who can open it"
                  value={[access]}
                  onValueChange={(value) => {
                    const next = value[0];
                    if (next === "private" || next === "workspace") setAccess(next);
                  }}
                  className="flex w-full"
                >
                  <ToggleGroupItem value="private" className="flex-1 px-2">Private</ToggleGroupItem>
                  <ToggleGroupItem value="workspace" className="flex-1 px-2">Workspace</ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
          )}

          {when === "scheduled" && phase.kind !== "quota" && (
            <div className="grid gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <label htmlFor="join-date" className="text-sm font-medium leading-snug text-text">Date</label>
                  <Input id="join-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
                </div>
                <div className="grid gap-2">
                  <label htmlFor="join-time" className="text-sm font-medium leading-snug text-text">Start time</label>
                  <Input id="join-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
                </div>
              </div>
              <div className="grid gap-2">
                <span id="join-zone-label" className="text-sm font-medium leading-snug text-text">Time zone</span>
                <Select
                  labelId="join-zone-label"
                  value={timeZone}
                  items={zones.map((zone) => ({ value: zone, label: zoneLabel(zone) }))}
                  onValueChange={setTimeZone}
                  />
              </div>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-info-soft px-4 py-3 text-sm leading-snug text-info">
                <Icon shape={ICON.calendar} className="mt-0.5" />
                <p className="font-semibold">{notice}</p>
                <p className="col-start-2">It appears in Scheduled, where you can cancel it.</p>
              </div>
            </div>
          )}

          {phase.kind !== "quota" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <span id="join-duration-label" className="text-sm font-medium leading-snug text-text">Stop after</span>
                <Select
                  labelId="join-duration-label"
                  value={durationMinutes}
                  items={DURATIONS}
                  onValueChange={setDurationMinutes}
                  />
              </div>
              <div className="grid gap-2">
                <span id="join-recipients-label" className="text-sm font-medium leading-snug text-text">Send the recap to</span>
                <Select
                  labelId="join-recipients-label"
                  value={recipients}
                  items={RECIPIENTS}
                  onValueChange={setRecipients}
                  />
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface-sunken px-4 py-3 text-sm">
            <span aria-hidden="true" className="relative grid size-9 shrink-0 place-items-center rounded-full bg-action text-caption font-semibold text-action-text">
              MS
              <span className="absolute -bottom-px -right-px size-3 rounded-full bg-brand shadow-[0_0_0_2px_var(--color-surface-raised)]" />
            </span>
            <span className="grid min-w-0 gap-0.5">
              <b className="font-medium text-text">MeetScript - recording</b>
              <span className="text-caption leading-snug text-text-muted">Joins with camera and microphone off. The host must admit it.</span>
            </span>
          </div>

          {phase.kind !== "quota" && (
            <div className="grid gap-2">
              <label htmlFor="join-consent" className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
                <Checkbox
                  id="join-consent"
                  checked={consent}
                  onCheckedChange={(next) => {
                    setConsent(next);
                    if (errors.consent) setPhase({ kind: "form" });
                  }}
                    aria-invalid={consentError ? true : undefined}
                  aria-describedby={consentError ? "join-consent-error" : undefined}
                />
                <span className="pt-0.5 text-sm leading-snug text-text">I may record this meeting, and participants will be told that it is recorded.</span>
              </label>
              {consentError && <FieldError id="join-consent-error">{consentError}</FieldError>}
            </div>
          )}
        </form>
      )}

      {phase.kind === "duplicate" && (
        <div className="grid gap-2">
          <label htmlFor="join-url-duplicate" className="text-sm font-medium leading-snug text-text">Google Meet link</label>
          <Input id="join-url-duplicate" type="url" value={url} readOnly className="font-mono" />
        </div>
      )}

      {phase.kind === "duplicate" && (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--radius-md)] bg-info-soft px-4 py-3 text-sm leading-snug text-info">
          <Icon shape={ICON.alert} className="mt-0.5" />
          <p className="font-semibold">Your agent is already in this meeting.</p>
          <p className="col-start-2">
            It started recording at {new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(phase.meeting.occurredAt))}. Open the meeting to follow it or stop it.
          </p>
        </div>
      )}

      {phase.kind === "success" && (
        <div className="grid gap-4">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-success-soft text-success">
            <Icon shape={ICON.check} className="size-7" />
          </span>
          <p className="font-heading text-h2 font-normal leading-heading text-text">Your agent is on its way.</p>
          <p className="text-base leading-relaxed text-text-muted">
            It joins &quot;{phase.meeting.title}&quot; in a few seconds. Admit &quot;MeetScript - recording&quot; when Google Meet asks.
          </p>
        </div>
      )}

      {submitting && <p role="status" className="sr-only">Sending your agent</p>}
    </Dialog>
  );
}

export function JoinDialog() {
  return (
    <ErrorBoundary component="JoinDialog">
      <JoinDialogScreen />
    </ErrorBoundary>
  );
}
