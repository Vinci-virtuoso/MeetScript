# Needs validation

Prioritized leads without severity. Each is source-grounded, but a fact outside source/local observation decides it. These are not confirmed vulnerabilities and give no live-test guidance; owner checks are read-only observations of configuration or state.

## 1. A default (no CLOUDFLARE_ENV) build is a deployable artifact for production Worker 'meetscript' with DEV_MAIL_PEEK=1, which exposes any user's login code at /api/dev/mail

- Fingerprint: `wrangler.jsonc:default-local-config-targets-production-worker-with-DEV_MAIL_PEEK`

The top-level wrangler config is meant for local use. It sets DEV_MAIL_PEEK='1' and MAILYSEND_API_URL='', but it uses the production Worker name 'meetscript' and the production D1 and KV ids. `npm run build` (package.json:12, also run by `npm run verify` at :23) runs astro build without CLOUDFLARE_ENV. That build flattens the top-level config into dist/server/wrangler.json and writes .wrangler/deploy/config.json, which redirects wrangler to that file. The flattened file has no targetEnvironment. Wrangler 4.152.0 rejects a mismatched --env only when the redirected config has a targetEnvironment (cli.js ~25913-25922). So `wrangler deploy`, `wrangler deploy --env production` and `wrangler deploy --env preview` all resolve to name=meetscript with DEV_MAIL_PEEK=1 and the production D1 and KV. Wrangler prints a 'Using redirected Wrangler configuration' notice but no error. A Worker deployed from that config has an empty MAILYSEND_API_URL and no MAILYSEND binding, so emailTransport returns 'dev' even when a MAILYSEND_API_KEY secret exists. Only a RESEND_API_KEY secret changes this. Login codes then go to the in-memory outbox, and the anonymous GET /api/dev/mail?to= returns them. An anonymous client can request a code for any email, read it and exchange it for that user's access token. The same var also lets a client pick its rate-limit key with X-Dev-Client-IP. The documented deploy path (scripts/deploy.sh) builds with CLOUDFLARE_ENV and deploys with -c, so it is safe. The exposure requires a deploy from a default build. Whether that has happened, or happens, is a deployment fact.

**Claimed root cause.** The dev surfaces (/api/dev/mail and X-Dev-Client-IP) are gated only by a runtime var. That var sits in a top-level config block that shares the production Worker name and the production D1 and KV ids. The default build emits a deployable redirect config with no targetEnvironment, so wrangler's --env selector cannot catch the mismatch. Nothing ties DEV_MAIL_PEEK to a loopback host or to a non-production Worker identity.

### Source trace

1. `entrypoint` — `package.json:12` (npm run build): Runs astro build without CLOUDFLARE_ENV. `verify` (line 23) runs it too. The output is dist/server/wrangler.json plus a .wrangler/deploy/config.json redirect, with no targetEnvironment.
2. `propagation` — `wrangler.jsonc:6` (top-level config): The top-level name 'meetscript' equals env.production.name (line 75). The D1 id (line 25) and KV id (line 29) equal the production ids (lines 92 and 96).
3. `propagation` — `wrangler.jsonc:19` (top-level vars): DEV_MAIL_PEEK='1' and MAILYSEND_API_URL='' (line 16) are flattened into the default build. In the sandbox, every env selector rendered them through the redirect.
4. `propagation` — `src/email/index.ts:32` (emailTransport): An empty MAILYSEND_API_URL fails the mailysend branch even when a key is set, so without RESEND_API_KEY the transport is 'dev'. The dev transport pushes each message into the module outbox (src/email/dev.ts:28).
5. `propagation` — `src/server/auth/login.ts:49` (resolveConfig): loginbase's OTP email is sent through createEmailProvider(env).
6. `sink` — `src/server/routes/dev.ts:16` (GET /api/dev/mail): Anonymous route. It is gated only by DEV_MAIL_PEEK==='1' (line 12) and returns the subject and text of outbox messages for the caller-chosen ?to=, and the subject contains the login code.

### Verified evidence

