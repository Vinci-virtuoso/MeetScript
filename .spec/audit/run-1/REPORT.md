# MeetScript security audit — run-1

> **Run status: INCOMPLETE — candidate validation is incomplete.** One hunter candidate has no independent disposition and is **not** a finding in this report:
>
> | Unvalidated fingerprint | Linked coverage units (ledger `parent_key`) | Why it is unvalidated |
> |---|---|---|
> | `loginbase/kv-read-modify-write-otp-counters` | `otp-ratelimit` (`src%2Fserver%2Fauth%2Fweb.ts%23POST%20%2Fauth%2Fweb%2Fcode%2F%2A…`), `account-delete-otp` (`node_modules%2Floginbase%2Fdist%2Faccount.js%23POST…`) | Four fresh Phase 3 verifiers (`verify-otp-race`, `-2`, `-3`, `-4`) returned nothing because the model provider refused the task. The hunters' claim is that the loginbase OTP attempt counter and send limits are non-atomic KV read-modify-write and can be bypassed with concurrent requests. Nobody has checked this independently. It stays a `candidate` in `coverage-ledger.json` and is excluded from `findings.json`. |
>
> `incomplete_reason: candidate_validation_delegation_refused`. All other candidates were independently validated (Phase 3) and every retained record passed fresh Phase 5 verification.

## 1. Run scope and method

- **Target:** `/home/ubuntu/Tropos/MeetScript`, commit `d8c4c7e9bdc86cc2781f50d1fa8022206aeae7f0`, clean worktree. Gitignored local state (`.dev.vars`, `dist/`, `.wrangler/`, `node_modules/`) was not reviewed as source. `node_modules/loginbase` was reviewed as a dependency on the auth path.
- **Profile and budget:** `standard`, whole repository (`scope_paths: ["."]`), no budget set (`budget: null`). There were 59 delegated agent invocations:
  - 4 reconnaissance agents;
  - 22 hunter assignments, of which 19 produced usable results;
  - 5 coverage critics: post-wave critics after waves 1, 2, 3–5 and 6, plus a separate final-clean critic;
  - 18 Phase 3 verifier launches;
  - 10 Phase 5 verifiers.
- **Discarded or failed results:** 2 hunter results were malformed and 1 hunter was refused. Each was discarded without repair and the work was reassigned to a fresh agent. One Phase 3 result was wrapped in prose; it was discarded and re-run.
- **Execution:** sandboxed, source-and-local only. All target code ran from disposable scratch work copies through `tools/sandbox-run.sh`, with these controls:
  - bubblewrap `--unshare-all` (no external network, isolated loopback only) and `--clearenv` with an allowlisted environment;
  - read-only target and toolchain, with `.dev.vars` masked and the host home not mounted;
  - writes allowed only to the agent's scratch directory;
  - systemd scope limits MemoryMax 3G, TasksMax 256 and CPUQuota 150%;
  - prlimit limits on file size and open files;
  - a wall-clock timeout and a disk watchdog.
- **Evidence handling:** evidence files were promoted by the parent with `tools/promote.py`, which uses no-follow descriptor traversal and an allowlist with size limits.
- **What was not done:** no deployment, live URL, Cloudflare API or provider API was contacted, and no credentials were used.
- **Prior runs:** none, since no sibling `run-*` directory exists. There were no carried confirmations, changed-source revalidations or exclusions.
- **Coverage:** 38 ledger units, all closed: 22 covered, 16 candidate, 0 blocked, 0 deferred, 0 out of scope. The waves ran as follows:
  - Wave 1 had 28 units.
  - Waves 2–6 added 10 units. These came from hunter `uncovered` entries and from critic `missing_units`.
  - The post-wave critic after wave 6 (`critic-w6`) and the distinct final-clean critic (`critic-final`) both returned no missing units and no reassignments.
- **Process deviation:** waves 3, 4 and 5 were run back to back, and one post-wave critic (`critic-w3`) reviewed all three instead of one critic per wave. Its additions became wave 6, which was followed by its own post-wave critic and by the final-clean critic.

## 2. Security posture summary

The core tenant boundary holds. Hunters exercised owner-scoped SQL behind `requireUser` across every `/api/*` route, and cross-owner reads and writes returned 404 locally. The confirmed problems are in authentication edges and data-lifecycle guarantees:

- The email-code attempt limit disappears in the last minute of each code (medium).
- Account deletion permanently fails after routine actions (medium).
- GitHub login is not bound to the browser that started it (login CSRF).
- `safeNext` lets an open redirect through.
- Logout can leave the refresh session live.
- Single-meeting deletion leaves child data behind.

