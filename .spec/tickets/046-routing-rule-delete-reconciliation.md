---
id: 046
title: Reconcile routing rules when account deletion overlaps address provisioning
status: doing
deps: [039, 040, 043]
verify: "npx vitest run --project worker tests/worker/agent-routing-lifecycle.test.ts tests/worker/agent-address.test.ts tests/worker/agent-address-cleanup.test.ts tests/worker/sec-account-delete-fk.test.ts"
budget: 8
owns_outputs: ["tests/worker/agent-routing-lifecycle.test.ts"]
requires_outputs: ["src/server/email-routing.ts"]
scope_out: [".spec/design/*", ".lavish/design.html", "wrangler.jsonc", "scripts/deploy.sh"]
realizes: [FR-1, FR-5, FR-11]
screens: []
---
# 046 — Clean up a rule even if its agent row is gone

Source-review item **2**, audit run 5: `agent-routing:create-before-persist-delete-race`.

## Acceptance
- Provisioning records durable, owner-independent cleanup authority before the external side effect or uses an equivalent durable reconciliation design. If the agent disappears or the address changes before the write commits, the old rule can still be identified and retired.
- An unknown API outcome followed by a retry or account deletion does not create duplicates or strand a rule indefinitely. Use bounded reconciliation and backoff; retire cleanup state only after verified removal or confirmed absence.
- The current rule for a live agent, another owner's rule, and unrelated zone/apex rules are not removed. Retired addresses stay reserved and inbound lookup still requires an active agent. Account deletion succeeds even if the provider is down.
- Test lifecycle ordering with a fake Cloudflare client and fixture DB, including ambiguous outcomes and a current-address control. No live Cloudflare calls, token provisioning, or DNS changes in this ticket.
