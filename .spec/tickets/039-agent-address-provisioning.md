---
id: 039
title: Agent addresses on agent.divineweb.co with one Cloudflare routing rule each
status: doing
deps: [038]
verify: "npx vitest run --project worker tests/worker/agent-address.test.ts"
budget: 8
scope_out: [".spec/design/*", ".lavish/design.html", "src/styles/*", "public/tokens.css"]
owns_outputs: ["src/server/email-routing.ts", "tests/worker/agent-address.test.ts"]
requires_outputs: ["src/worker.ts", "src/server/inbound-email.ts"]
realizes: [FR-1, FR-5]
screens: []
---
# 039 - Agent addresses that actually receive mail

## Context (owner-vetted, 11 Dec 2026)
`src/server/routes/agent.ts` issues `<code>@agent.meetscript.app` (`AGENT_DOMAIN`). That domain has no
MX record (NXDOMAIN), so invitations bounce. The owner chose `agent.divineweb.co` on Cloudflare Email
Routing, free tier. The zone catch-all covers the whole `divineweb.co` domain and cannot be limited to
the subdomain, and it must stay off (the owner's own mail uses the apex). So each agent gets one
**literal routing rule** `to == <address>` -> action `worker` -> the MeetScript Worker, created
through the Cloudflare API. Cloudflare allows 200 routing rules per domain (about 200 agents).

## Acceptance criteria (Gherkin)
- **Given** env `AGENT_EMAIL_DOMAIN` **when** onboarding creates an agent **then** its address is
  `<6-char unambiguous code>@<AGENT_EMAIL_DOMAIN>` and it starts with `address_status = 'pending'`.
- **Given** a pending agent and a working routing client **when** provisioning runs (right after
  creation, and from the cron for any agent still pending) **then** a rule is created with matcher
  `{type:"literal", field:"to", value:<address>}`, action `{type:"worker", value:[EMAIL_WORKER_NAME]}`,
  name `meetscript-agent-<agent id>`, the rule id is stored, and the agent becomes `active`.
- **Given** a retry after a timeout **then** no duplicate rule is created (list rules and match the
  name or matcher before creating).
- **Given** the routing token or zone id is absent (local dev, tests, preview) **then** no network
  call is made and agents stay `pending`; the inbound handler (038) rejects mail for pending agents.
  A test-only fake client (injected, not a global) covers the active path.
- **Given** an existing agent whose address domain is not `AGENT_EMAIL_DOMAIN` **when** the cron runs
  **then** it gets a new address and rule, its old address is recorded as retired (never reissued),
  and its inbox history stays.
- **Given** the routing API answers 4xx/5xx or the zone is at its rule limit **then** the agent stays
  `pending`, the error is logged without the address, and the Agent page shows "Your agent's address
  is being set up" instead of an address (the API DTO exposes `addressStatus`).
- **Given** any address **then** it is unique case-insensitively across all agents (migration index),
  and an address once issued is never issued to another owner.

## Implementation notes
- Migration (next number after `0036`): add `address_status TEXT NOT NULL DEFAULT 'active'` and
  `routing_rule_id TEXT` to `agents`; table `retired_agent_addresses(address TEXT PRIMARY KEY,
  retired_at INTEGER NOT NULL)` with **no** foreign key to `users` (survives account deletion);
  unique index on `lower(address)`. Existing rows default to `active`; the cron backfill then moves
  non-`AGENT_EMAIL_DOMAIN` agents to new addresses.
- `src/server/email-routing.ts`: `createRule`, `findRuleByName`, `deleteRule` over
  `https://api.cloudflare.com/client/v4/zones/{EMAIL_ROUTING_ZONE_ID}/email/routing/rules` with
  `Authorization: Bearer {EMAIL_ROUTING_API_TOKEN}`. Timeouts; no secret or address in logs.
- Env: vars `AGENT_EMAIL_DOMAIN` (`agent.divineweb.co` in production; keep a non-routable placeholder
  such as `agent.meetscript.test` at top level and in preview), `EMAIL_ROUTING_ZONE_ID`,
  `EMAIL_WORKER_NAME` (`meetscript` in production). Secret `EMAIL_ROUTING_API_TOKEN` declared in
  `src/env.d.ts` and added to `OPTIONAL_SECRETS` in `scripts/deploy.sh`. Do not put any token in a file.
- Cron: add a step to `runCron` in `src/server/cron.ts` (bounded batch, e.g. 10 agents per run).
- UI: only the pending state text on the Agent page / onboarding result where the address is shown;
  use existing components and tokens. Existing tests that hard-code `@agent.meetscript.app` fixture
  addresses may keep them (fixtures insert addresses directly); update only assertions about newly
  issued addresses.

## Evidence
- `evidence/039/first-failure.txt`
- `evidence/039/agent-mobile.png`
- `evidence/039/agent-desktop.png`
- `evidence/039/onboarding-mobile.png`
- `evidence/039/onboarding-desktop.png`
