# NEEDS-VALIDATION — MeetScript run-3

Five source-grounded leads remain unresolved because their decisive fact is outside source observation, and this run is a defensive source-only review. None has a severity. They are listed roughly in priority order.

---

## 1. Email-code attempt counter is a non-atomic KV read-modify-write after the 035 wrapper

- **Fingerprint:** `loginbase/kv-read-modify-write-otp-counters`
- **Boundary:** `POST /auth/web/code/verify` → loginbase `incrementAttempts` get-then-put → `AUTH_KV`. The 5-attempt burn is the control; the counter is the resource.
- **Source trace:** `src/server/auth/web.ts:96` (entrypoint) → `node_modules/loginbase/dist/handler.js:93` (`kv.get` read) → `node_modules/loginbase/dist/code.js:27` (`stored.attempts += 1` on an in-memory copy) → `node_modules/loginbase/dist/code.js:29` (plain `kv.put`, last-write-wins) → `src/server/auth/code-kv.ts:66` (wrapper adds only a TTL clamp + fail-closed delete) → `node_modules/loginbase/dist/handler.js:101` (burn decision against a possibly-stale `attempts`).
- **Verified evidence:** `code.js:20,27,29`; `handler.js:100`; `code-kv.ts:66`; `.spec/tickets/035-sec-otp-attempt-ttl.md:52` (ticket scopes out app-side per-email limit).
- **Blockers (decisive, outside source):**
  - Whether two `/auth/code/verify` requests can interleave between `kv.get` and `kv.put` depends on Workers KV consistency and request concurrency.
  - This run forbids executing target code or replaying attack probes, so the lost-update outcome cannot be demonstrated or ruled out from source alone.
  - Practical exploitability (enough concurrent wrong guesses to land the 6-digit code before the burn) needs a rate/volume estimate that is not source-visible.
- **Bounded local next step (dummy data only):** seed a `code:<email>` record with `attempts=0`, then issue N concurrent wrong-code `POST`s to `POST /auth/web/code/verify` through the vitest worker (no live service). If the stored `attempts` after all requests is less than N and the code is not burned at 5, the lost update is reproduced.
- **Safe owner-observed check:** seed a single code record, drive concurrent wrong-code verifies from a controlled client with a dummy email, and read back the stored attempts via the KV dashboard to measure lost updates. No real credentials or live production URLs.

---

## 2. Guest recap read ignores the workspace deletion tombstone

- **Fingerprint:** `guest-read-ignores-workspace-tombstone:src/server/routes/guest.ts:resolveGuestLink`
- **Boundary:** unauthenticated guest `GET /api/guest/meetings/:id` → `resolveGuestLink` → `guest.read` policy. The workspace `deleted_at` tombstone is the intended control.
- **Source trace:** `src/server/routes/guest.ts:124` (entrypoint) → `:132` (token resolution) → `:49` (`findMeeting` is the only meeting check; workspace `deleted_at` never re-checked) → `:150` (`guest.read` checks only grant email/expiry/revocation) → `:176` (minutes/segments returned 200).
- **Verified evidence:** `src/server/routes/meetings.ts:269` and `src/server/workflows/recap.ts:335` fence on `deleted_at` (so the tombstone is meant to stop every consumer); `src/server/deletion.ts:82,125,150` (access step is a no-op, content step can be skipped); `src/db/guest-grants.ts:81`; `src/db/workspaces.ts:141`.
- **Blockers (decisive, outside source):** no shipped entry point creates `meeting_guest_grants` rows; whether a deployed queue consumer issues them, or production D1 already holds live grants for tombstoned workspaces, is not source-visible.
- **Bounded local next step:** dummy-tenant fixture that seeds owner, workspace, meeting, transcript, minutes and a `createGuestGrant` row, then asserts owner 404 and guest 200 after the tombstone.
- **Safe owner-observed check:** check whether any deployed worker consumes `meetscript-delivery` or calls `sendDelivery`/`runRecapDelivery`/`createGuestGrant`; run a read-only `SELECT COUNT(*)` for live grants on tombstoned workspaces.

---

## 3. Default build ships `DEV_MAIL_PEEK=1` (anonymous login-code read at `/api/dev/mail`)

