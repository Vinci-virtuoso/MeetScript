// Deterministic MIME and iCalendar normalization for the agent inbox. No network and no language
// model runs in the authority path: the same bytes always give the same parsed invitation and the
// same fingerprint, so a duplicate delivery is recognized and an ambiguous one is never guessed.
// The parser only reports; the owner's approval is the only thing that schedules anything.

export type ParseState = "needs_approval" | "invalid" | "cancelled" | "ignored";

export interface ParsedInvitation {
  method: string;
  state: ParseState;
  /** A stable hex digest of the calendar identity, used by the (agent, fingerprint) unique index. */
  fingerprint: string;
  subject: string;
  fromAddress: string;
  fromName: string | null;
  title: string;
  organizerEmail: string | null;
  organizerDomain: string | null;
  /** The domain the sender's address is on when it matches the organizer; null when it does not. */
  organizerSignedBy: string | null;
  senderVerified: boolean;
  meetUrl: string | null;
  meetLinks: string[];
  startsAtUtc: number | null;
  endsAtUtc: number | null;
  timezone: string | null;
  calendarUid: string | null;
  sequence: number | null;
  recurrenceRule: string | null;
  recipients: string[];
  attachments: string[];
  /** One plain sentence naming why a person must look at this, or null for a clean invitation. */
  issue: string | null;
}

export interface InboundMail {
  raw: string;
}

/** The extensions the parser refuses to carry into an approval. */
const UNSAFE_EXTENSIONS = ["exe", "com", "scr", "bat", "cmd", "msi", "jar", "js", "mjs", "vbs", "ps1", "hta", "iso", "dll", "lnk"];

/** The recurrence parts this build can schedule honestly; anything else is held for a person. */
const RECURRENCE_KEYS = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "WKST"]);
const RECURRENCE_FREQ = new Set(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);

const MEET_PATTERN = /https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}/gi;
const AUTOMATIC_SUBJECT = /^(automatic reply|auto reply|out of office|autoreply)\b/i;
const SUBJECT_PREFIXES = /^(re|fwd|fw|invitation|updated invitation|cancelled|canceled|accepted|declined|tentative)\s*:\s*/i;

interface Part {
  headers: Map<string, string>;
  body: string;
}

function normalizeNewlines(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function headerValue(headers: Map<string, string>, name: string): string | null {
  const value = headers.get(name.toLowerCase());
  return value === undefined ? null : value.trim();
}

function unfold(value: string): string {
  return value.replace(/\n[ \t]/g, "");
}

/** Split one MIME entity into its headers and the rest of the entity. */
function splitEntity(entity: string): { headers: Map<string, string>; body: string } {
  const text = normalizeNewlines(entity);
  const separator = text.indexOf("\n\n");
  const head = separator === -1 ? text : text.slice(0, separator);
  const body = separator === -1 ? "" : text.slice(separator + 2);
  const headers = new Map<string, string>();
  for (const line of unfold(head).split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    headers.set(name, headers.has(name) ? `${headers.get(name)}, ${value}` : value);
  }
  return { headers, body };
}

function charsetOf(value: string | null): string {
  const match = value?.match(/charset="?([^";]+)"?/i);
  return (match?.[1] ?? "utf-8").toLowerCase();
}

function decodeBase64(value: string): string {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  if (!clean) return "";
  try {
    return atob(clean);
  } catch {
    return "";
  }
}