- `wrangler.jsonc:75` — The production env uses the same Worker name as the top-level local config.
- `scripts/deploy.sh:20` — The documented deploy builds with CLOUDFLARE_ENV and deploys with -c dist/server/wrangler.json (line 43), so it is safe. No guard stops a deploy of a default build.
- `src/server/middleware/origin.ts:11` — The request URL's own origin is always allowed, so the APP_ORIGIN of 127.0.0.1 in the default build does not block the send and verify POSTs on a deployed host.
- `src/server/client-ip.ts:6` — Under the same gate, a client-supplied X-Dev-Client-IP replaces CF-Connecting-IP as the rate-limit key.
- `src/email/dev.ts:37` — The dev transport also logs the subject, which contains the code, to Worker logs (observability is enabled).

### Exact blockers

- Deployment fact: whether Worker 'meetscript' has been deployed, or will be, from a default build (a version whose vars include DEV_MAIL_PEEK=1) and not through scripts/deploy.sh. Source and local rendering show that the artifact and the --env bypass exist. They cannot show that an operator deploys it.
- Deployment fact: whether a RESEND_API_KEY secret is set on Worker 'meetscript'. If it is, the code goes out through Resend and the peek outbox stays empty. The X-Dev-Client-IP rate-limit keying would still apply.
- Platform fact not reproducible offline: whether a deploy of a config with no routes leaves the existing custom domain meetscript.divineweb.co attached to the new version, and whether workers_dev defaults to on and exposes a workers.dev URL.

### Resolution plan

- **Bounded local:** Done in the sandbox (agents/verify-devpeek/artifacts/evidence/check-1.log). In a work copy, `astro build` with no CLOUDFLARE_ENV wrote the .wrangler/deploy redirect. wrangler 4.152.0 unstable_readConfig with useRedirectIfAvailable then rendered name=meetscript, targetEnvironment=null, DEV_MAIL_PEEK=1, MAILYSEND_API_URL='', services=[], the production D1 and KV ids and no routes, for the selectors none, preview and production. Also done (check-2.log, check-2.test.ts): a workerd test used those vars (plus a dummy MAILYSEND_API_KEY and no RESEND_API_KEY) on a non-loopback dummy host. Anonymous POST /auth/web/code/send for victim@example.com returned 200. GET /api/dev/mail?to=victim@example.com returned 200 with subject 'Your MeetScript verification code: <6 digits>'. POST /auth/web/code/verify returned 200 with user victim@example.com and an accessToken, and GET /api/me with that token returned 200.
- **Owner-observed:** Read-only owner checks of configuration only. Send no requests to the deployed application, and do not deploy anything as part of validation. (1) `npx wrangler deployments list --name meetscript`, then `npx wrangler versions view <active-version-id> --name meetscript` (and any earlier versions of interest): confirm whether the vars include DEV_MAIL_PEEK and whether APP_ORIGIN is http://127.0.0.1:8787. (2) `npx wrangler secret list --name meetscript`: check whether RESEND_API_KEY is present (names only). (3) In the Cloudflare dashboard, check the Worker's Domains & Routes settings to see whether the custom domain meetscript.divineweb.co is attached and whether the workers.dev route is enabled. Also note that the owner's working tree currently holds a default build: .wrangler/deploy/config.json redirects to dist/server/wrangler.json with name=meetscript and DEV_MAIL_PEEK=1. Any wrangler deploy run from the repo root without -c would deploy that build now.

Retained artifacts: `agents/hunt-deploy/artifacts/evidence/check-1.log`, `agents/hunt-deploy/artifacts/evidence/check-2.log`, `agents/verify-devpeek/artifacts/evidence/check-2.log`

## 2. Guest recap read ignores the workspace deletion tombstone, but no shipped code issues guest grants at d8c4c7e

- Fingerprint: `guest-read-ignores-workspace-tombstone:src/server/routes/guest.ts:resolveGuestLink`

Workspace deletion writes a tombstone (workspaces.deleted_at) before any cleanup step. The code says this fences every read and every send, and the deletion DTO labels the 'access' step 'Access blocked for everyone'. The owner meeting read and recap delivery both check the tombstone. GET /api/guest/meetings/:id does not: resolveGuestLink checks only that the grant is live and the meeting row exists. No deletion step revokes meeting_guest_grants.

