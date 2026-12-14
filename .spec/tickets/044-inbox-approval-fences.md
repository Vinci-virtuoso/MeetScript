---
id: 044
title: Bind invitation approval to the reviewed version and a live workspace
type: remediation
status: doing
deps: [041, 043]
verify: "npx vitest run --project worker tests/worker/inbox-approval-fences.test.ts tests/worker/inbox-updates.test.ts tests/worker/inbox.test.ts tests/worker/scheduled.test.ts"
budget: 8
owns_outputs: ["tests/worker/inbox-approval-fences.test.ts"]
scope_out: [".spec/design/*", ".lavish/design.html", "wrangler.jsonc", "src/server/email-routing.ts"]
realizes: [FR-5, FR-6, FR-11]
screens: []
---
# 044 — Bind approval to what the owner reviewed

Source-review items **10 and 11**, audit run 5: `inbox-approval-not-version-fenced-against-inbound-update`, `inbox-approve-missing-workspace-tombstone`. See `.lavish/audit-source-validation.html`. This ticket does not change the official audit verdict.

## Acceptance
- Approve carries a server-issued revision or equivalent precondition for the invitation details shown in the UI. A stale, withdrawn, cancelled, expired, or superseded invitation cannot be approved. On conflict, keep the owner's context and show the current invitation for fresh review.
- The final owner-scoped check fences the invitation version, reviewed recipient-list version, and workspace liveness at the authoritative write. Checking only before a series of awaits is not sufficient. A failed precondition leaves no new active occurrence, approval or dispatch reservation and no superseded event revision eligible for dispatch.
- Normal approval still works and retrying the same successful decision is idempotent. A legitimate subsequent change invalidates that approval; only a fresh explicit owner decision can restore scheduling authority.
- A deleted workspace cannot receive an approval or occurrence. Preserve the scheduler's separate deleted-workspace guard. Do not re-enable capture.
- Regression evidence: fixture-based repository/service tests for revision and workspace-state transitions plus the existing inbox and scheduler tests. No live endpoints, attack replay, or remote data.

## Evidence
- `evidence/044/first-failure.txt`: original approval returned 200 instead of 409.
- `evidence/044/verify.txt`: local inbox and scheduler regression results.
- `evidence/044/conflict-390.png` and `evidence/044/conflict-1280.png`: refreshed invitation awaiting a fresh owner decision.