Much of the meeting, recap and guest-link pipeline is latent at this commit: capture is disabled, the queue has no consumer, and `scheduled()` is not wired. Several hunter claims on those paths were therefore rejected as unreachable today and are recorded as pre-enablement hardening.

## 3. Confirmed findings

| Severity | Title | Affected boundary | Observed result (local sandbox, dummy data) |
|---|---|---|---|
| medium | Email-code attempt limit not enforced in the last 60 s of each code | Anonymous caller → OTP sign-in (and the account-delete step-up code) | 8 wrong guesses in the final window → 500 each, stored attempts 0, then the real code → 200 with an access token. Control at 300 s burns the code on the 5th guess. |
| medium | Account deletion fails and keeps all data after common owner actions | Owner's erasure request → D1 `users` row and owned data | After `PATCH /api/agent/prefs`, `PATCH /api/delivery` or a workspace delete, `POST /auth/account/delete` → 500. User, workspace and sessions remain; `SQLITE_CONSTRAINT_FOREIGNKEY`. |
| low | GitHub OAuth login CSRF (state/otc not browser-bound) | Attacker GitHub account → victim browser session | A cookie-less victim request to the attacker's `done?otc=` → `MeetScript_session` set; victim `/api/me` → attacker's email. |
| low | `safeNext` allows `/<TAB>/host` → off-site redirect after sign-in | Crafted link → post-login navigation | All 4 payloads resolve to `https://evil.example/x`; Google `done` → 302 `Location: /\t/evil.example/x` with a session cookie. |
| low | Web logout revokes the Bearer's session, not the cookie's refresh session | User sign-out → server-side refresh session | Stale or expired bearer: logout → 204 and cookie cleared, but the session row is unrevoked and refresh with the old cookie → 200. |
| low | Deleting a meeting leaves transcript, minutes, actions, deliveries and guest grants | Owner's deletion guarantee → child tables | DELETE → 204, but child rows remain (transcripts 1, segments 1, minutes 1, actions 1, deliveries 1 queued, grants 1 unrevoked); `/api/actions` still lists the action. |

### 3.1 Email-code attempt limit gap (`loginbase/code.js:incrementAttempts-ttl-below-kv-minimum`, medium)

- **Source.** `node_modules/loginbase/dist/code.js:28-30` passes `expirationTtl = max(1, 600 - elapsed)` to `kv.put`, and Workers KV rejects values below 60. The callers do not catch the error: `node_modules/loginbase/dist/handler.js:99-101` and `account.js:109-111`. The request returns 500 before the attempt is counted or the code burned. `readCode` does not check `issuedAt`.
- **Principal.** An anonymous client that knows the victim's email. The delete variant needs the victim's access token.
- **Reproduction.** A workerd test sends a code, advances to ≤59 s remaining, posts 8 wrong codes to `POST /auth/web/code/verify`, then posts the real code.
- **Conditions.** Each code has a final window of about 59 s. Sends are limited (60 s cooldown, 3 per 10 min per email). Guesses are bounded only by `AUTH_RATE_LIMITER` (10/min per IP, fails open).
- **Impact and priority.** A correct guess takes over the account (high impact). Likelihood is limited by per-IP quota against a 10⁶ code space, so overall severity is medium.
- **Fix.** Clamp `expirationTtl ≥ 60` and enforce expiry from `issuedAt` in `readCode`. Treat a failed counter write as an exhausted code. Patch loginbase (vendored patch or upstream) and add an app-side per-email verify limit.

### 3.2 Account deletion FK failure (`src/db/users.ts:deleteUserCascade:OWNED_TABLES-missing-fk-tables`, medium)

- **Source.** `OWNED_TABLES` (`src/db/users.ts:79-106`) omits five tables with `owner_id REFERENCES users(id)`: `agent_prefs`, `delivery_settings`, `delivery_suppressions`, `invitation_approvals` and `deletion_job_steps` (migrations 0032, 0034–0036). The batch's `DELETE FROM users` (line 113) fails and the batch at line 114 rolls back. loginbase then returns 500 (`account.js:133`) and skips revoking sessions.
- **Principal.** The account owner (no adversary). The erasure control fails for them, and the meeting participants' data is retained too.
- **Reproduction.** A workerd test onboards a user, writes the agent prefs, verifies the delete code and observes the 500 and the remaining rows.
- **Fix.** Add every `owner_id` table to `OWNED_TABLES`. Add a regression test that enumerates the FK tables and asserts 204 after the prefs, delivery and workspace-delete writes.

### 3.3 GitHub login CSRF (`github-oauth-state-otc-not-browser-bound:login-csrf`, low)