A recap recipient with a live grant (link token plus verified Bearer, or the signed guest cookie alone) can therefore keep reading the deleted workspace's minutes and transcript until the 'content' step deletes the meeting rows. If 'scheduled' or 'audio' fails, the runner breaks before 'content' and access lasts until the grant expires or the owner resumes deletion.

I reproduced this locally through the real POST /api/workspaces/delete route. However, every grant issuer at this commit (createGuestGrant, and ensureGuestSourceLink via sendDelivery/runRecapDelivery/retryDelivery) is called only from tests. The DELIVERY_QUEUE binding is producer-only, and POST /api/meetings/:id/recaps only enqueues. A deployed user can reach the effect only if grant rows exist through a consumer or worker outside this repository, or through rows already in D1.

**Claimed root cause.** resolveGuestLink (src/server/routes/guest.ts:45-54) and the GET /api/guest/meetings/:id handler load the meeting and its content by grant.ownerId/meetingId and never load the meeting's workspace to check deleted_at, unlike ownedMeeting (src/server/routes/meetings.ts:267-271). The deletion runner's 'access' step is a no-op (src/server/deletion.ts:82) that relies on every reader checking the tombstone, and no step revokes or deletes the workspace's meeting_guest_grants.

### Source trace

1. `entrypoint` — `src/server/routes/guest.ts:124` (GET /api/guest/meetings/:id): An unauthenticated guest route. It accepts a grant token in ?grant= together with a verified Bearer, or a signed guest cookie alone.
2. `propagation` — `src/server/routes/guest.ts:132` (GET /api/guest/meetings/:id): The token is resolved through resolveGuestLink. The only refusals are a missing link and a meeting-id or cookie mismatch.
3. `propagation` — `src/server/routes/guest.ts:49` (resolveGuestLink): findMeeting(grant.ownerId, grant.meetingId) is the only meeting check. The workspace row and its deleted_at are never read.
4. `propagation` — `src/server/routes/guest.ts:150` (guest.read policy): requireCan/can() checks only the grant's email, expiry and revocation (src/policy/can.ts:44-48). There is no lifecycle check.
5. `sink` — `src/server/routes/guest.ts:176` (GET /api/guest/meetings/:id): The minutes and transcript segments of the tombstoned workspace are returned with status 200.

### Verified evidence

- `src/server/routes/meetings.ts:269` — ownedMeeting refuses with the neutral 404 when the meeting's workspace has deletedAt set. This is the fence the guest route omits.
- `src/server/workflows/recap.ts:335` — runRecapDelivery also fences on workspace.deletedAt, so the tombstone is meant to stop every consumer.
- `src/server/deletion.ts:125` — The tombstone is written first. The comment at line 124 says every read and send is refused from that point.
- `src/server/deletion.ts:82` — The 'access' step ('Block access for everyone', line 43) is a no-op. No step touches meeting_guest_grants.
- `src/server/deletion.ts:150` — A failed step breaks the loop, so 'content' (which deletes meetings, line 99) does not run and the meeting rows survive.
- `src/db/guest-grants.ts:81` — resolveGuestGrant checks only revoked_at and expires_at.
- `src/db/workspaces.ts:141` — tombstoneWorkspace sets deleted_at only and does not touch grants.
- `src/server/workflows/recap.ts:146` — The only non-test grant insert is ensureGuestSourceLink, reached from sendDelivery (line 248). sendDelivery is called only by runRecapDelivery and retryDelivery, and neither has a non-test caller at d8c4c7e.
- `src/server/routes/meetings.ts:362` — The owner retry route only enqueues to DELIVERY_QUEUE and relies on an external consumer. wrangler.jsonc declares the queue as producer-only, so no in-repo code issues a grant.

### Exact blockers

- At d8c4c7e, no shipped entry point creates meeting_guest_grants rows. createGuestGrant, runRecapDelivery, sendDelivery and retryDelivery have only test callers, and DELIVERY_QUEUE has no consumer in this repository (wrangler.jsonc lines 35-36, 67-68, 102-103 are producers only). Whether a deployed consumer or another worker issues grants, or whether production D1 already holds live grants for tombstoned workspaces, cannot be observed from source or locally. That fact decides whether any real recipient is affected.

