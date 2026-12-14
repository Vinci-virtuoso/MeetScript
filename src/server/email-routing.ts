import { addressCandidates, recordRoutingAttempt, rotateAddress, type Agent } from "../db/agents.js";
import { deferRule, dueRules, forgetRule } from "../db/routingRuleCleanup.js";
import { claimRoutingCreate, dueRetiredIntents, deferIntent, forgetIntent } from "../db/routingCreateIntents.js";
import { can } from "../policy/can.js";
import { log } from "./log.js";

type Config = Pick<Env, "DB" | "EMAIL_ROUTING_API_TOKEN"> & { AGENT_EMAIL_DOMAIN: string; EMAIL_WORKER_NAME: string; EMAIL_ROUTING_ZONE_ID?: string };
interface Rule {
  name: string;
  enabled: boolean;
  matchers: { type: string; field: string; value: string }[];
  actions: { type: string; value: string[] }[];
}
interface Client {
  findRuleByName(rule: Rule): Promise<string | null>;
  createRule(rule: Rule): Promise<string>;
  deleteRule(id: string): Promise<void>;
}
export function newAgentAddress(domain: string) {
  const alphabet = "23456789abcdefghjkmnpqrstuvwxyz";
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => alphabet[b % alphabet.length]).join("") + "@" + domain.toLowerCase();
}

export function routingClient(env: Config, transport: typeof fetch = fetch): Client | null {
  if (!env.EMAIL_ROUTING_API_TOKEN || !env.EMAIL_ROUTING_ZONE_ID) return null;
  const base = `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(env.EMAIL_ROUTING_ZONE_ID)}/email/routing/rules`;
  async function request<T>(suffix: string, method: string, rule?: Rule) {
    const response = await transport(base + suffix, { method, headers: { Authorization: `Bearer ${env.EMAIL_ROUTING_API_TOKEN}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10000), body: rule && JSON.stringify(rule) });
    if (response.status === 404 && method === "DELETE") return { success: true, result: null as T, result_info: undefined };
    if (!response.ok) throw new Error("Routing request failed");
    const body = await response.json<{ success: boolean; result: T; result_info?: { total_pages: number } }>();
    if (!body.success) throw new Error("Routing request failed");
    return body;
  }
  return {
    async findRuleByName(rule) {
      for (let page = 1; ; page++) {
        const body = await request<(Rule & { id: string })[]>(`?page=${page}&per_page=50`, "GET");
        for (const entry of body.result) {
          const matches = entry.matchers.length === 1 && entry.matchers.some(m => m.type === "literal" && m.field === "to" && m.value.toLowerCase() === rule.matchers[0]!.value);
          if (!matches) continue;
          if (entry.name !== rule.name || !entry.enabled || entry.actions.length !== 1 || !entry.actions.some(a => a.type === "worker" && a.value.length === 1 && a.value[0] === rule.actions[0]!.value[0])) throw new Error("Routing rule conflict");
          return entry.id;
        }
        if (body.result_info?.total_pages ? page >= body.result_info.total_pages : body.result.length < 50) return null;
      }
    },
    async createRule(rule) {
      const { result } = await request<{ id: string }>("", "POST", rule);
      if (!result.id) throw new Error("Missing routing rule id");
      return result.id;
    },
    async deleteRule(id) { await request(`/${encodeURIComponent(id)}`, "DELETE"); },
  };
}

export async function removeRetiredRule(env: Config, id: string, at = Date.now(), client = routingClient(env)) {
  try {
    if (!client) throw new Error("Routing unavailable");
    await client.deleteRule(id);
  } catch {
    await deferRule(env.DB, id, at);
    return;
  }
  await forgetRule(env.DB, id);
}

function agentRule(id: string, address: string, worker: string): Rule {
  return { name: `meetscript-agent-${id}`, enabled: true,
    matchers: [{ type: "literal", field: "to", value: address.toLowerCase() }], actions: [{ type: "worker", value: [worker] }] };
}

export async function reconcileRetiredRules(env: Config, at: number) {
  const client = routingClient(env);
  for (const row of await dueRules(env.DB, at)) {
    await removeRetiredRule(env, row.rule_id, at, client);
  }
  for (const intent of await dueRetiredIntents(env.DB, at)) {
    try {
      const id = await client?.findRuleByName(agentRule(intent.agent_id, intent.address, intent.worker));
      if (client && id) {
        await client.deleteRule(id);
        await forgetIntent(env.DB, intent.address);
        continue;
      }
    } catch {
      log("warn", "agent_routing_cleanup", { outcome: "deferred" });
    }
    // Absence alone cannot close an unacknowledged create: it may still arrive.
    await deferIntent(env.DB, intent.address, at);
  }
}

export async function provisionAddress(env: Config, agent: Agent, client = routingClient(env)) {
  if (!can({ id: agent.userId, email: "" }, "agent.write", agent) || agent.addressStatus !== "pending") return;
  const rule = agentRule(agent.id, agent.address, env.EMAIL_WORKER_NAME);
  let id = null;
  try {
    if (client) {
      const claimed = await claimRoutingCreate(env.DB, agent, env.EMAIL_WORKER_NAME, Date.now());
      id = await client.findRuleByName(rule);
      if (!id && claimed) {
        id = await client.createRule(rule);
      }
    }
  } catch {
    log("warn", "agent_routing_failed", { outcome: "pending" });
  }
  await recordRoutingAttempt(env.DB, agent, id);
}

export async function reconcileAddresses(env: Config, client = routingClient(env)) {
  for (const agent of await addressCandidates(env.DB, env.AGENT_EMAIL_DOMAIN)) {
    if (!can({ id: agent.userId, email: "" }, "agent.write", agent)) continue;
    try {
      if (!agent.address.toLowerCase().endsWith(`@${env.AGENT_EMAIL_DOMAIN.toLowerCase()}`)) {
        const address = newAgentAddress(env.AGENT_EMAIL_DOMAIN);
        if (!await rotateAddress(env.DB, agent, address)) continue;
        agent.address = address;
        agent.addressStatus = "pending";
      }
      await provisionAddress(env, agent, client);
    } catch {
      log("warn", "agent_routing_retry", { outcome: "deferred" });
    }
  }
}
