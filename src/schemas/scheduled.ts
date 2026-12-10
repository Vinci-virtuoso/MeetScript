// The Scheduled contract shared by the server and the browser (S-20). One row is one occurrence of
// an event the agent will attend, normalized into the attendee's own day. The list is a window of at
// most 90 days and 100 occurrences; the client groups by the day key the server computed, so the
// browser never re-derives a time zone rule.
import { z } from "zod";

/** The horizon the schedule is allowed to cover. */
export const SCHEDULED_WINDOW_DAYS = 90;
export const SCHEDULED_WINDOW_MS = SCHEDULED_WINDOW_DAYS * 24 * 60 * 60_000;
/** The most occurrences one schedule answers with; the 90-day cap in the pager copy. */
export const SCHEDULED_MAX_ROWS = 100;
/** One agenda page. */
export const SCHEDULED_PAGE_SIZE = 25;

export const SCHEDULED_STATES = ["scheduled", "rescheduled", "cancelled", "conflict", "missed", "blocked"] as const;
export type ScheduledState = (typeof SCHEDULED_STATES)[number];

export const SCHEDULED_VIEWS = ["month", "agenda"] as const;
export type ScheduledView = (typeof SCHEDULED_VIEWS)[number];

/** GET /api/scheduled?from=&to=&cursor=&timeZone= */
export const ScheduledQuerySchema = z.object({
  from: z.string().max(40, "Send the window start as an ISO time.").optional(),
  to: z.string().max(40, "Send the window end as an ISO time.").optional(),
  cursor: z.string().max(200, "The page cursor is not valid.").optional(),
  timeZone: z.string().max(64, "Choose a time zone such as Europe/London.").optional(),
});
export type ScheduledQuery = z.infer<typeof ScheduledQuerySchema>;

/** POST /api/scheduled/:id/cancel: the revision the caller reviewed fences the write. */
export const ScheduledCancelSchema = z.object({
  revision: z.number().int("Send the revision you reviewed.").min(0).max(1_000_000).optional(),
});
export type ScheduledCancel = z.infer<typeof ScheduledCancelSchema>;

export const ScheduledOccurrenceSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  workspaceId: z.string(),
  workspaceName: z.string(),
  agentId: z.string(),
  title: z.string(),
  /** The state the page draws: scheduled, rescheduled, cancelled, conflict, missed or blocked. */
  state: z.enum(SCHEDULED_STATES),
  /** The stored lifecycle state, for a detail view that must not invent one. */
  rawState: z.string(),
  source: z.string(),
  timezone: z.string(),
  startsAtUtc: z.number(),
  endsAtUtc: z.number(),
  /** The occurrence's own calendar day in the requested time zone. */
  dayKey: z.string(),
  dayLabel: z.string(),
  organizerEmail: z.string().nullable(),
  organizerName: z.string().nullable(),
  recurrenceRule: z.string().nullable(),
  meetUrl: z.string().nullable(),
  conflictWith: z.array(z.string()),
  conflictStartsAtUtc: z.number().nullable(),
  conflictEndsAtUtc: z.number().nullable(),
  blockedReason: z.string().nullable(),
  cancelledAt: z.number().nullable(),
  cancelledBy: z.string().nullable(),
  revision: z.number(),
});
export type ScheduledOccurrenceDto = z.infer<typeof ScheduledOccurrenceSchema>;

export const ScheduledResponseSchema = z.object({
  rows: z.array(ScheduledOccurrenceSchema),
  nextCursor: z.string().nullable(),
  count: z.number(),
  timeZone: z.string(),
  timeZoneLabel: z.string(),
  windowStart: z.number(),
  windowEnd: z.number(),
  pageSize: z.number(),
  maxRows: z.number(),
});
export type ScheduledResponse = z.infer<typeof ScheduledResponseSchema>;

const ScheduledCursorSchema = z.object({ offset: z.number().int().min(0).max(1_000_000) });

function toBase64Url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string | null {
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    return atob(padded);
  } catch {
    return null;
  }
}

export function encodeScheduledCursor(offset: number): string {
  return toBase64Url(JSON.stringify({ offset }));
}

/** The decoded offset, or null for a cursor this build did not produce. */
export function decodeScheduledCursor(value: string): number | null {
  const raw = fromBase64Url(value);
  if (!raw) return null;
  try {
    const parsed = ScheduledCursorSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.offset : null;
  } catch {
    return null;
  }
}

/** True for an IANA time zone name Intl accepts. */
export function isValidScheduledTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const DAY_KEY_FORMAT = "en-CA";

/** The calendar day an instant falls on in one time zone, as YYYY-MM-DD. */
export function dayKey(value: number, timeZone: string): string {
  return new Intl.DateTimeFormat(DAY_KEY_FORMAT, {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

/** "Thursday 10 December", the day agenda's heading in the same time zone. */
export function dayLabel(value: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(value));
}

/** "Europe/London (GMT)": the zone and the offset label the page's lead names. */
export function timeZoneLabel(timeZone: string, at: number = Date.now()): string {
  let short = "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "short" }).formatToParts(new Date(at));
    short = parts.find((part) => part.type === "timeZoneName")?.value ?? "UTC";
  } catch {
    short = "UTC";
  }
  // Chrome renders the zero offset as "GMT+0"; the design names it "GMT".
  return `${timeZone} (${short.replace(/^GMT[+-]0$/, "GMT")})`;
}

/** "2026-12-10" for a Date, in its own local zone (the page's month window). */
export function localDayKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface ScheduledQueryInput {
  from?: string;
  to?: string;
  cursor?: string;
  timeZone?: string;
}

export function scheduledUrl(input: ScheduledQueryInput = {}): string {
  const params = new URLSearchParams();
  if (input.from) params.set("from", input.from);
  if (input.to) params.set("to", input.to);
  if (input.cursor) params.set("cursor", input.cursor);
  if (input.timeZone) params.set("timeZone", input.timeZone);
  const query = params.toString();
  return query ? `/api/scheduled?${query}` : "/api/scheduled";
}

export function scheduledCancelUrl(id: string): string {
  return `/api/scheduled/${encodeURIComponent(id)}/cancel`;
}