### Resolution plan

- **Bounded local:** Run tests/worker/audit-guest-tombstone.test.ts (artifact agents/verify-guest-tombstone-2/artifacts/evidence/check-1.test.ts) inside tools/sandbox-run.sh. Seed an owner, workspace, meeting, transcript, minutes and a createGuestGrant row. Test A calls tombstoneWorkspace and expects owner GET /api/meetings/:id 404 and guest GET /api/guest/meetings/:id 200, by Bearer+grant and by cookie only. Test B drops recording_chunks in the local D1 so 'audio' fails, then calls POST /api/workspaces/delete (202, job failed, 'access' shown as 'Access blocked for everyone'); the guest read is still 200. After a fix that loads the workspace in resolveGuestLink and returns null when deleted_at IS NOT NULL (and/or revokes grants in the 'access' step), both guest reads must return the neutral 404.
- **Owner-observed:** The owner checks, without changing anything, whether any deployed worker consumes the meetscript-delivery queue or otherwise calls sendDelivery/runRecapDelivery/createGuestGrant. The owner also runs this read-only query on production D1: SELECT COUNT(*) FROM meeting_guest_grants g JOIN workspaces w ON w.id = g.workspace_id AND w.owner_id = g.owner_id WHERE w.deleted_at IS NOT NULL AND g.revoked_at IS NULL AND g.expires_at > <now_ms>. A non-zero count, or a grant-issuing consumer, makes the finding confirmed: a recipient can read minutes and transcripts of a workspace the owner deleted, with medium impact and low likelihood.

Retained artifacts: `agents/hunt-cross/artifacts/evidence/check-1.log`, `agents/hunt-guest-recap/artifacts/evidence/check-1.log`, `agents/hunt-guest-recap/artifacts/evidence/check-1.test.ts`, `agents/verify-guest-tombstone-2/artifacts/evidence/check-1.log`

## 3. Deepgram API key hardcoded in git history reachable from HEAD and all origin branches

- Fingerprint: `legacy/script.py:hardcoded-deepgram-api-key-in-git-history`

Commit f0cedd9 (2025-03-09) added a literal 40-hex Deepgram API key as `DEEPGRAM_API_KEY = "..."` at line 89 of the root-level script.py. The value is redacted here. That file was later renamed to backend/script.py and then to legacy/backend/script.py. Commit f143c8a (2025-03-18) replaced the literal with os.getenv("DEEPGRAM_API_KEY") but did not rewrite history. In HEAD's ancestry, `git log -S` finds the literal added or removed in f0cedd9, 7f2ba98, 099e720 and f143c8a. Commits 25dd025, cc6ca4a, ea5118d and 532b26e are parallel copies that are only reachable from other refs. Every origin branch (main, new_test_branch, vibecoding, codex/cloudflare-rebuild-recovery, docs/cloudflare-rebuild-handoff, rebuild/factory-handoff) contains f0cedd9. The HEAD tree has no copy of the value. Anyone who can read the GitHub repository Vinci-virtuoso/MeetScript, or any clone of it, can recover the key. If the key is still active, they can use it as the owner's Deepgram credential: legacy code sends it as `Authorization: Token <key>` to Deepgram. That would let them spend the owner's quota and use whatever project access the key grants. The current Cloudflare product does not use this code; the exposure comes from repository history.

**Claimed root cause.** A provider credential was committed as a source literal. The later fix (f143c8a) only changed the working tree to read the key from the environment. The repository shows no sign the key was rotated, and history was not rewritten, so the key is still present in commits reachable from HEAD and every remote branch.

### Source trace

1. `entrypoint` — `legacy/backend/script.py:331` (main): Current descendant of the file that held the literal. At HEAD the key comes from os.getenv("DEEPGRAM_API_KEY") or a prompt. The ancestor version f0cedd9:script.py line 89 hardcoded the 40-hex value (redacted), and anyone with read access to the repository history can read it.
2. `sink` — `legacy/backend/realtime_stream.py:138` (run): The legacy code sends the Deepgram key as the bearer header `Authorization: Token {key}` on its connection to Deepgram's /v1/listen endpoint. This shows the value is a provider bearer credential.

