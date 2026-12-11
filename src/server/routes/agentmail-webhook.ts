// POST /api/webhooks/agentmail: the AgentMail inbound pilot. AgentMail (via Svix) posts a signed
// `message.received` event; the route verifies the signature over the raw body, accepts only the one
// pilot inbox, fetches the original message from the AgentMail API and stores it with the same
// deterministic invitation parser as every other invitation. A stored invitation always waits for the
// owner's approval: this route never schedules, joins or records anything.
//
// The route is inert (404) unless AGENTMAIL_PILOT_INBOX_ID, AGENTMAIL_WEBHOOK_SECRET and
// AGENTMAIL_API_KEY are all set, which only a test environment does. Logs carry ids and outcomes,
// never addresses, subjects or message content.
import { Hono } from "hono";
import { findAgentByInboundAddress, ingestInvitation } from "../../db/index.js";
import { ApiError } from "../http.js";
import { errorFields, log } from "../log.js";

export const agentmailWebhookRoutes = new Hono<{ Bindings: Env }>();

const AGENTMAIL_API = "https://api.agentmail.to/v0";
const TOLERANCE_SECONDS = 5 * 60;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_RAW_BYTES = 2 * 1024 * 1024;

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Svix signature check: HMAC-SHA256 of `id.timestamp.body` under the base64 secret after `whsec_`. */
export async function verifySvixSignature(
  secret: string,
  headers: { id: string | undefined; timestamp: string | undefined; signature: string | undefined },
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    keyBytes = base64ToBytes(secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret);
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = bytesToBase64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return signature
    .split(" ")
    .map((part) => part.trim())
    .some((part) => part.startsWith("v1,") && constantTimeEqual(part.slice(3), expected));
}

interface ReceivedEvent {
  event_type?: string;
  event_id?: string;
  message?: { inbox_id?: string; message_id?: string; timestamp?: string; created_at?: string };
}

async function fetchRawMessage(apiKey: string, inboxId: string, messageId: string): Promise<string> {
  const meta = await fetch(
    `${AGENTMAIL_API}/inboxes/${encodeURIComponent(inboxId)}/messages/${encodeURIComponent(messageId)}/raw`,
    { headers: { Authorization: `Bearer ${apiKey}` } },
  );
  if (!meta.ok) throw new Error(`raw message lookup answered ${meta.status}`);
  const { download_url: url, size } = (await meta.json()) as { download_url?: string; size?: number };
  if (!url || !url.startsWith("https://")) throw new Error("raw message lookup gave no https download URL");
  if (typeof size === "number" && size > MAX_RAW_BYTES) throw new Error("raw message is larger than the pilot limit");
  const download = await fetch(url);
  if (!download.ok) throw new Error(`raw message download answered ${download.status}`);
  const raw = await download.text();
  if (raw.length > MAX_RAW_BYTES) throw new Error("raw message is larger than the pilot limit");
  return raw;
}

// @public signed by AgentMail; inert unless the pilot is configured
agentmailWebhookRoutes.post("/api/webhooks/agentmail", async (c) => {
  const { AGENTMAIL_PILOT_INBOX_ID: pilotInbox, AGENTMAIL_WEBHOOK_SECRET: secret, AGENTMAIL_API_KEY: apiKey } = c.env;
  if (!pilotInbox || !secret || !apiKey) throw new ApiError(404, "not_found", "Not found.");

  const body = await c.req.text();
  if (body.length > MAX_BODY_BYTES) throw new ApiError(413, "too_large", "The event is too large.");
  const signed = await verifySvixSignature(
    secret,
    { id: c.req.header("svix-id"), timestamp: c.req.header("svix-timestamp"), signature: c.req.header("svix-signature") },
    body,
  );
  if (!signed) {
    log("warn", "agentmail_webhook_rejected", { reason: "signature" });
    throw new ApiError(401, "unauthorized", "The signature does not match.");
  }

  let event: ReceivedEvent;
  try {
    event = JSON.parse(body) as ReceivedEvent;
  } catch {
    throw new ApiError(400, "bad_request", "The event is not JSON.");
  }
  // Only clean deliveries: spam, blocked and unauthenticated variants are acknowledged and dropped.
  if (event.event_type !== "message.received") {
    log("info", "agentmail_webhook_ignored", { eventId: event.event_id ?? null, eventType: event.event_type ?? null });
    return c.body(null, 204);
  }
  const inboxId = event.message?.inbox_id;
  const messageId = event.message?.message_id;
  if (!inboxId || !messageId) throw new ApiError(400, "bad_request", "The event has no inbox or message id.");
  if (inboxId.toLowerCase() !== pilotInbox.toLowerCase()) {
    log("info", "agentmail_webhook_ignored", { eventId: event.event_id ?? null, reason: "not_pilot_inbox" });
    return c.body(null, 204);
  }
  const agent = await findAgentByInboundAddress(c.env.DB, inboxId);
  if (!agent) {
    log("warn", "agentmail_webhook_unmapped", { eventId: event.event_id ?? null });
    return c.body(null, 204);
  }

  let raw: string;
  try {
    raw = await fetchRawMessage(apiKey, inboxId, messageId);
  } catch (err) {
    // A non-2xx makes AgentMail retry; the parser's fingerprint dedupes the eventual success.
    log("error", "agentmail_raw_fetch_failed", { eventId: event.event_id ?? null, ...errorFields(err) });
    throw new ApiError(502, "upstream", "The message could not be fetched yet.");
  }
  const receivedAt = Date.parse(event.message?.timestamp ?? event.message?.created_at ?? "");
  const result = await ingestInvitation(c.env.DB, {
    ownerId: agent.ownerId,
    agentId: agent.id,
    raw,
    receivedAt: Number.isFinite(receivedAt) ? receivedAt : undefined,
  });
  log("info", "agentmail_webhook_stored", {
    eventId: event.event_id ?? null,
    invitationId: result.invitation.id,
    created: result.created,
    state: result.invitation.state,
  });
  return c.body(null, 204);
});