- **Fingerprint:** `wrangler.jsonc:default-local-config-targets-production-worker-with-DEV_MAIL_PEEK`
- **Boundary:** anonymous `GET /api/dev/mail` → `DEV_MAIL_PEEK` gate → outbox. The intended control is that the dev-mail reader never ships to production.
- **Source trace:** `package.json:12` (default `astro build` without `CLOUDFLARE_ENV`) → `wrangler.jsonc:6,19` (top-level `meetscript` name + `DEV_MAIL_PEEK='1'`) → `src/email/index.ts:32` (empty `MAILYSEND_API_URL` fails the mailysend branch) → `src/server/auth/login.ts:50` (OTP email through provider) → `src/server/routes/dev.ts:16` (anonymous peek of code subjects/text).
- **Verified evidence:** `wrangler.jsonc:75` (production env uses the same Worker name); `scripts/deploy.sh:20,43` (the safe documented deploy); `src/server/middleware/origin.ts:11`; `src/server/client-ip.ts:6`; `src/email/dev.ts:37`.
- **Blockers (decisive, outside source):** whether Worker `meetscript` has been (or will be) deployed from a default build rather than `scripts/deploy.sh`; whether a `RESEND_API_KEY` secret is set; custom-domain/workers.dev attachment behavior.
- **Bounded local next step:** render the default wrangler config and confirm `/api/dev/mail` is reachable when `DEV_MAIL_PEEK=1`.
- **Safe owner-observed check (read-only, send no requests to the app):** `npx wrangler deployments list --name meetscript` and `npx wrangler versions view <active-version-id>` for `DEV_MAIL_PEEK` in the active vars; `npx wrangler secret list` (names only); dashboard domain settings.

---

## 4. No per-owner row cap or rate limit on authenticated create routes

- **Fingerprint:** `src/server/routes:authenticated-create-routes-no-per-owner-row-cap-or-rate-limit`
- **Boundary:** signed-in owner → `POST /api/chat`, `/api/chat/conversations`, `/api/workspaces/members`, `PATCH /api/agent` → shared D1. The intended control is a per-owner cap/rate limit.
- **Source trace:** `src/server/routes/chat.ts:139` (entrypoint) → `:150`, `:164` (messages rows without counting) → `:118` (`conversations` insert with only a workspace precondition) → `src/server/routes/workspaces.ts:121` (members insert, only `UNIQUE(workspace_id,email)`) → `src/db/messages.ts:78` (INSERT into shared D1).
- **Verified evidence:** `src/server/routes/system.ts:20` (`RATE_LIMITER` used only by anonymous `/api/client-errors`); `src/server/app.ts:72-74` (`authRateLimit` only on auth code routes); `wrangler.jsonc:32`; `src/db/conversations.ts:51` (`countConversations` exists but no route calls it); `src/server/routes/agent.ts:127`.
- **Blockers (decisive, outside source):** whether Cloudflare WAF/zone rate-limiting rules limit authenticated `POST`/`PATCH` under `/api/`; the D1 plan size limit/billing and current database size; shared impact needs sustained volume.
- **Bounded local next step:** re-run the recorded 20-creates-of-each-kind fixture (all accepted and persisted) to confirm the missing bound.
- **Safe owner-observed check:** read the dashboard WAF rate-limit rules for `/api/*` and the D1 size limit/current size. Send no load.

---

## 5. Deepgram API key hardcoded in git history

- **Fingerprint:** `legacy/script.py:hardcoded-deepgram-api-key-in-git-history`
- **Boundary:** a secret committed in git history, reachable from HEAD and all origin branches; legacy code (not built or deployed) uses it as a bearer token.
- **Source trace:** `legacy/backend/script.py:331` (current descendant; at HEAD the key comes from `os.getenv("DEEPGRAM_API_KEY")` or stdin) → `legacy/backend/realtime_stream.py:138` (`Authorization: Token {key}`).
- **Verified evidence:** read-only `git log --follow` shows the renames; `git log -S<key>` returns commits `f143c8a 099e720 7f2ba98 f0cedd9` — the literal was committed at `f0cedd9` (`script.py:89`).
- **Blockers (decisive, outside source):** whether the key is still valid (would require contacting Deepgram); whether the repository is public or who holds clones/forks.
- **Bounded local next step:** none further. Do not print or test the value.
- **Safe owner-observed check:** in the Deepgram console, identify the key matching `f0cedd9:script.py:89`, check whether it is active and review usage/billing since 2025-03-09, then **rotate it regardless**; optionally purge the history.
