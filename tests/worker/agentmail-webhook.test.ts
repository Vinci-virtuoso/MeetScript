// AgentMail inbound pilot: the signed webhook stores a received calendar invitation in the owner's
// inbox, once, pending approval. Signature, pilot-inbox scope, retries and upstream failure.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAgent, createWorkspace, findOrCreateUser, listInboxInvitations } from "../../src/db/index.js";
import { verifySvixSignature } from "../../src/server/routes/agentmail-webhook.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const SECRET_BYTES = "c2lnbmluZy1zZWNyZXQtZm9yLXRoZS1waWxvdC10ZXN0";
const SECRET = `whsec_${SECRET_BYTES}`;
const API_KEY = "am_test_key";

let seq = 0;
let inbox = "";

const pilotEnv = () => ({ ...env, AGENTMAIL_PILOT_INBOX_ID: inbox, AGENTMAIL_WEBHOOK_SECRET: SECRET, AGENTMAIL_API_KEY: API_KEY });

const CALENDAR = [
  "BEGIN:VCALENDAR",
  "PRODID:-//Google Inc//Google Calendar 70.9054//EN",
  "VERSION:2.0",
  "METHOD:REQUEST",
  "BEGIN:VTIMEZONE",
  "TZID:Africa/Lagos",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0100",
  "DTSTART:19700101T000000",
  "END:STANDARD",
  "END:VTIMEZONE",
  "BEGIN:VEVENT",
  "DTSTART;TZID=Africa/Lagos:20261211T183000",
  "DTEND;TZID=Africa/Lagos:20261211T193000",
  "ORGANIZER;CN=Test Organizer:mailto:organizer@example.com",
  "UID:pilot-event@google.com",
  "SEQUENCE:0",
  "X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij",
  "SUMMARY:Agent Mail test",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

function rawMail(to: string): string {
  return [
    "From: Test Organizer <organizer@example.com>",
    `To: ${to}`,
    "Subject: Invitation: Agent Mail test",
    "Date: Fri, 11 Dec 2026 17:15:01 +0000",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="b"',
    "",
    "--b",
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    "Invitation",
    "",
    "--b",
    'Content-Type: text/calendar; charset="UTF-8"; method=REQUEST',
    "Content-Transfer-Encoding: base64",
    "",
    btoa(CALENDAR),
    "",
    "--b--",
    "",
  ].join("\r\n");
}

async function sign(id: string, timestamp: number, body: string): Promise<string> {
  const keyBytes = Uint8Array.from(atob(SECRET_BYTES), (ch) => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}

async function post(body: string, headers: Record<string, string>, bindings: object = pilotEnv()): Promise<Response> {
  const ctx = createExecutionContext();
  const request = new Request(`${ORIGIN}/api/webhooks/agentmail`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
  const response = await worker.fetch(request, bindings as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function signedPost(event: object, timestamp = Math.floor(Date.now() / 1000)): Promise<Response> {
  const body = JSON.stringify(event);
  const id = `msg_${(seq += 1)}`;
  return post(body, { "svix-id": id, "svix-timestamp": String(timestamp), "svix-signature": await sign(id, timestamp, body) });
}

function received(messageId = "m-1", inboxId = inbox) {
  return {
    type: "event",
    event_type: "message.received",
    event_id: `evt-${messageId}`,
    message: { inbox_id: inboxId, message_id: messageId, timestamp: "2026-12-11T17:15:05Z" },
  };
}

async function owner(name: string) {
  const { user } = await findOrCreateUser(env.DB, `${name}.${(seq += 1)}.${Date.now()}@example.com`);
  const workspace = await createWorkspace(env.DB, {
    ownerId: user.id,
    name: "Pilot",
    consentVersion: "2026-12-01",
    privacyAudioDays: 30,
    privacyContentDays: 90,
    disclosureVersion: "2026-12-01",
  });
  return { user, workspace };
}

let fetchSpy: ReturnType<typeof vi.spyOn>;
let rawCalls = 0;

beforeEach(async () => {
  inbox = `pilot-${(seq += 1)}-${Date.now()}@agentmail.to`;
  const { user, workspace } = await owner("pilot");
  await createAgent(env.DB, {
    ownerId: user.id,
    userId: user.id,
    displayName: "MeetScript",
    address: inbox,
    status: "ready",
    defaultWorkspaceId: workspace.id,
    revision: 1,
  });
  rawCalls = 0;
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.agentmail.to/v0/inboxes/") && url.endsWith("/raw")) {
      rawCalls += 1;
      expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${API_KEY}`);
      return Response.json({ message_id: "m", size: 1000, download_url: "https://download.agentmail.test/m.eml" });
    }
    if (url === "https://download.agentmail.test/m.eml") return new Response(rawMail(inbox));
    throw new Error(`unexpected fetch ${url}`);
  });
});

afterEach(() => {
  fetchSpy.mockRestore();
});

async function ownerOfInbox() {
  const row = await env.DB.prepare("SELECT owner_id FROM agents WHERE address = ?").bind(inbox).first<{ owner_id: string }>();
  return row!.owner_id;
}

describe("AgentMail inbound pilot", () => {
  it("is not found unless the pilot is configured", async () => {
    const response = await post("{}", {}, env);
    expect(response.status).toBe(404);
  });

  it("rejects a missing, forged or stale signature and stores nothing", async () => {
    const body = JSON.stringify(received());
    expect((await post(body, {})).status).toBe(401);
    const now = Math.floor(Date.now() / 1000);
    const forged = await sign("msg_x", now, `${body} `);
    expect((await post(body, { "svix-id": "msg_x", "svix-timestamp": String(now), "svix-signature": forged })).status).toBe(401);
    expect((await signedPost(received(), now - 3600)).status).toBe(401);
    expect(rawCalls).toBe(0);
    expect(await listInboxInvitations(env.DB, await ownerOfInbox(), 25, 0)).toHaveLength(0);
  });

  it("stores a received invitation once, at the right instant, pending approval, for its owner only", async () => {
    expect((await signedPost(received())).status).toBe(204);
    expect((await signedPost(received())).status).toBe(204); // AgentMail retry of the same event
    const rows = await listInboxInvitations(env.DB, await ownerOfInbox(), 25, 0);
    expect(rows).toHaveLength(1);
    const [invitation] = rows;
    expect(invitation!.title).toBe("Agent Mail test");
    expect(invitation!.startsAtUtc).toBe(Date.parse("2026-12-11T17:30:00Z"));
    expect(invitation!.endsAtUtc).toBe(Date.parse("2026-12-11T18:30:00Z"));
    expect(invitation!.meetUrl).toBe("https://meet.google.com/abc-defg-hij");
    expect(invitation!.state).toBe("needs_approval");
    expect(invitation!.eventId).toBeNull();

    const other = await owner("other");
    expect(await listInboxInvitations(env.DB, other.user.id, 25, 0)).toHaveLength(0);
  });

  it("acknowledges and drops events for another inbox or another event type", async () => {
    expect((await signedPost(received("m-2", "someone-else@agentmail.to"))).status).toBe(204);
    expect((await signedPost({ ...received("m-3"), event_type: "message.received.spam" })).status).toBe(204);
    expect(rawCalls).toBe(0);
    expect(await listInboxInvitations(env.DB, await ownerOfInbox(), 25, 0)).toHaveLength(0);
  });

  it("answers 502 when the message cannot be fetched, so AgentMail retries", async () => {
    fetchSpy.mockImplementation(async () => new Response("unavailable", { status: 503 }));
    expect((await signedPost(received())).status).toBe(502);
    expect(await listInboxInvitations(env.DB, await ownerOfInbox(), 25, 0)).toHaveLength(0);
  });

  it("verifies the documented Svix signature format", async () => {
    const now = 1_765_000_000;
    const signature = await sign("msg_doc", now, "{}");
    const headers = { id: "msg_doc", timestamp: String(now), signature: `v1,bogus ${signature}` };
    expect(await verifySvixSignature(SECRET, headers, "{}", now)).toBe(true);
    expect(await verifySvixSignature(SECRET, headers, "{}", now + 301)).toBe(false);
  });
});
