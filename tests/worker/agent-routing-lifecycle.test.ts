import { env } from "cloudflare:test";
import { expect, it, vi } from "vitest";
import { createAgent, deleteUserCascade, findAgentByInboundAddress, findOrCreateUser } from "../../src/db/index.js";
import { provisionAddress, reconcileRetiredRules, routingClient } from "../../src/server/email-routing.js";

it.each(["deleted", "rotated", "current"])('reconciles a lost create response when the address is %s', async state => {
  const { user } = await findOrCreateUser(env.DB, `lifecycle-${state}@example.test`);
  const address = `${state}@agent.example.test`;
  const agent = await createAgent(env.DB, { userId: user.id, ownerId: user.id, address, addressStatus: 'pending', displayName: 'Agent', revision: 1, status: 'ready' });
  const config = { ...env, EMAIL_ROUTING_ZONE_ID: 'fixture', EMAIL_ROUTING_API_TOKEN: crypto.randomUUID(), EMAIL_WORKER_NAME: 'fixture' };
  const rule = { id: 'old', name: `meetscript-agent-${agent.id}`, enabled: true, matchers: [{ type: 'literal', field: 'to', value: address }], actions: [{ type: 'worker', value: ['fixture'] }] };
  const rules = [{ ...rule, id: 'other', name: 'other-owner', matchers: [{ ...rule.matchers[0]!, value: 'other@example.test' }] }];
  rules.push({ ...rule, id: 'same-name', matchers: [{ ...rule.matchers[0]!, value: 'after@agent.example.test' }] });
  const transport = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (state === 'deleted') await deleteUserCascade(env.DB, user.id);
      if (state === 'rotated') await env.DB.prepare('UPDATE agents SET address = ? WHERE owner_id = ?').bind('after@agent.example.test', user.id).run();
      // A sweep can observe absence while the provider is still applying the create.
      await reconcileRetiredRules(config, Date.now() + 600000);
      rules.push(rule);
      throw new Error('response lost');
    }
    if (init?.method === 'DELETE') {
      const i = rules.findIndex(r => String(url).endsWith('/' + r.id));
      if (i >= 0) rules.splice(i, 1);
    }
    return Response.json({ success: true, result: rules });
  });
  vi.stubGlobal('fetch', transport);
  try {
    const client = routingClient(config)!;
    await provisionAddress(config, agent, client);
    await provisionAddress(config, agent, client);
    await reconcileRetiredRules(config, Date.now() + 86400001);
    expect(transport.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    expect(rules.map(r => r.id)).toEqual(state === 'current' ? ['other', 'same-name', 'old'] : ['other', 'same-name']);
    expect((await findAgentByInboundAddress(env.DB, address))?.id).toBe(state === 'current' ? agent.id : undefined);
  } finally { vi.unstubAllGlobals(); }
});
