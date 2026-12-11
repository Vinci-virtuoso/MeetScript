# MeetScript security audit — run-3 (scoped post-fix re-audit)

> **Run status: COMPLETE.** Defensive source review only. Both validators pass. Every retained confirmed and needs_validation record passed a fresh Phase 5 verification.

## 1. Run scope and method

- **Target:** `/home/ubuntu/Tropos/MeetScript`, commit `45cbd6a008b9700d63f65ddaa5b120b3989d6c7e`, clean worktree. This is the post-fix review on top of run-1's commit `d8c4c7e`. Gitignored local state (`.dev.vars`, `dist/`, `.wrangler/`, `node_modules/`) was not reviewed as source; `node_modules/loginbase` was reviewed as a dependency on the auth path.
- **Scope (binding, from the Captain):** defensive source review only. Review fix tickets 035 and 036 against their mitigations, inspect their existing tests and recorded build results, and reassess the prior run-1 findings. No exploit development, no attack-probe replay, no target-code execution, no live-service contact. Anything not establishable by source inspection is `needs_validation`.
- **Execution:** source-and-local-recorded only. No target code, build, or test was executed. Build/test results were read from the recorded factory build logs (`.spec/afk-runs/035-*.jsonl`, `036-*.jsonl`, `.spec/summary-build.txt`, `.spec/factory-build.status`) and from the regression test source. This satisfies the Universal execution safety rule by not running target code at all.
- **Profile and budget:** `standard`, scoped (see `scope_paths` in `run-metadata.json`), no budget set (`budget: null`). 28 delegated agent invocations: 2 reconnaissance, 3 hunter assignments (one discarded as prose-wrapped and re-run), 2 coverage critics (post-wave + distinct final-clean), 11 Phase 3 validators, 10 Phase 5 verifiers (one re-run).
- **Prior runs:** `run-1` (commit `d8c4c7e`) is the only completed prior audit: 6 confirmed, 4 needs_validation, 3 rejected, and 1 unvalidated candidate (`loginbase/kv-read-modify-write-otp-counters`). `run-2` is an empty sibling directory (spawned, then superseded before writing artifacts). Prior records were compared against the current source via `git diff d8c4c7e..HEAD`.
- **Delegation:** each research/hunting/validation/verification task ran in a fresh `pi` process (no session, no inherited conversation) using provider `opencode-go`, model `deepseek-v4-pro`, from the target directory. The agent that checked each candidate was never the agent that found it.

## 2. What changed since run-1

`git diff d8c4c7e..HEAD` shows the only security-relevant changes are the two fix tickets; ticket 037 changed only `src/components/motion/typewriter.ts` and two e2e landing specs (UI animation), plus evidence screenshots and `.spec` files:

- **Ticket 035** (fix for `loginbase/code.js:incrementAttempts-ttl-below-kv-minimum`): new `src/server/auth/code-kv.ts`, edit `src/server/auth/login.ts` (wires `createCodeKv(env.AUTH_KV)`), test `tests/worker/sec-otp-attempt-ttl.test.ts`.
- **Ticket 036** (fix for `src/db/users.ts:deleteUserCascade:OWNED_TABLES-missing-fk-tables`): edit `src/db/users.ts` (`OWNED_TABLES` +5 tables), test `tests/worker/sec-account-delete-fk.test.ts`.

All other prior-finding source paths are byte-identical to run-1, so those records are carried same-source (confirmed) or carried needs_validation.

## 3. Fix verification result

Both fixes were independently re-checked by fresh hunters and by fresh Phase 3 validators, and the recorded build results were inspected:

- **035** is correct by source inspection: `createCodeKv` clamps every `code:`/`delete_code:` `put` to `expirationTtl >= 60`, enforces the 600 s `issuedAt` lifetime in `get`, deletes the code when a counter write fails, and passes all other keys/methods through. The regression test covers the last-minute counting/burn, `issuedAt` expiry, TTL clamp, fail-closed delete, and the unaffected normal path. Recorded build result: suite 6/6 plus affected auth suites 37 passed, tsc clean.
- **036** is correct by source inspection: `OWNED_TABLES` now contains all 32 tables with `owner_id REFERENCES users(id)` (the five missing tables added, `deletion_job_steps` before `deletion_jobs`); no non-`owner_id` column references `users(id)`; the single `db.batch` DELETE order is a valid child-before-parent order. The regression test derives the required table list from the migrated D1 via `pragma_foreign_key_list` (so any future missing table fails) and drives the real prefs/delivery/workspace-delete/invitation-approvals routes. Recorded build result: 5/5 plus affected suites 76/76.

The two prior medium findings are therefore recorded as **rejected (remediated)** in `findings.json`.

## 4. Security posture summary

