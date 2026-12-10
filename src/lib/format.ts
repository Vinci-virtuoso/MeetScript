// Display helpers for minutes, transcripts and delivery history. Dates use the visitor's locale
// and time zone; durations and source offsets stay plain clock values.
const locale = typeof navigator === "undefined" ? "en-US" : navigator.language || "en-US";

export function date(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(ms));
}

export function dateTime(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
}

/** Elapsed clock value: mm:ss under an hour, h:mm:ss above it. */
export function offset(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Human duration for a meeting or a usage line. */
export function duration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
  if (m > 0) return `${m} min`;
  return `${total} sec`;
}

export function persons(count: number): string {
  return count === 1 ? "1 person" : `${count} people`;
}

/** The current page path and query, for sign-in round trips. */
export function herePath(): string {
  if (typeof location === "undefined") return "/";
  return location.pathname + location.search;
}

/** "maya.okafor@example.com" -> "Maya"; the greeting's first name without a profile field. */
export function firstName(email: string): string {
  const local = email.split("@")[0] ?? email;
  const first = local.split(/[._+-]/).find((part) => part.length > 0) ?? local;
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

/** Time-of-day greeting, from the visitor's clock. */
export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** "Wednesday 9 December", the greeting eyebrow. */
export function weekdayDate(value: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(value);
}

/** "Mon 7 Dec", the compact date in a row. */
export function shortDay(value: number | string): string {
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(ms));
}

/** "10:00", a clock time in the visitor's zone. */
export function clockTime(value: number | string): string {
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
}

/** "now", "2 hours ago", "6 days ago", or the date once it is older than a month. */
export function relativeTime(value: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - value);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 5) return "now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days < 31) return days === 1 ? "1 day ago" : `${days} days ago`;
  return date(value);
}

/** A user agent string as "Firefox on macOS" for the signed-in devices list. */
export function deviceName(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent) && !/Chromium\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "Browser";
  const os = /iPhone/.test(userAgent)
    ? "iPhone"
    : /iPad/.test(userAgent)
      ? "iPad"
      : /Android/.test(userAgent)
        ? "Android"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Windows/.test(userAgent)
            ? "Windows"
            : /Linux/.test(userAgent)
              ? "Linux"
              : "an unknown device";
  return `${browser} on ${os}`;
}

/** A whole number with the visitor's separators, for usage minutes. */
export function count(value: number): string {
  return new Intl.NumberFormat(locale).format(Math.max(0, Math.round(value)));
}
