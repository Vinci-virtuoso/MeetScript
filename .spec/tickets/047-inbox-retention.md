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

## Blocked

047 requires the public privacy notice to explain the actual retention rules. The frozen S-4 copy in `.lavish/design.html` says only "7 days after the event" and "Workspace owners can shorten every period above." There is no event end for an undated invitation, and the notice gives no separate lifetime for replay metadata. Architecture sections 3 and 10 freeze that copy and require a decision rather than a unilateral change.

Please approve revised S-4 retention copy covering the fallback clock and replay window, including what happens to a duplicate after that window. For example, after forgetting an undated delivery's last fingerprint, ingest cannot distinguish an exact redelivery from a first invitation. No cleanup or product change was made pending that decision.