The two medium findings from run-1 are closed. The owner-scoped tenant boundary remains intact. The remaining confirmed problems are the same four low-severity authentication/data-lifecycle edges carried from run-1 (unchanged source): GitHub login CSRF, the `safeNext` open redirect, logout session mismatch, and single-meeting deletion leaving child rows. Five source-grounded leads remain `needs_validation` because their decisive fact is outside source observation (and this run forbids reproducing them): the OTP counter read-modify-write race, the guest recap tombstone gap, the git-history Deepgram key, missing per-owner create caps, and the default-build `DEV_MAIL_PEEK` exposure.

## 5. Confirmed findings

| Severity | Title | Affected boundary | Observed result (prior sandboxed evidence, source unchanged) |
|---|---|---|---|
| low | GitHub OAuth login CSRF (state/otc not browser-bound) | Attacker GitHub account → victim browser session | A cookie-less victim request to the attacker's `done?otc=` sets `MeetScript_session`; victim `/api/me` returns the attacker's email. |
| low | `safeNext` allows `/<TAB>/host` → off-site redirect after sign-in | Crafted link → post-login navigation | All 4 payloads resolve to `https://evil.example/x`; Google `done` → 302 `Location: /\t/evil.example/x` with a session cookie. |
| low | Web logout revokes the Bearer's session, not the cookie's refresh session | User sign-out → server-side refresh session | Stale/expired bearer: logout → 204 and cookie cleared, but the session row is unrevoked and refresh with the old cookie → 200. |
| low | Deleting a meeting leaves transcript, minutes, actions, deliveries and guest grants | Owner's deletion guarantee → child tables | DELETE → 204, but child rows remain; `/api/actions` still lists the action. |

- **GitHub login CSRF** (`github-oauth-state-otc-not-browser-bound:login-csrf`, low) — `src/server/auth/web.ts:166-186` adds no browser-bound value of its own; loginbase keeps the OAuth state and the 60 s one-time code in KV only. Fix: set a `__Host-` nonce cookie in `/auth/web/github/start`, carry it on the redirect, and require a constant-time match in `/auth/web/github/done`.
- **`safeNext` open redirect** (`safeNext-ascii-tab-newline-protocol-relative-open-redirect`, low) — `src/components/SignIn.tsx:27-29` and `src/server/auth/google.ts:69-71` only check a string prefix. Fix: one shared isomorphic helper that rejects control characters/backslashes, resolves against a constant base, and returns the same-origin path/query/hash.
- **Logout session mismatch** (`src/server/auth/web.ts:bearerFor:logout-revokes-bearer-sid-not-cookie-session`, low) — `bearerFor` prefers the Authorization header and logout ignores the internal result. Fix: resolve and revoke the cookie's session family first, fall back to the bearer only when no cookie is present.
- **Meeting deletion leaves child rows** (`src/db/meetings.ts:deleteMeeting:child-rows-not-deleted`, low) — `deleteMeeting` deletes only the `meetings` row. Fix: one D1 batch scoped by `(owner_id, meeting_id)` that revokes grants and deletes the child tables before the meeting row.

Full records (trace, evidence, execution, remediation) are in `findings.json`. There are no confirmed medium/high/critical records, so `FINDINGS-DETAIL.md` has no medium+ reproductions.

## 6. NEEDS VALIDATION (no severity; not confirmed vulnerabilities)

| Lead | Boundary | Exact blocker | Bounded local next step | Safe owner-observed check |
|---|---|---|---|---|
| Email-code attempt counter is a non-atomic KV read-modify-write after the 035 wrapper | `loginbase/code.js:incrementAttempts` get-then-put | Whether concurrent `/auth/code/verify` requests interleave between `kv.get` and `kv.put` depends on Workers KV consistency/concurrency (not source-visible); this run forbids reproduction. | Seed a `code:<email>` record with `attempts=0`, fire N concurrent wrong-code posts to `POST /auth/web/code/verify` through the vitest worker; if stored attempts < N and the code is not burned at 5, the lost update is reproduced. | Read back stored attempts via the KV dashboard after a controlled concurrent wrong-code run against a dummy email. |
| Guest recap read ignores the workspace deletion tombstone | `src/server/routes/guest.ts` → `src/policy/can.ts` `guest.read` | No shipped code issues guest grants; whether a deployed queue consumer issues them, or production D1 holds live grants for tombstoned workspaces. | Re-run the dummy-tenant fixture that shows owner 404 and guest 200 after the tombstone. | Check for a consumer of `meetscript-delivery`; read-only `SELECT COUNT(*)` for live grants on tombstoned workspaces. |
| Deepgram API key in git history | `legacy/backend/script.py` → `realtime_stream.py` | Whether the key is still valid; whether the repository is public or forked. | None further (do not print or test the value). | Check the key's status/usage in the Deepgram console, then rotate it regardless; optionally purge history. |
| No per-owner row cap or rate limit on authenticated create routes | `src/server/routes/chat.ts`, `workspaces.ts` | Edge/WAF rate rules and the D1 plan size/billing are not in the repo; shared impact needs sustained volume. | Re-run the recorded 20-creates-of-each-kind fixture (all accepted). | Read the dashboard WAF rate-limit rules for `/api/*`, the D1 size limit and current size. |
| Default build ships `DEV_MAIL_PEEK=1` (anonymous login-code read at `/api/dev/mail`) | `wrangler.jsonc` → `src/server/routes/dev.ts` | Whether a default build was or will be deployed outside `scripts/deploy.sh`; whether `RESEND_API_KEY` is set; custom-domain/workers.dev attachment. | Render the default wrangler config and confirm the dev-mail route is reachable when `DEV_MAIL_PEEK=1`. | `wrangler versions view` (read-only) for `DEV_MAIL_PEEK` in the active version's vars; `wrangler secret list` (names only); dashboard domain settings. |

