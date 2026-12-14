# Inbox release decision: hold

The owner authorized local work on personal agent inboxes, not deployment, paid tests, live email or meeting attendance. Four audit findings have focused local fixes. Invitation retention is still blocked. No owner acceptance of residual risk is recorded. A green build cannot make that decision.

## Run 5 decisions and draft follow-up tickets

Numbers refer to the source evidence and limitations in `.lavish/audit-source-validation.html`, not observed incidents. Review identity and guest access first. Each open entry below is a draft follow-up with its acceptance condition, not a repair shipped in 048. Verify means separate verification and remediation where indicated; defer means proposed only, pending owner decision.

| Item | Disposition | Follow-up or evidence |
|---|---|---|
| 06 GitHub completion | Defer only while GitHub remains disabled | Before enabling, bind completion to the originating browser transaction and verify it locally. One-time state alone is insufficient. |
| 14 Wrong-code attempts | Verify | Serialize per-code accounting and verify concurrent attempts consume the correct budget. TTL and IP limits do not establish that. |
| 15 Sign-in destination | Verify | Share a normalized same-origin destination check between client and callback; verify only canonical local destinations survive. |
| 23 Logout | Verify | Resolve the current cookie session despite a stale bearer; confirm server revocation and surface revoke failures, not just cookie removal. |
| 04 Suppressed recipient | Verify | Owner must decide if stopping sends revokes existing verified guest grants; test the chosen rule on issued grants. |
| 07 Guest switch | Verify | Decide whether off revokes existing grants or affects only future grants; enforce and label the same rule. |
| 08 Guest recap after deletion | Verify | Require live workspace at grant resolution; valid recipient and unexpired grant must not disclose content after tombstone. |
| 27 Expired member invitation | Verify | Distinguish accepted membership from pending invitation; expired or unverified invites must not grant reads. |
| 28 Development mail reader | Verify | Make default and production artifacts inert; assert the reader is unavailable in both. Default currently enables it. No live exposure was established. |
| 01 Action listings | Verify | Fence lists, counts and Home actions on live workspace during incomplete deletion. |
| 02 Routing orphan | Fixed locally, 046 | Durable intent before create and exact retired-rule reconciliation across deletion/rotation. Provider cleanup remains untested. |
| 03 Chat reads | Verify | Hide retained conversations and messages immediately on tombstone, not only after cleanup. |
| 05 Home next occurrence | Verify | Exclude deleted workspace in next-occurrence selection before cleanup. |
| 09 Home meetings | Verify | Apply library liveness rule to recent, live and continue selectors. |
| 10 Stale approval | Fixed locally, 044 | Review revision fences approval and scheduling in the same batch; stale review cannot leave an occurrence. |
| 11 Deleted workspace scheduling | Fixed locally, 044 | Live owned workspace required at write time, not merely at eventual dispatch. |
| 12 Organizer authority | Fixed locally, 045 | Unknown provenance cannot silently change approved state. Owner decides the proposal; acceptance of a reschedule alone does not schedule it. |
| 13 Historical credential-like literal | Verify privately | Account owner to determine provenance, revoke/rotate if authentic and review historical access. No value retrieved or tested; validity unknown. |
| 16 Scheduled list | Verify | Filter list and count by workspace liveness, not dispatch eligibility alone. |
| 17 Recipient suppression | Verify | Apply full owner-scoped exclusions, including recipients beyond the first 200. |
| 18 Meeting deletion | Verify | Enumerate and remove dependent records including actions; assert deletion of one meeting preserves its neighbor. |
| 19 Deletion of audio objects | Verify | Persist object cleanup intent before removing workspace/account references. Capture off is not proof that storage is empty. |
| 20 Content expiry | Verify | Include actions in the promised window; owner to specify and test derived chat lifetime. |
| 21 Missing bucket during cron | Verify | Fail closed or durably queue object deletion; preserve key references until confirmed. |
| 22 Invitation expiry | Verify, blocked in 047 | Approve notice, finite fallback and replay lifetime before implementing a bounded purge. Parsed personal data remains; not a raw MIME claim. |
| 24 Recipient lists | Verify | Hide lists on tombstone and clear entries on cleanup; prove both during a partial deletion. |
| 25 Per-owner row growth | Defer proposed | Capacity guard outside inbox correctness; establish chat/workspace quotas and verify enforcement before wider rollout. No load impact measured here. |
| 26 In-flight recap | Verify | Fence send claims and recheck current suppression and workspace liveness at provider handoff; document boundary for already accepted sends. |