### Verified evidence

- `legacy/backend/script.py:331` — Checked with read-only git. `git log --follow` shows the renames script.py -> backend/script.py -> legacy/backend/script.py. f0cedd9:script.py:89 contains the 40-hex literal. `git log -S<key> HEAD` returns f143c8a 099e720 7f2ba98 f0cedd9; `--all` also returns 532b26e ea5118d cc6ca4a 25dd025. `git merge-base --is-ancestor` confirms f0cedd9 and f143c8a are ancestors of HEAD d8c4c7e. `git branch -r --contains f0cedd9` lists all origin branches. `git grep` finds 0 occurrences in the HEAD tree.
- `legacy/backend/realtime_stream.py:138` — websockets.connect(deepgram_url, extra_headers={"Authorization": f"Token {key}"}) shows how the key is used: as a bearer token for the Deepgram API.

### Exact blockers

- Whether the key is still valid cannot be checked without contacting Deepgram's API, which is out of scope. If the key has already been revoked, nothing is affected.
- Whether github.com/Vinci-virtuoso/MeetScript is public, or who else can read it or holds clones or forks, cannot be observed offline.

### Resolution plan

- **Bounded local:** No further local step can decide this. The read-only git checks in agents/verify-legacy-key/artifacts/evidence/check-1.txt already establish that the key is in the history and reachable from HEAD and every origin branch. Do not print or test the value.
- **Owner-observed:** In the Deepgram console, the owner identifies the API key whose value matches f0cedd9:script.py line 89. They check whether it is still active and review its usage logs and billing for unexpected requests since 2025-03-09. Then they revoke or rotate it regardless of the result and confirm whether the GitHub repository is public or has forks. Optionally, purge the value from history (for example with git filter-repo), force-push all branches, and ask GitHub to clear cached views. Rotation is the actual fix; purging history alone does not help once the key has been exposed.

Retained artifacts: none

## 4. Signed-in users can add unlimited chat, conversation, member and organizer-policy rows to the shared D1 database because no route has a per-owner cap or rate limit

- Fingerprint: `src/server/routes:authenticated-create-routes-no-per-owner-row-cap-or-rate-limit`

