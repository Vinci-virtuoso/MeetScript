---
id: 040
title: Account deletion removes the agent's routing rule and retires its address
status: doing
deps: [039]
verify: "npx vitest run --project worker tests/worker/agent-address-cleanup.test.ts tests/worker/sec-account-delete-fk.test.ts"
budget: 6
scope_out: [".spec/design/*", ".lavish/design.html", "src/styles/*", "public/tokens.css", "src/components/*", "src/pages/*"]
owns_outputs: ["tests/worker/agent-address-cleanup.test.ts"]
requires_outputs: ["src/server/email-routing.ts"]
realizes: [FR-5, FR-DB-2]
screens: []
---
# 040 - No routing rule outlives its account

## Context
039 creates one Cloudflare routing rule per agent. Account deletion (`src/server/auth/login.ts`
`onDelete` -> `deleteUserCascade` in `src/db/users.ts`) must not leave a rule that keeps accepting
mail for a deleted user, and a deleted address must never route to someone else.

## Acceptance criteria (Gherkin)
- **Given** a user with an active agent and rule **when** the account is deleted **then** the address
  is in `retired_agent_addresses`, a cleanup record holds the rule id, the user's rows are gone
  (204 as today), and the rule is deleted through the routing client.
- **Given** the routing API fails during deletion **then** account deletion still succeeds (204), the
  cleanup record remains, and the cron deletes the rule on a later run; the record is removed only
  after the API confirms deletion or answers 404.
- **Given** mail for a retired address arrives before the rule is gone **then** the inbound handler
  rejects it (no agent matches) and stores nothing.
- **Given** the cleanup table **then** it has no foreign key to `users`, so it survives the cascade;
  `tests/worker/sec-account-delete-fk.test.ts` stays green (do not add it to `OWNED_TABLES`).

## Implementation notes
- Migration: `routing_rule_cleanup(rule_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0)`. Write the cleanup row and the retired address in the same
  batch as the cascade, then attempt deletion best-effort via `waitUntil` where available.
- Cron step: bounded batch; back off by `attempts`.
- No address or token in logs.

## Evidence
- `evidence/040/first-failure.txt`
- `evidence/040/verify.txt`