- **Source.** `src/server/auth/web.ts:166-186` adds no browser-bound value of its own. loginbase keeps the OAuth state (`github.js:232,300-313`) and the 60 s otc (`github.js:411,436-446`) in KV only.
- **Principal.** An unauthenticated attacker with their own GitHub account.
- **Reproduction.** In a workerd test, the attacker completes the flow but withholds the final redirect. The victim's request to `done?otc=` signs the victim in as the attacker.
- **Condition.** GitHub sign-in must be configured.
- **Fix.** Set a `__Host-` nonce cookie in `/auth/web/github/start`, carry the nonce as a query parameter on the redirect, and in `/auth/web/github/done` require a constant-time match before `/auth/oauth/exchange`.

### 3.4 `safeNext` open redirect (`safeNext-ascii-tab-newline-protocol-relative-open-redirect`, low)

- **Source.** `src/components/SignIn.tsx:27-29` and `src/server/auth/google.ts:69-71` only check the string prefix. The sinks are `SignIn.tsx:118,216` and `google.ts:203`.
- **Fix.** Use one shared isomorphic helper that rejects control characters and backslashes, resolves the value against a constant base, requires the same origin, and returns the path, query and hash. Add regression cases for `\t`, `\n` and `\r`.

### 3.5 Logout session mismatch (`src/server/auth/web.ts:bearerFor:logout-revokes-bearer-sid-not-cookie-session`, low)

- **Source.** `bearerFor` (`web.ts:127-134`) prefers the Authorization header, and logout (`web.ts:136-141`) ignores the result of the internal call.
- **Principal.** Someone who already holds a copy of the refresh token keeps access after the user signs out.
- **Fix.** Resolve and revoke the cookie's session family first, and fall back to the bearer only when there is no cookie. The client should not send a possibly stale access token. Apply the same change to logout-all.

### 3.6 Meeting deletion leaves child rows (`src/db/meetings.ts:deleteMeeting:child-rows-not-deleted`, low)

- **Source.** `src/db/meetings.ts:158-160` deletes only the `meetings` row. No cascade exists, and the route at `src/server/routes/meetings.ts:305-311` does no per-table cleanup.
- **Fix.** In one D1 batch scoped by `(owner_id, meeting_id)`, revoke grants, delete unsent deliveries, then delete chunks, sessions, segments, transcripts, minutes, actions, recap versions, citations and meeting grants before the meeting row. The recap send should also stop when the meeting is gone.

Full reproductions for the medium findings are in `FINDINGS-DETAIL.md`. Every confirmed record, including its execution steps, is in `findings.json`.

## 4. NEEDS VALIDATION (no severity; not confirmed vulnerabilities)

| Lead | Repository trace | Exact blocker | Bounded local next step | Safe owner-observed check |
|---|---|---|---|---|
| A default build deploys as production Worker `meetscript` with `DEV_MAIL_PEEK=1` (anonymous login-code read at `/api/dev/mail`) | `package.json:12` → `wrangler.jsonc:6,19` → `src/email/index.ts:32` → `src/server/routes/dev.ts:16` | Whether a default build was or will be deployed outside `scripts/deploy.sh`; whether `RESEND_API_KEY` is set; custom-domain and workers.dev attachment behaviour | Done: the rendered redirect config and an anonymous takeover in workerd (`agents/verify-devpeek/artifacts/evidence/`) | `wrangler versions view` (read-only) to check for `DEV_MAIL_PEEK` in the active version's vars; `wrangler secret list` (names only); the dashboard's domain settings. Send no requests to the app. |
| Guest recap read ignores the workspace deletion tombstone | `src/server/routes/guest.ts:124,132,49,150,176` | No shipped code issues guest grants at this commit; whether a deployed queue consumer issues them, or production D1 already holds live grants for tombstoned workspaces | The test in `agents/verify-guest-tombstone-2/artifacts/evidence/` (owner 404 and guest 200 after the tombstone) | Check for a consumer of `meetscript-delivery`; run a read-only `SELECT COUNT(*)` for live grants on tombstoned workspaces |
| Deepgram API key in git history (commit `f0cedd9`, `script.py` line 89; now `legacy/backend/script.py`) | `legacy/backend/script.py:331` → `legacy/backend/realtime_stream.py:138` | Whether the key is still valid; whether the repository is public or forked | None further. Do not print or test the value. | Check the key's status and usage in the Deepgram console, then **rotate it regardless**; optionally purge the history |
| No per-owner row cap or rate limit on authenticated create routes (chat, conversations, members, organizer policies) | `src/server/routes/chat.ts:139,150,164,118` → `src/server/routes/workspaces.ts:121` → `src/db/messages.ts:78` | Edge/WAF rate rules and the D1 plan size and billing are not in the repo; shared impact needs sustained volume | Re-run `agents/verify-row-cardinality/artifacts/evidence/check-1.test.ts` (20 creates of each kind are all accepted) | Read the dashboard's WAF rate-limit rules for `/api/*`, the D1 size limit and current size. Send no load. |

