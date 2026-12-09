// auth_events repository. loginbase 3.x writes its statistics to eventbase's events table; this
// table keeps the raw login funnel from the onEvent hook (src/server/auth/login.ts).
import { nowMs } from "./ids.js";

export interface AuthEventInput {
  event?: unknown;
  outcome?: unknown;
  provider?: unknown;
  userId?: unknown;
  flowId?: unknown;
  isNewUser?: unknown;
  [key: string]: unknown;
}

export interface AuthEventCf {
  country?: string;
  asn?: number;
  colo?: string;
  timezone?: string;
}

const COLUMNS = new Set([
  "at",
  "event",
  "outcome",
  "provider",
  "userId",
  "flowId",
  "isNewUser",
  "clientVersion",
  "clientPlatform",
]);

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value.slice(0, 256) : null;
}

/** Write one raw auth event. Extra fields go into the meta JSON, never into their own columns. */
export async function recordAuthEvent(db: D1Database, input: AuthEventInput, cf: AuthEventCf = {}): Promise<void> {
  const event = text(input.event) ?? "unknown";
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!COLUMNS.has(key) && value !== undefined) extra[key] = value;
  }
  const isNewUser = typeof input.isNewUser === "boolean" ? (input.isNewUser ? 1 : 0) : null;
  await db
    .prepare(
      "INSERT INTO auth_events (at, event, outcome, provider, user_id, flow_id, is_new_user, country, asn, colo, timezone, meta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      nowMs(),
      event,
      text(input.outcome),
      text(input.provider),
      text(input.userId),
      text(input.flowId),
      isNewUser,
      text(cf.country),
      typeof cf.asn === "number" ? cf.asn : null,
      text(cf.colo),
      text(cf.timezone),
      Object.keys(extra).length > 0 ? JSON.stringify(extra) : null,
    )
    .run();
}