## Focused local evidence

Commands below are the dependency runs, not reruns in 048. Worker file lists use shell brace expansion from the repository root.

- **044:** `867a704` tests, `e43abea` implementation. `npx vitest run --project worker tests/worker/{inbox-approval-fences,inbox-updates,inbox,scheduled}.test.ts`: 41/41. `npx playwright test tests/e2e/inbox.spec.ts -g 'approval conflict'`: 2 passed. See `evidence/044/first-failure.txt`, `verify.txt` and conflict screenshots in that directory. Covers stale reads, update/approval ordering and deleted workspace writes, not deployed D1 timing.
- **045:** `d3b237b` tests, `a865068` implementation. `npx vitest run --project worker tests/worker/{inbox-organizer-provenance,inbox-updates,inbound-email}.test.ts`: 11/11. `npx playwright test tests/e2e/inbox.spec.ts -g 'owner review of an unverified change|S-19 default:'`: 6 passed. See `evidence/045/first-failure.txt`, `verify.txt` and proposal screenshots there. Trusted provenance is a fixture, not a Cloudflare identity guarantee.
- **046:** `ba96aaa` tests, `b54a2c3` implementation including migration 0039. `npx vitest run --project worker tests/worker/{agent-routing-lifecycle,agent-address,agent-address-cleanup,sec-account-delete-fk}.test.ts`: 12/12, recorded in `.spec/afk-runs/046-a1-20261214-135416.jsonl`; red trace `evidence/046/first-failure.log`. Missing rule is not confirmation of a failed create: ambiguous retired intents remain on backoff. Transport was simulated.
- **047:** `32e901d` records only the blocked decision in `.spec/tickets/047-inbox-retention.md`. Planned `npx vitest run --project worker tests/worker/{inbox-retention,nfr,inbox,scheduled}.test.ts`: no implemented retention regression or passing result. Frozen S-4 says seven days after the event and allows shorter workspace periods. Owner/design approval needed for undated and invalid invites, cancellations, recurrence, replay metadata and duplicate behavior after forgetting a fingerprint. Preserve minimal future scheduling authority separately. Factory status is not evidence of a purge.

**Full local suite (049): PASSED.** Ticket 049 ran `npm run verify` on checkout `a462c9a` from `2026-12-14T19:44:32Z` to `2026-12-14T20:40:27Z` (55m 54.86s wall, exit code 0). `src/` and `migrations/` were not changed. The release verification runs the mocked chromium Playwright project with two workers and keeps the motion project serial with one worker, so all 315 chromium tests and 63 motion tests still run. Each step of the pipeline:

- `npm run dev:vars`: written.
- `npm run typecheck` (`wrangler types && astro check && tsc -p tsconfig.web.json`): 245 files, 0 errors, 0 warnings, 597 hints.
- `vitest run` (unit and worker projects): 44 test files passed (44), 390 tests passed (390), 280.01 s. Includes the new `tests/unit/verify-throughput.test.ts` guard on the Playwright worker limits.
- `npm run build` (`scripts/og-image.mjs` + `astro build`): completed, server built in 12.50 s.
- `npm run db:migrate` (local D1): no migrations to apply.
- `playwright test`: 378 passed (49.5 m), 315 chromium and 63 motion. Slowest motion files: typewriter 12.3 m, carousel 10.2 m, scene-ride 6.8 m. The carousel pins-and-seeks case passed in 1.1 m without a retry.
- `npm audit --omit=dev`: found 0 vulnerabilities.

The first failure traces are `evidence/049/first-failure.txt` (carousel frame sampling) and `evidence/049/throughput-first-failure.txt` (missing parallel worker limits). No test was weakened or skipped and the Playwright suite still discovers all 378 tests. After build, an independent defensive reviewer must still inspect the final diff (044 approval batch and liveness, 045 provenance and owner review, 046 intent migration and cleanup identity, and the still absent 047 purge), compare tests to these claims and record reviewed revision, findings and disposition. That sign-off is outstanding and distinct from owner deployment approval.

