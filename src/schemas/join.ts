// The join contract shared by the server and the browser. normalizeMeetUrl is the one Google Meet
// link rule: https, the google meet host, one 3-4-3 code, no extra path, canonical output. The
// dialog and POST /api/meetings read the same function, so the field error and the stored link never
// disagree.
import { z } from "zod";
import { EmailSchema } from "./auth.js";
import { MeetingRowSchema } from "./meetings.js";

/** The approved S-15 error copy, exactly as the artboard draws it. */
export const MEET_URL_ERROR =
  "Use a Google Meet link, such as https://meet.google.com/abc-defg-hij. Zoom and Teams links are not supported.";

export const MEET_CODE_PATTERN = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

export interface NormalizedMeetUrl {
  /** The canonical link stored on the meeting. */
  url: string;
  /** The 3-4-3 code used for the active-link dedupe. */
  code: string;
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/** The canonical Google Meet link, or null when the value is not one. */
export function normalizeMeetUrl(input: string): NormalizedMeetUrl | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.hostname.toLowerCase() !== "meet.google.com") return null;
  const decoded = safeDecode(parsed.pathname);
  if (!decoded) return null;
  const path = decoded.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!path || path.includes("/")) return null;
  const code = path.toLowerCase();
  if (!MEET_CODE_PATTERN.test(code)) return null;
  return { url: `https://meet.google.com/${code}`, code };
}

/** True for an IANA time zone name Intl accepts. */
export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** "1 Jan 2027", the reset date the quota copy names, in UTC. */
export function formatResetDate(value: number): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

/** The monthly limit sentence the route and the dialog share. */
export function quotaMessage(limitSeconds: number, resetsAt: number): string {
  const minutes = Math.round(limitSeconds / 60);
  return `The monthly limit of ${new Intl.NumberFormat("en-GB").format(minutes)} operational minutes is used. It resets on ${formatResetDate(resetsAt)}.`;
}

export const JOIN_WHEN = ["now", "scheduled"] as const;
export const JOIN_VISIBILITY = ["private", "workspace"] as const;

/** POST /api/meetings. `url` is narrowed by normalizeMeetUrl in the route, so its schema is a string. */
export const JoinRequestSchema = z.object({
  url: z.string().trim().min(1, MEET_URL_ERROR).max(2048, "Use a link of 2,048 characters or fewer."),
  title: z.string().trim().max(120, "Use 120 characters or fewer.").optional(),
  timezone: z.string().trim().min(1, "Choose a time zone.").max(64, "Choose a time zone."),
  visibility: z.enum(JOIN_VISIBILITY),
  durationMinutes: z.number().int().min(5, "Join for at least 5 minutes.").max(1440, "Use 1,440 minutes or fewer."),
  when: z.enum(JOIN_WHEN),
  startsAt: z.iso.datetime({ offset: true, message: "Choose a valid date and time." }).optional(),
  recipients: z.array(EmailSchema).max(50, "Use 50 recipients or fewer.").default([]),
  consent: z.boolean(),
  consentVersion: z.string().trim().min(1, "Approve the recording disclosure.").max(64),
});
export type JoinRequest = z.infer<typeof JoinRequestSchema>;

/** The join answer; duplicate is true when the active link already has a meeting. */
export const JoinResponseSchema = z.object({
  meeting: MeetingRowSchema,
  duplicate: z.boolean().optional(),
  occurrenceId: z.string().nullable().optional(),
});
export type JoinResponse = z.infer<typeof JoinResponseSchema>;