Details are in `NEEDS-VALIDATION.md`.

## 5. Hardening notes (not findings)

**Release blockers before capture or delivery is enabled:**
- `scheduled()` is not exported by the built Worker entry. The `*/5` cron reaches no handler, so retention and reconcile never run.
- The retention purge omits chat messages, citations, action items, inbound messages and recap deliveries, despite the privacy page's promises.
- The recap resend path does not re-check suppressions or approvals.
- Guest grants have no revocation path. The guest-link switch and recipient suppression do not affect grants already issued.
- Cancelling a dispatched occurrence releases a reservation that has already been used.
- The `now` join creates no usage reservation, and quota sums are all-time.
- Invitation parsing has no size, depth or cardinality caps.
- `senderVerified` and `organizerSignedBy` are derived from sender-controlled headers, and the UI shows "signed by <domain>".
- The recap subject is not stripped of CR/LF.

**Auth:**
- One `JWT_SECRET` is used for access JWTs, guest cookie JWTs and the guest-link HMAC. Derive per-purpose subkeys and add `typ`/`aud` claims.
- `authRateLimit` fails open and keys on the full IPv6 address.
- The OTP comparison is not constant-time.
- Switching accounts leaves the previous session live.
- Logout returns 204 even when revocation fails.
- The refresh cookie has no `__Host-` prefix.
- Delete-code sends share the sign-in cooldown, so a third party can hold a user's delete-code requests at 429.

**Config:**
- The dev transport logs the OTP subject when no mail key is set.
- Preview and production share the queue, Analytics dataset and rate-limiter namespaces.
- `write-dev-vars.mjs` can copy production secrets into `.dev.vars`.
- Default builds ship diagnostics.
- `scripts/security.mjs` does not scan git history.

**Data and authorization:**
- The action assignee accepts any global user ID and echoes the email back (this needs the ULID).
- `listMembershipsByEmail` ignores `verified_at` and invite expiry.
- A membership can displace the owner's tombstoned workspace in resolution.
- Re-inviting a revoked member hits the unique index.
- The invite schema accepts the `owner` role.
- Telemetry rows (`auth_events`, eventbase) survive account deletion and can carry IPs in `meta`.
- `guest.ts` computes `canReadTranscript` but does not enforce it.
- `meet_code` is globally unique, so another user can squat a Meet code once capture is enabled.

**Legacy:** `legacy/backend/server.py` (CORS `*`, binds 0.0.0.0, arbitrary file-path ingest) is not built or deployed. Delete it or mark it non-runnable.

**Positive patterns:**
- Owner-scoped repositories return 404 on foreign rows.
- The Google OIDC flow is strong: `__Host-` flow cookie, PKCE, nonce, constant-time state check, RS256 pinning, `email_verified`.
- The access token is kept in memory only.
- Origin and CORS allowlists are in place.
- Every D1 statement uses bound parameters.
- There is no `dangerouslySetInnerHTML` with untrusted data.
- Secrets are covered by `.gitignore`, and dependencies are exact-pinned with integrity hashes.

## 6. Coverage summary

- **Units:** 38 (22 covered, 16 candidate, 0 blocked, 0 deferred, 0 out of scope).
- **Companions:** WEB-PROTOCOL-AND-AUTH, CLIENT-SIDE, DATA-ISOLATION-AND-LIFECYCLE, RESOURCE-EXHAUSTION, CLOUD-AND-DEPLOYMENT, AI-AND-LLM, PROTOCOLS-RPC-AND-MESSAGING and SUPPLY-CHAIN-AND-RELEASE were selected. MEMORY-SAFETY (no native code) and DESKTOP-MOBILE-IPC (no such surface) were excluded.
- **Final critic result:** `critic-w6` and `critic-final` both returned `{"missing_units":[],"reassign_ids":[],"stop":true}`.
- **Rejected candidates:** these were refuted during validation as unreachable at this commit. They are kept so future runs do not repeat them without changed evidence:
  - `guest-grant-no-revocation-path:…`: no shipped grant issuer;
  - `src/db/retention.ts:purgeWorkspace:derived-chat-and-action-copies-outlive-content-retention`: the purge is unwired and no content producer exists;
  - `src/server/routes/scheduled.ts:cancel-after-dispatch-releases-used-usage-reservation`: no shipped dispatcher.
- **Limits:**
  - This is one run with no prior ledger. It does not show that the target is exhausted.
  - Real Cloudflare edge, WAF, KV consistency, provider OAuth endpoints, Mailysend and Workers AI behaviour were not observable.
  - One candidate remains unvalidated (see the banner).