## First five-minute cron: read-only estimate before enabling

Unrun. After separate read-only authorization, use a consistent snapshot and one proposed UTC tick time. Use aggregate SELECT counts and read-only zone inventory only. Do not invoke `scheduled`, `runCron`, migration, routing reconciliation or the purge to obtain an estimate. Record timestamp, revision, counts and limits, never identities, addresses, links, keys or bodies.

1. Confirm environment, D1 schema including 0039, R2 binding and target Worker. Match `AGENT_EMAIL_DOMAIN` to the actual Email Routing zone and `EMAIL_ROUTING_ZONE_ID` (zone ID, not account ID); require `EMAIL_ROUTING_API_TOKEN` limited to routing rules on that zone, not a global key. Production zone ID is blank in source. Check effective generated default and production configs: dev mail peek must be off in both and `CAPTURE_ENABLED=false`. Default peek is a stop condition until corrected in a separate ticket.
2. Count pending and wrong-domain agent candidates without double counting, due known-rule deletions and due retired create intents. Report backlog and first-pass counts separately: up to 10 candidates, 10 known cleanup rows and 10 retired intents. Include unmatched, ambiguous and conflicting rules; never assume a pending delete frees a slot. Compare existing rules plus worst-case candidate creates, backlog and smoke accounts against the verified zone limit with spare capacity. Stop on wrong target, identity conflict or insufficient headroom.
3. For each workspace use its audio/content days and the same strict `created_at < tick - days * 86400000` predicate as `src/db/retention.ts`. Sum eligible chunks/objects, segments, transcripts and minutes across workspaces. Current purge is not limited to ten. Count due agents and ended/missed occurrences separately using scheduler predicates. Verify deletion/recovery readiness before irreversible R2 or D1 work; stop if estimates or bucket availability are unknown.
4. Separately count invitation records by ended past cutoff, future/rescheduled, cancelled, recurring, undated/invalid and duplicate/replay class; distinguish active approvals/occurrences and associated recipient data. These are policy impact estimates, not current purge counts: current invitation purge is zero. Do not schedule destructive cleanup until 047 has an approved policy, bounded estimator, isolation and retry tests.
5. At any approved rollout compare each tick against the baseline: retention counts, missed occurrences, due agents, pending address age, cleanup backlog/backoff, conflicts, rule usage, routing errors and inbound rejects/duplicates. Monitor aggregate request errors and latency; no personal payload logging. Stop on unexpected deletions, misdelivery, sustained retry growth or config drift. Owner/operator rollback: pause trigger and inbound provisioning first, keep capture/peek off, revert to the approved compatible Worker/config, preserve intents, tombstones and backups. Reconcile only confirmed owned test rules; never bulk delete. Binary rollback cannot undo a purge or recall email. Investigate, validate recovery and obtain approval before resuming.

## Two-account smoke: UNRUN, requires explicit live-test authorization

- [ ] With controlled accounts A and B and separate sessions/workspaces, verify distinct active agent addresses. Send a synthetic Google Calendar invitation to A's agent; confirm only A sees it. Repeat with B's separate event and confirm the reverse. Use no real attendees or private content.
- [ ] Redeliver the same event; compare inbox, approval and occurrence counts before/after. One logical invitation and at most one approved occurrence. Reload and sign back in to both accounts: ownership and isolation persist.
- [ ] Send an organizer time change and cancellation. With unknown provenance, canonical state stays unchanged until owner review. Exercise rejection and acceptance on separate changes; only the owner can decide. Refresh the revision and separately approve the new schedule; accepted cancellation leaves no dispatchable occurrence.
- [ ] Open Join with capture off; paste and edit a controlled Meet link in preview, close without submitting. Confirm no meeting, join, recording or dispatch started.
- [ ] With separate authorization for test-account teardown, retire the test addresses and observe exact-rule cleanup/retries and non-delivery to retired addresses. The surviving account and unrelated rules must stay intact. Record counts, timestamps and redacted outcomes only. Stop immediately on cross-owner visibility or unexpected send.

No production query, credential operation, migration, deployment or rule creation was performed in 048. Before release, the owner must resolve the privacy conflict and open access/config decisions, review the impact estimate and independent findings, and approve deployment separately. Smoke results must not be inferred from mocked delivery.