Any signed-in user can call these routes as often as they like: POST /api/chat/conversations, POST /api/chat, POST /api/workspaces/members (one new email per call) and PATCH /api/agent (one new organizerPolicy email per call). Each accepted call writes rows to the single D1 database that all tenants share. One chat call with a 1000-character question keeps about 1.1 KB of message body in 2 messages rows, plus one chat_citations row for each retrieved source. Nothing in source caps rows per owner or requests per minute on /api/*. The retention purge never touches these tables. Reads return only the newest rows (LIMIT 20 conversations, 100 members), so the extra rows stay stored but are never shown. The result is persistent growth in shared storage and in D1 writes that the operator pays for. If the database reaches its plan size limit, writes would fail for every tenant. Each request is small, so a shared effect needs sustained volume. Whether that volume is possible depends on edge/WAF rate rules and the D1 plan size limit, and neither is in the repository. The local check shows only that no bound exists, not an availability effect.

**Claimed root cause.** The route handlers call createConversation, createMessage, createChatCitation, createWorkspaceMember and createOrganizerPolicy without first checking the owner's row count against a limit. countConversations at src/db/conversations.ts:51 exists, but no code calls it. No /api/* route for signed-in users uses the RATE_LIMITER binding declared in wrangler.jsonc. Only POST /api/client-errors uses it, and authRateLimit is mounted only on the auth code and account-delete routes. The only input bounds are per-field zod length limits.

### Source trace

1. `entrypoint` — `src/server/routes/chat.ts:139` (POST /api/chat): Signed-in caller (requireUser) with any conversation id they own; question is 3..1000 chars (src/schemas/chat.ts:76). The /api/* middleware in src/server/app.ts:65-74 has no rate limiter.
2. `propagation` — `src/server/routes/chat.ts:150` (chatRoutes POST /api/chat): Stores the user question as a messages row without counting the owner's or the conversation's existing messages.
3. `propagation` — `src/server/routes/chat.ts:164` (chatRoutes POST /api/chat): Stores the assistant answer as a second messages row. Lines 172-181 add one chat_citations row for each retrieved source.
4. `propagation` — `src/server/routes/chat.ts:118` (POST /api/chat/conversations): Each call inserts a new conversations row. The only precondition is that a workspace exists (line 115), and countConversations is never consulted.
5. `propagation` — `src/server/routes/workspaces.ts:121` (POST /api/workspaces/members): Each new email inserts a workspace_members row. The only constraint is UNIQUE(workspace_id, email) (migrations/0016_workspaces.sql:28), and the address does not need to be verified (verifiedAt: null).
6. `sink` — `src/db/messages.ts:78` (createMessage): INSERT into the messages table of the single shared D1 database (wrangler.jsonc d1_databases binding DB). No retention purge covers this table.

### Verified evidence

- `src/server/routes/system.ts:20` — RATE_LIMITER is used only by the anonymous POST /api/client-errors route, keyed by CF-Connecting-IP.
- `src/server/app.ts:72` — authRateLimit is mounted only on /auth/code/*, /auth/web/code/* and /auth/account/delete/* (lines 72-74). No /api/* write route has a limiter.
- `wrangler.jsonc:32` — The RATE_LIMITER binding (60 per 60 s) is declared but no route for signed-in users calls it.
- `src/db/conversations.ts:51` — countConversations exists but no route calls it to enforce a cap; grep finds no call site in src.
- `src/server/routes/agent.ts:127` — PATCH /api/agent creates one organizer_policies row for each new organizer email, also with no cap.
- `src/db/retention.ts:82` — The retention pass goes through every workspace but deletes only content tables (recordings, segments, transcripts, minutes). Chat, membership and organizer rows are never aged out.
- `src/schemas/chat.ts:76` — The only bound on chat input is per item: at most 1000 characters per question.

### Exact blockers

- Whether Cloudflare WAF or zone rate-limiting rules limit authenticated POST/PATCH to /api/chat*, /api/workspaces/members or /api/agent on the production zone is deployment configuration that the repository does not contain.
- The production D1 plan's per-database size limit, the storage and row-write billing, and the current database size cannot be observed locally. These decide whether sustained growth by one account reaches a shared write failure or meaningful cost. Do not confirm by filling a database.
- Shared impact needs sustained request volume. Under the resource-exhaustion validation rules, the local fixture shows only that the bound is missing (all creates accepted and rows persisted), not an availability effect.

### Resolution plan

- **Bounded local:** Re-run agents/verify-row-cardinality/artifacts/evidence/check-1.test.ts (copy it to tests/worker/audit-cardinality.test.ts in a fresh work copy) with tools/sandbox-run.sh verify-row-cardinality 300 work -- npx vitest run --project worker tests/worker/audit-cardinality.test.ts. At this commit it shows N=20 of each call all returning 2xx, with conversations=20, messages=40 (22320 body bytes), workspace_members=20 and organizer_policies=20. After a fix (per-owner caps on conversations, messages per window, members per workspace and organizer policies, plus RATE_LIMITER keyed by user.id on /api/* writes), the same test should return 429 or 409 once the configured cap is exceeded, and row counts should stop at the cap.
- **Owner-observed:** The owner checks the Cloudflare dashboard (Security > WAF > Rate limiting rules) for the production zone to see whether any rule limits authenticated POST/PATCH under /api/, and records the limit and how it is keyed. The owner also records the D1 plan's per-database size limit, the current size of the production meetscript database, and the row-write pricing. Do not send load to the live service.

Retained artifacts: `agents/hunt-w3-cardinality/artifacts/evidence/check-1.log`, `agents/verify-row-cardinality/artifacts/evidence/check-1.log`

## Unvalidated candidate (not a lead, not a finding)

`loginbase/kv-read-modify-write-otp-counters` (units `otp-ratelimit`, `account-delete-otp`): hunters claimed that concurrent OTP verify and send requests bypass loginbase's KV read-modify-write counters. Phase 3 validation could not be delegated (provider refusal on four fresh verifiers), so it has no independent disposition and appears only in `coverage-ledger.json` as an unresolved candidate. A future run should validate it with a bounded local concurrency fixture.
