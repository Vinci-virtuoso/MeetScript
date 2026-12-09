// Display helpers for minutes, transcripts and delivery history. Dates use the visitor's locale
// and time zone; durations and source offsets stay plain clock values.
const locale = typeof navigator === "undefined" ? "en-US" : navigator.language || "en-US";

export function date(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(ms));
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