Details are in `NEEDS-VALIDATION.md`.

## 7. Prior rejected records (source unchanged, still rejected)

These run-1 rejected records remain rejected because their source paths are byte-identical to `d8c4c7e`:

- `guest-grant-no-revocation-path:src/db/meeting-guest-grants.ts:updateMeetingGuestGrant` — no shipped grant issuer; latent path.
- `src/db/retention.ts:purgeWorkspace:derived-chat-and-action-copies-outlive-content-retention` — purge unwired; no content producer reachable.
- `src/server/routes/scheduled.ts:cancel-after-dispatch-releases-used-usage-reservation` — no shipped dispatcher; impossible prerequisite.

## 8. Hardening notes (not findings)

- The OTP counter remains the sole per-email limit; ticket 035 scoped out an app-side per-email verify limit (now captured as the needs_validation race lead above).
- `createCodeKv` does not wrap `getWithMetadata`; current loginbase code paths read codes only via `kv.get`, so this is latent.
- On a KV outage the fail-closed delete could itself fail and leave the code usable while returning 500 (availability-dependent residual).
- The 036 regression test only checks `from === 'owner_id'`; a future non-`owner_id` column referencing `users(id)` would not be flagged (none exists today; `sessions.user_id` has no FK and is deleted separately).
- `OWNED_TABLES` remains hand-maintained; the introspection test mitigates drift at CI time.
- Run-1 hardening notes still apply where source is unchanged (single `JWT_SECRET`, `authRateLimit` fails open, non-constant-time OTP compare, no `__Host-` refresh cookie prefix, default builds ship diagnostics, `scripts/security.mjs` does not scan git history, legacy `server.py` CORS `*`/0.0.0.0/arbitrary file-path ingest remains non-runnable).

## 9. Positive patterns

- Owner-scoped repositories return 404 on foreign rows.
- The Google OIDC flow is strong (`__Host-` flow cookie, PKCE, nonce, constant-time state check, RS256 pinning, `email_verified`).
- The access token is kept in memory only; origin and CORS allowlists are in place.
- Every D1 statement uses bound parameters; no `dangerouslySetInnerHTML` with untrusted data.
- Secrets are covered by `.gitignore`; dependencies are exact-pinned with integrity hashes.
- The two new regression tests are introspection-driven and would catch a recurrence of either fixed root cause.

## 10. Coverage summary

- **Units:** 13 (12 `candidate`, 1 `covered`, 0 blocked, 0 deferred, 0 out of scope). The 12 candidate units map one-to-one to the 11 records in `findings.json` (the remediated OTP-TTL fingerprint links the two OTP surfaces, sign-in and account-delete).
- **Companions:** WEB-PROTOCOL-AND-AUTH, CLIENT-SIDE, DATA-ISOLATION-AND-LIFECYCLE, RESOURCE-EXHAUSTION-AND-AVAILABILITY, CLOUD-AND-DEPLOYMENT, and SUPPLY-CHAIN-AND-RELEASE were selected for the in-scope surfaces. MEMORY-SAFETY and DESKTOP-MOBILE-IPC were excluded (no such surface); AI-AND-LLM and PROTOCOLS-RPC-AND-MESSAGING were excluded as out of post-fix scope.
- **Final-clean critic:** `critic-final` returned `{"missing_units":[],"reassign_ids":[],"resolved_prior_leads":[],"stop":true}`.
- **Limits:** this is a scoped post-fix re-audit, not a full codebase pass. Real Cloudflare edge/WAF, KV consistency, provider OAuth endpoints, and deployment configuration were not observable, which is exactly why five leads remain `needs_validation`. The four carried confirmed records and the carried needs_validation records were independently re-checked against the current source and passed fresh Phase 5 verification.