function decodeQuotedPrintable(value: string): string {
  const joined = value.replace(/=\n/g, "");
  const bytes: number[] = [];
  for (let index = 0; index < joined.length; index += 1) {
    const char = joined[index] ?? "";
    if (char === "=" && /^[0-9A-Fa-f]{2}$/.test(joined.slice(index + 1, index + 3))) {
      bytes.push(Number.parseInt(joined.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(char.charCodeAt(0) & 0xff);
    }
  }
  return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
}

function decodeBody(headers: Map<string, string>, body: string): string {
  const encoding = (headerValue(headers, "content-transfer-encoding") ?? "").toLowerCase();
  if (encoding === "base64") return decodeBase64(body);
  if (encoding === "quoted-printable") return decodeQuotedPrintable(body);
  return body;
}

function boundaryOf(contentType: string | null): string | null {
  const match = contentType?.match(/boundary="?([^";]+)"?/i);
  return match?.[1] ?? null;
}

function filenameOf(headers: Map<string, string>): string | null {
  const disposition = headerValue(headers, "content-disposition");
  const type = headerValue(headers, "content-type");
  const match = disposition?.match(/filename\*?="?([^";]+)"?/i) ?? type?.match(/name="?([^";]+)"?/i);
  return match?.[1]?.trim() ?? null;
}

/** Walk a message into its decoded leaf parts, in order. */
function collectParts(entity: string, parts: Part[] = []): Part[] {
  const { headers, body } = splitEntity(entity);
  const contentType = headerValue(headers, "content-type");
  const boundary = boundaryOf(contentType);
  if (boundary) {
    const chunks = normalizeNewlines(body).split(`--${boundary}`);
    for (const chunk of chunks) {
      const trimmed = chunk.replace(/^\n/, "").replace(/\n$/, "");
      if (!trimmed || trimmed === "--" || trimmed.startsWith("--")) continue;
      collectParts(trimmed, parts);
    }
    return parts;
  }
  parts.push({ headers, body: decodeBody(headers, body) });
  return parts;
}

interface IcsProperty {
  name: string;
  params: string;
  value: string;
}

function icsProperties(calendar: string): IcsProperty[] {
  const lines = unfold(normalizeNewlines(calendar)).split("\n").filter((line) => line.trim() !== "");
  const properties: IcsProperty[] = [];
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const left = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const semicolon = left.indexOf(";");
    const name = (semicolon === -1 ? left : left.slice(0, semicolon)).trim().toUpperCase();
    const params = semicolon === -1 ? "" : left.slice(semicolon + 1);
    properties.push({ name, params, value });
  }
  return properties;
}

function unescapeIcs(value: string): string {
  return value.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function paramValue(params: string, name: string): string | null {
  const match = params.match(new RegExp(`${name}=("?)([^";]+)\\1`, "i"));
  return match?.[2]?.trim() ?? null;
}

function addressOf(value: string): string | null {
  const packed = value.match(/<([^>]+)>/);
  const address = (packed?.[1] ?? value).trim().replace(/^mailto:/i, "");
  return address.includes("@") ? address.toLowerCase() : null;
}

function domainOf(address: string | null): string | null {
  if (!address) return null;
  const at = address.lastIndexOf("@");
  return at === -1 ? null : address.slice(at + 1).toLowerCase();
}

/** The UTC offset of an IANA zone at an instant, or null for a zone this runtime does not know. */
function zoneOffsetMs(timeZone: string, instant: number): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(instant));
    const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - instant;
  } catch {
    return null;
  }
}

/** A wall-clock time in an IANA zone as its UTC instant (two passes settle a DST boundary). */
function zonedWallClockToUtc(wallClockAsUtc: number, timeZone: string): number | null {
  const first = zoneOffsetMs(timeZone, wallClockAsUtc);
  if (first === null) return null;
  const second = zoneOffsetMs(timeZone, wallClockAsUtc - first);
  return second === null ? null : wallClockAsUtc - second;
}

/**
 * Parse one iCalendar timestamp. The UTC form and a TZID-qualified local time become UTC; a floating
 * time is read as UTC. A TZID this runtime cannot resolve gives null, so the invitation is held for
 * review instead of being scheduled at a wrong instant.
 */
function parseIcsDate(value: string, params: string): { ms: number; timezone: string } | null {
  const raw = value.trim();
  const utc = raw.endsWith("Z");
  const base = utc ? raw.slice(0, -1) : raw;
  const match = base.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const ms = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour ?? 0),
    Number(minute ?? 0),
    Number(second ?? 0),
  );
  const tzid = paramValue(params, "TZID")?.replace(/^"|"$/g, "");
  if (utc || !tzid) return { ms, timezone: tzid || "UTC" };
  const zoned = zonedWallClockToUtc(ms, tzid);
  return zoned === null ? null : { ms: zoned, timezone: tzid };
}

function parseDuration(value: string): number | null {
  const match = value.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!match) return null;
  const [, days, hours, minutes, seconds] = match;
  const total =
    Number(days ?? 0) * 86_400_000 +
    Number(hours ?? 0) * 3_600_000 +
    Number(minutes ?? 0) * 60_000 +
    Number(seconds ?? 0) * 1000;
  return total > 0 ? total : null;
}

