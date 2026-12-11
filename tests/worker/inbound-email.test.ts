import { createExecutionContext, env } from "cloudflare:test";
import { expect, it, vi } from "vitest";
import { createAgent, findOrCreateUser, listInboxInvitations } from "../../src/db/index.js";
import { handleInboundEmail } from "../../src/server/inbound-email.js";

const address = "x@agent.divineweb.co";
const organizer = "organizer@example.org";
const link = "https://meet.google.com/abc-defg-hij";
const calendar = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Google Inc//Google Calendar//EN", "METHOD:REQUEST",
  "BEGIN:VTIMEZONE", "TZID:Africa/Lagos", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0100", "END:STANDARD", "END:VTIMEZONE", "BEGIN:VEVENT", "UID:example@google.com", "SEQUENCE:0",
  "SUMMARY:Review", "DTSTART;TZID=Africa/Lagos:20261211T183000", "DTEND;TZID=Africa/Lagos:20261211T190000",
  `ORGANIZER:mailto:${organizer}`, `ATTENDEE:mailto:${address}`, `X-GOOGLE-CONFERENCE:${link}`,
  "END:VEVENT", "END:VCALENDAR"].join("\r\n");
const mime = [`From: ${organizer}`, `To: ${address}`, "Subject: Invitation: Review", "MIME-Version: 1.0",
  'Content-Type: multipart/alternative; boundary="invite"', "", "--invite", "Content-Type: text/plain", "", "Invitation",
  "--invite", "Content-Type: text/calendar; method=REQUEST", "Content-Transfer-Encoding: base64", "", btoa(calendar), "--invite--", ""].join("\r\n");

function message(to = address) {
  return { from: organizer, to, raw: new Response(mime).body!, rawSize: mime.length, setReject: vi.fn() };
}
async function agent(address: string) {
  const { user } = await findOrCreateUser(env.DB, `${crypto.randomUUID()}@example.org`);
  return createAgent(env.DB, { ownerId: user.id, userId: user.id, displayName: "Agent", address, status: "ready", revision: 1 });
}
const deliver = (msg: ReturnType<typeof message>) => handleInboundEmail(msg, env, createExecutionContext());

it("deduplicates the invite in only its owner's inbox without scheduling it", async () => {
  const owner = await agent(address);
  const other = await agent(`other-${address}`);
  for (let i = 0; i < 2; i++) {
    const msg = message(address.toUpperCase());
    await deliver(msg);
    expect(msg.setReject).not.toHaveBeenCalled();
  }
  expect(await listInboxInvitations(env.DB, owner.ownerId)).toEqual([expect.objectContaining({ agentId: owner.id,
    state: "needs_approval", startsAtUtc: Date.parse("2026-12-11T17:30:00Z"), meetUrl: link })]);
  expect(await listInboxInvitations(env.DB, other.ownerId)).toEqual([]);
  for (const table of ["meeting_events", "meeting_occurrences"]) {
    expect(await env.DB.prepare(`SELECT COUNT(*) FROM ${table} WHERE owner_id = ?`).bind(owner.ownerId).first("COUNT(*)")).toBe(0);
  }
});

it.each([0, 2])("rejects an envelope matching %i agents", async (count) => {
  const to = `${count}-${address}`;
  const owners = [];
  for (let i = 0; i < count; i++) owners.push(await agent(to));
  const msg = message(to);
  await deliver(msg);
  expect(msg.setReject).toHaveBeenCalledWith("Address does not exist");
  expect(msg.raw.locked).toBe(false);
  for (const owner of owners) expect(await listInboxInvitations(env.DB, owner.ownerId)).toEqual([]);
});

it("rejects oversized mail without accessing raw", async () => {
  const msg = message();
  msg.rawSize = 25 * 1024 * 1024 + 1;
  const raw = vi.fn(() => msg.raw);
  await deliver(Object.defineProperty(msg, "raw", { get: raw }));
  expect(raw).not.toHaveBeenCalled();
  expect(msg.setReject).toHaveBeenCalledOnce();
});
