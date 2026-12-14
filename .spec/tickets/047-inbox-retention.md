---
id: 047
title: Enforce invitation retention without deleting active schedules
status: doing
deps: [044, 045]
verify: "npx vitest run --project worker tests/worker/inbox-retention.test.ts tests/worker/nfr.test.ts tests/worker/inbox.test.ts tests/worker/scheduled.test.ts"
budget: 8
owns_outputs: ["tests/worker/inbox-retention.test.ts"]
scope_out: [".spec/design/*", ".lavish/design.html", "wrangler.jsonc", "scripts/deploy.sh"]
realizes: [FR-5, FR-11]
screens: []
---
# 047 — Enforce the retention policy we publish

Source-review item **22**, audit run 5: `src/db/retention.ts:purgeExpiredContent:inbound-messages-never-deleted`. The privacy page promises seven days after the event. This concerns parsed invitation data, not raw MIME storage.

## Acceptance
- After the relevant event ends, purge stored invitation details at the seven-day cut-off, including redundant personal data in associated invitation records. Define explicit, finite rules for undated/invalid invites, cancellations, duplicates and recurring series; agree any exception before implementing it and make the privacy notice match the actual behavior.
- Do not remove the minimum authority needed for an approved future occurrence, accidentally re-open a retired invitation, or touch other owners' schedules. Distinguish invitation email data from any separately justified future scheduling record. Preserve only the minimum replay-prevention metadata needed, under a documented lifetime.
- Use a bounded, retry-safe cron batch and an injectable clock. Record counts only; no email contents, addresses or meeting links in logs. Provide a read-only way to estimate the first purge by class, without querying production during the build.
- Fixed-clock tests cover the exact cut-off, future and rescheduled meetings, recurring and undated cases, owner isolation, no destructive effect on valid scheduled records, and retries. No production cleanup runs under this ticket.
