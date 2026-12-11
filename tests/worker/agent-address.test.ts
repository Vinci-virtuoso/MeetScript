import { env } from "cloudflare:test";
import { expect, it, vi } from "vitest";
import { createAgent, deleteAgent, findAgent, findAgentByInboundAddress, findOrCreateUser } from "../../src/db/index.js";
import { reconcileAddresses } from "../../src/server/email-routing.js";

it("rotates a legacy address in place, recovers a timed out create and permanently reserves both addresses", async () => {
  const { user } = await findOrCreateUser(env.DB, "owner@example.test");
  const input = { ownerId: user.id, userId: user.id, address: "old@legacy.test", displayName: "Agent", status: "ready", revision: 1 };
  const agent = await createAgent(env.DB, input);
  const config = { ...env, AGENT_EMAIL_DOMAIN: "agent.example.test", EMAIL_WORKER_NAME: "example" };
  await reconcileAddresses(config);
  const pending = await findAgent(env.DB, user.id, agent.id);
  expect(pending?.addressStatus).toBe("pending");
  expect(pending?.address).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}@agent\.example\.test$/);
  expect(await findAgentByInboundAddress(env.DB, pending!.address)).toBeNull();
  const client = { findRuleByName: vi.fn().mockResolvedValueOnce(null).mockResolvedValue("rule-id"),
    createRule: vi.fn().mockRejectedValue(new Error("timeout")), deleteRule: vi.fn() };
  await reconcileAddresses(config, client);
  expect(client.createRule).toHaveBeenCalledWith({ name: `meetscript-agent-${agent.id}`, enabled: true,
    matchers: [{ type: "literal", field: "to", value: pending!.address }], actions: [{ type: "worker", value: ["example"] }] });
  expect(await findAgentByInboundAddress(env.DB, pending!.address)).toBeNull();
  await reconcileAddresses(config, client);
  expect(client.createRule).toHaveBeenCalledTimes(1);
  expect(await findAgentByInboundAddress(env.DB, pending!.address)).toMatchObject({ id: agent.id, addressStatus: "active", routingRuleId: "rule-id" });
  await deleteAgent(env.DB, user.id, agent.id);
  for (const address of [input.address, pending!.address]) {
    await expect(createAgent(env.DB, { ...input, address: address.toUpperCase() })).rejects.toThrow();
  }
});