/** True when the repeat rule is one this build can schedule; false holds the invitation. */
export function supportedRepeatRule(rule: string): boolean {
  const parts = rule.trim().split(";").filter(Boolean);
  for (const part of parts) {
    const [key, value = ""] = part.split("=");
    const name = key.trim().toUpperCase();
    if (!RECURRENCE_KEYS.has(name)) return false;
    if (name === "FREQ" && !RECURRENCE_FREQ.has(value.trim().toUpperCase())) return false;
    if ((name === "INTERVAL" || name === "COUNT" || name === "BYMONTHDAY" || name === "BYMONTH") && !/^\d+(,\d+)*$/.test(value.trim())) {
      return false;
    }
    if (name === "BYDAY" && !/^(-?\d+)?(MO|TU|WE|TH|FR|SA|SU)(,(-?\d+)?(MO|TU|WE|TH|FR|SA|SU))*$/i.test(value.trim())) {
      return false;
    }
  }
  return parts.some((part) => part.toUpperCase().startsWith("FREQ="));
}

function unsafeAttachment(value: string): boolean {
  const trimmed = value.trim();
  const scheme = trimmed.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  if (scheme && scheme !== "https" && scheme !== "http") return true;
  const path = trimmed.split(/[?#]/)[0] ?? "";
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  return path.includes(".") && UNSAFE_EXTENSIONS.includes(extension);
}

function meetLinksIn(values: Array<string | null>): string[] {
  const found: string[] = [];
  for (const value of values) {
    if (!value) continue;
    for (const match of value.match(MEET_PATTERN) ?? []) {
      const link = match.toLowerCase();
      if (!found.includes(link)) found.push(link);
    }
  }
  return found;
}

/** FNV-1a over the normalized identity, 16 hex characters. Deterministic across runs and runtimes. */
export function fingerprintOf(input: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

function subjectTitle(subject: string): string {
  let title = subject.trim();
  for (let index = 0; index < 3; index += 1) {
    const next = title.replace(SUBJECT_PREFIXES, "").trim();
    if (next === title) break;
    title = next;
  }
  return title;
}

function displayName(value: string | null): string | null {
  if (!value) return null;
  const name = value.replace(/<[^>]*>/g, "").replace(/"/g, "").trim();
  return name === "" ? null : name;
}

export function parseInvitation(mail: InboundMail): ParsedInvitation {
  const { headers, body } = splitEntity(mail.raw);
  const subject = headerValue(headers, "subject") ?? "";
  const fromHeader = headerValue(headers, "from");
  const fromAddress = addressOf(fromHeader ?? "") ?? "";
  const fromName = displayName(fromHeader);
  const parts = collectParts(mail.raw);

  let calendar = "";
  const textChunks: string[] = [];
  const attachments: string[] = [];
  for (const part of parts) {
    const type = (headerValue(part.headers, "content-type") ?? "text/plain").toLowerCase();
    const filename = filenameOf(part.headers);
    if (filename) attachments.push(filename);
    if (type.includes("text/calendar")) {
      if (!calendar) calendar = part.body;
    } else if (type.includes("text/plain") || type.includes("text/html")) {
      textChunks.push(part.body);
    }
  }
  if (!calendar) {
    const inline = parts.map((part) => part.body).find((value) => value.includes("BEGIN:VCALENDAR"));
    if (inline) calendar = inline;
  }

  const properties = calendar ? icsProperties(calendar) : [];
  const events: IcsProperty[] = [];
  let insideEvent = false;
  for (const property of properties) {
    if (property.name === "BEGIN" && property.value.trim().toUpperCase() === "VEVENT") {
      insideEvent = true;
      continue;
    }
    if (property.name === "END" && property.value.trim().toUpperCase() === "VEVENT") {
      insideEvent = false;
      continue;
    }
    if (insideEvent) events.push(property);
  }
  const first = (name: string): IcsProperty | undefined => events.find((property) => property.name === name);
  const all = (name: string): IcsProperty[] => events.filter((property) => property.name === name);

  const method = properties.find((property) => property.name === "METHOD")?.value.trim().toUpperCase() ?? "";
  const uid = first("UID")?.value.trim() ?? null;
  const sequenceValue = Number(first("SEQUENCE")?.value.trim() ?? "");
  const sequence = Number.isFinite(sequenceValue) ? sequenceValue : null;
  const summary = first("SUMMARY")?.value.trim();
  const organizerProperty = first("ORGANIZER");
  const organizerEmail = organizerProperty ? addressOf(organizerProperty.value) : null;
  const organizerDomain = domainOf(organizerEmail);
  const senderDomain = domainOf(fromAddress);
  const attendees = all("ATTENDEE").map((property) => addressOf(property.value)).filter((value): value is string => value !== null);
  const recipients: string[] = [];
  for (const attendee of attendees) if (!recipients.includes(attendee)) recipients.push(attendee);

  const startProperty = first("DTSTART");
  const start = startProperty ? parseIcsDate(startProperty.value, startProperty.params) : null;
  const endProperty = first("DTEND");
  const end = endProperty ? parseIcsDate(endProperty.value, endProperty.params) : null;
  const duration = first("DURATION")?.value ?? null;
  const durationMs = duration ? parseDuration(duration) : null;
  const startsAtUtc = start?.ms ?? null;
  const endsAtUtc = end?.ms ?? (startsAtUtc !== null && durationMs !== null ? startsAtUtc + durationMs : startsAtUtc);
  const recurrenceRule = first("RRULE")?.value.trim() ?? null;

  const icsLinks = all("URL").map((property) => property.value);
  const conferenceLinks = all("X-GOOGLE-CONFERENCE").map((property) => property.value);
  const descriptionLinks = all("DESCRIPTION").map((property) => unescapeIcs(property.value));
  const locationLinks = all("LOCATION").map((property) => property.value);
  const attachValues = all("ATTACH").map((property) => property.value);
  for (const value of attachValues) {
    const filename = value.split("/").pop() ?? value;
    if (filename) attachments.push(filename);
  }
  const meetLinks = meetLinksIn([...conferenceLinks, ...icsLinks, ...descriptionLinks, ...locationLinks, ...textChunks]);

  const automatic =
    AUTOMATIC_SUBJECT.test(subject) ||
    ((headerValue(headers, "auto-submitted") ?? "").toLowerCase() !== "" &&
      (headerValue(headers, "auto-submitted") ?? "").toLowerCase() !== "no");
  const senderVerified = organizerEmail !== null && fromAddress !== "" && organizerEmail === fromAddress;
  const title = summary ? unescapeIcs(summary) : subjectTitle(subject);

  const base: ParsedInvitation = {
    method,
    state: "needs_approval",
    fingerprint: fingerprintOf(
      uid ? `${method}|${uid}|${sequence ?? 0}|${organizerEmail ?? ""}|${startsAtUtc ?? 0}` : `${fromAddress}|${subject}|${startsAtUtc ?? 0}|${meetLinks.join(",")}`,
    ),
    subject,
    fromAddress,
    fromName,
    title,
    organizerEmail,
    organizerDomain,
    organizerSignedBy: senderVerified ? senderDomain : null,
    senderVerified,
    meetUrl: meetLinks[0] ?? null,
    meetLinks,
    startsAtUtc,
    endsAtUtc: endsAtUtc,
    timezone: start?.timezone ?? null,
    calendarUid: uid,
    sequence,
    recurrenceRule,
    recipients,
    attachments,
    issue: null,
  };

  if (automatic) {
    return { ...base, state: "ignored", issue: "This is an automatic reply, not an invitation." };
  }
  if (method === "CANCEL") {
    return { ...base, state: "cancelled", issue: "The organizer cancelled this meeting." };
  }
  const unsafe = attachValues.some(unsafeAttachment) || attachments.some(unsafeAttachment);
  if (unsafe) {
    return { ...base, state: "invalid", issue: "It carries an attachment this agent will not open, so it needs your review." };
  }
  if (meetLinks.length > 1) {
    return {
      ...base,
      state: "invalid",
      issue: "It contains two different Google Meet links, and we never guess which one is right. The sender is also not an approved organizer.",
    };
  }
  if (meetLinks.length === 0) {
    return { ...base, state: "invalid", issue: "It contains no Google Meet link, so there is nothing the agent could attend." };
  }
  if (recurrenceRule && !supportedRepeatRule(recurrenceRule)) {
    return { ...base, state: "invalid", issue: "It uses a repeat rule this agent cannot schedule, so it is held for your review." };
  }
  if (startsAtUtc === null) {
    return { ...base, state: "invalid", issue: "It has no start time this parser can read, so it is held for your review." };
  }
  if (!organizerEmail) {
    return {
      ...base,
      issue: "No organizer is named in the invitation, so an attendee address alone grants no authority.",
    };
  }
  if (!senderVerified) {
    return {
      ...base,
      issue: "The sender is not the organizer in the invitation, so a person has to approve it.",
    };
  }
  if (!calendar) {
    return {
      ...base,
      issue: "There is no calendar invitation attached, so the agent checks the link with you first.",
    };
  }
  return base;
}
