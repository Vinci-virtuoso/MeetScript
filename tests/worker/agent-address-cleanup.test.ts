import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { createSession, signAccessToken } from "loginbase";
import { afterEach, expect, it, vi } from "vitest";
import { createAgent, findOrCreateUser } from "../../src/db/index.js";
import worker from "../../src/server/app.js";
import { runCron } from "../../src/server/cron.js";
import { handleInboundEmail } from "../../src/server/inbound-email.js";

afterEach(() => vi.unstubAllGlobals());

it.each([200, 503])("deletes the account independently of routing status %i", async status => {
  const bindings = { ...env, EMAIL_ROUTING_API_TOKEN: crypto.randomUUID(), EMAIL_ROUTING_ZONE_ID: "local" } as unknown as Env;
  const { user } = await findOrCreateUser(env.DB, `cleanup${status}@example.test`);
  const address = `agent${status}@example.test`;
  const rule = `rule-${status}`;
  const agent = await createAgent(env.DB, { ownerId: user.id, userId: user.id, address, displayName: "Agent", status: "ready", revision: 1 });
  await env.DB.prepare("UPDATE agents SET routing_rule_id = ? WHERE id = ?").bind(rule, agent.id).run();
  const session = await createSession(env.DB, { userId: user.id });
  const token = await signAccessToken(env.JWT_SECRET!, user.id, session.sessionId);
  const code = "246810";
  await env.AUTH_KV.put(`delete_code:${user.email}`, JSON.stringify({ code, attempts: 0, issuedAt: Date.now() }), { expirationTtl: 600 });
  const transport = vi.fn().mockResolvedValueOnce(Response.json({ success: status === 200 }, { status })).mockResolvedValue(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", transport);
  const ctx = createExecutionContext();
  const origin = "http://127.0.0.1:8787";
  const res = await worker.fetch(new Request(`${origin}/auth/account/delete`, { method: "POST", headers: { Origin: origin, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ code }) }), bindings, ctx);
  await waitOnExecutionContext(ctx);
  expect(res.status).toBe(204);
  expect(await env.DB.prepare("SELECT address FROM retired_agent_addresses WHERE address = ?").bind(address).first("address")).toBe(address);
  expect(await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(user.id).first()).toBeNull();
  expect(transport).toHaveBeenCalledWith(expect.stringContaining(`/rules/${rule}`), expect.objectContaining({ method: "DELETE" }));
  const record = env.DB.prepare("SELECT attempts FROM routing_rule_cleanup WHERE rule_id = ?").bind(rule);
  if (status === 503) {
    expect(await record.first("attempts")).toBe(1);
    const setReject = vi.fn();
    await handleInboundEmail({ to: address, rawSize: 0, raw: new Blob([]).stream(), setReject }, bindings, ctx);
    expect(setReject).toHaveBeenCalledWith("Address does not exist");
    expect(await env.DB.prepare("SELECT id FROM inbound_messages WHERE agent_id = ?").bind(agent.id).first()).toBeNull();
    await runCron(bindings);
    expect(transport).toHaveBeenCalledTimes(1);
    await runCron(bindings, Date.now() + 3600000);
    expect(transport).toHaveBeenCalledTimes(2);
  }
  expect(await record.first()).toBeNull();
  expect((await env.DB.prepare("SELECT * FROM pragma_foreign_key_list('routing_rule_cleanup')").all()).results).toEqual([]);
});
