# Findings detail (confirmed medium / high / critical)

Derived from `findings.json` after Phase 5 verification. All reproductions are local, sandboxed, dummy-data checks; none targets a deployment.

## Email-code attempt limit is not enforced in the last 60 s of each code because KV rejects the attempt-counter write (sign-in and account-delete codes)

- Fingerprint: `loginbase/code.js:incrementAttempts-ttl-below-kv-minimum`
- Severity: **medium** (likelihood medium: Unauthenticated, deterministic and needs no race. However, each guess uses per-IP edge quota (10 per minute), sends per email are limited (3 per 10 min), and the window is about 59 s per code. A meaningful success rate against 1e6 codes therefore needs many source IPs over repeated sends. — impact high: A correct guess issues a full session for the target email, taking over that account's meetings, transcripts and minutes. The delete variant can irreversibly delete an account, but only for someone who already holds its access token.)
- Confidence: high — Independently reproduced in local workerd for both the sign-in and delete_account purposes, with a control showing the intended limit outside the window. The source trace was re-read at each cited line. The KV minimum TTL is a documented platform rule that the local runtime enforces.

loginbase 3.1.0 incrementAttempts rewrites the stored code record with expirationTtl set to the code's remaining lifetime (node_modules/loginbase/dist/code.js:28-30). In the last 59 s of the 600 s code TTL, that value is below the Workers KV minimum of 60. kv.put throws, so the verify handler returns 500 before it counts the attempt or burns the code at MAX_ATTEMPTS. readCode does not check issuedAt, so the record stays valid until KV expires it. Every code therefore has a final window of about 60 s where wrong guesses are not limited per code.

The main path is sign-in. An anonymous caller who knows a victim email can trigger a send through POST /auth/web/code/send and then guess the 6-digit code in that window through POST /auth/web/code/verify or /auth/code/verify. A correct guess signs them in as that email, or creates the account if the email is new. The only limit left is the per-IP AUTH_RATE_LIMITER: 10 requests per 60 s per CF-Connecting-IP, and it fails open on binding errors.

The same code.js path also weakens the delete_account step-up code on POST /auth/account/delete. There the attacker must already hold the victim's access token.

In local workerd with dummy users, 8 wrong guesses inside the window all returned 500 and the stored attempts stayed at 0. The real code then returned 200 with an access token for sign-in, and 204 with the account deleted for the delete flow. A control with 300 s left burned the code on the 5th wrong guess.

**Root cause.** incrementAttempts computes remainingTtl = Math.max(1, 600 - elapsedSeconds) and passes it as expirationTtl to kv.put. Workers KV rejects any expirationTtl below 60, so the write throws. Both callers compare the code first and then await incrementAttempts with no error handling (handler.js:99-101, account.js:109-111). The MAX_ATTEMPTS burn is never reached. A failed write leaves the code usable, and readCode (code.js:19-22) does not enforce expiry from issuedAt.

**Intended behavior (invariant).** Every wrong guess is counted durably, and the code is destroyed after 5 wrong guesses at any point in its 600 s lifetime. If the counter write fails, the code should be invalidated rather than left usable.

### Ordered trace

1. `entrypoint` — `src/server/auth/web.ts:96` (POST /auth/web/code/verify): Takes an anonymous body {email, code}, validates it with CodeVerifySchema (6-digit code) and forwards it in-process to loginbase /auth/code/verify
2. `propagation` — `src/server/app.ts:73` (authRateLimit on /auth/web/code/*): The only app-side limit on this path: the per-IP edge limiter, 10 per minute per CF-Connecting-IP. It has no per-email key and fails open on binding errors (rate-limit.ts:12-16)
3. `propagation` — `node_modules/loginbase/dist/handler.js:99` (auth.post('/code/verify') mismatch branch): When stored.code !== code, the handler awaits incrementAttempts (line 100) before the MAX_ATTEMPTS burn (line 101)
4. `propagation` — `node_modules/loginbase/dist/code.js:28` (incrementAttempts): remainingTtl falls to 1..59 in the last minute. kv.put(..., {expirationTtl: remainingTtl}) at line 29 throws 'Expiration TTL must be at least 60', so the request returns 500 with the attempt uncounted and the code not burned
5. `sink` — `node_modules/loginbase/dist/handler.js:132` (auth.post('/code/verify') success path): A later correct guess deletes the code, runs onVerified (find or create the user) and signs an access token plus a refresh session for the target email

### Evidence

- `node_modules/loginbase/dist/code.js:28` — remainingTtl = Math.max(1, CODE_TTL_SECONDS - elapsed) can be 1..59, below the KV minimum TTL of 60
- `node_modules/loginbase/dist/code.js:21` — readCode returns any record that still exists in KV and does not check issuedAt
- `node_modules/loginbase/dist/handler.js:101` — The attempts >= MAX_ATTEMPTS burn runs only if incrementAttempts resolves
- `node_modules/loginbase/dist/account.js:110` — The delete_account flow calls the same incrementAttempts without a guard. The burn at line 111 is skipped on throw, and a correct code then reaches deletion.onDelete (line 121), which runs deleteUserCascade (src/server/auth/login.ts:72)
- `src/server/auth/rate-limit.ts:13` — The edge limiter is keyed per IP only and swallows binding errors (fail-open)
- `wrangler.jsonc:100` — Production AUTH_RATE_LIMITER is set to 10 per 60 s per key

### Principal and affected resource

Anonymous client that knows a dummy victim email (sign-in). For the delete variant: holder of a dummy user's access token who does not see the emailed delete code.

### Conditions and containment

- (authentication_level) Sign-in variant: unauthenticated, needs only the target email. Delete variant: needs the victim's valid access token.
- (timing_dependency) Guesses must land in the final 59 s of a code's 600 s lifetime. The attacker controls this timing by triggering the send. Sends are limited to a 60 s cooldown and 3 per 10 min per email, plus 10 per hour per IP.
- (network_routing) Guess rate inside the window is bounded only by 10 per minute per CF-Connecting-IP. A meaningful success rate against the 1e6 code space needs many source IPs.
- (system_configuration) Relies on the documented Workers KV rule that expirationTtl must be at least 60. Local workerd/Miniflare enforces the same rule ('KV PUT failed: 400 Invalid expiration_ttl of 50').

### Native input / fixture

```
POST /auth/web/code/send {"email":"ttl-victim@example.com"}
```
```
KV fixture: code:ttl-victim@example.com issuedAt set to now-550s (50 s of life left)
```
```
8x POST /auth/web/code/verify {"email":"ttl-victim@example.com","code":"<wrong 6 digits>"} from distinct dummy IPs
```
```
POST /auth/web/code/verify {"email":"ttl-victim@example.com","code":"<real code>"}
```
```
Delete variant: POST /auth/account/delete/code with Bearer token, delete_code:<email> issuedAt set to now-545s, 8x POST /auth/account/delete {"code":"<wrong>"} then the real code
```

### Bounded local instructions

1. Make a scratch work copy and add tests/worker/audit-otp-ttl.test.ts (agents/verify-otp-ttl/artifacts/evidence/check-1.test.ts)
2. Run it through tools/sandbox-run.sh verify-otp-ttl 300 work -- npx vitest run --project worker tests/worker/audit-otp-ttl.test.ts (no network, local Miniflare KV/D1, dummy JWT_SECRET)
3. Case A probes kv.put with TTL 50. B: sign-in code in the last minute. C: control with 300 s left. D: delete_account code in the last minute (the 60 s send cooldown is cleared as a time fixture)

### Observed output

A: kv.put(ttl=50) threw 'KV PUT failed: 400 Invalid expiration_ttl of 50. Expiration TTL must be at least 60.' B: wrong=500 x8, storedAttempts=0, then the real code returned 200 with an access token for ttl-victim@example.com. C (control, 300 s left): wrong=400,400,400,400,429, then the real code returned 400 (burned). D: wrong=500 x8, storedAttempts=0, then the real code returned 204, and /api/me afterwards returned 401 (account deleted).

Retained artifacts: `agents/hunt-otp-crypto-2/artifacts/evidence/check-1.log`, `agents/hunt-otp-crypto-2/artifacts/evidence/check-1.test.ts`, `agents/hunt-w2-acctdel/artifacts/evidence/check-1.log`, `agents/verify-otp-ttl/artifacts/evidence/check-1.log`

### Remediation and regression

Never pass a TTL below 60 to KV, and enforce expiry from the stored issuedAt: clamp expirationTtl to at least 60, and have readCode reject and delete records where Date.now()-issuedAt >= CODE_TTL_SECONDS. Treat a failed counter write as an exhausted code (delete it and return too_many_attempts). Fix this upstream in loginbase or as a patched dependency, since sign_in and delete_account share code.js. As defense in depth, add an app-side per-email verify limit.

`node_modules/loginbase/dist/code.js`:
```
export async function readCode(kv, email, purpose = "sign_in") {
    const raw = await kv.get(codeKey(email, purpose));
    if (!raw) return null;
    const stored = JSON.parse(raw);
    if (Date.now() - stored.issuedAt >= CODE_TTL_SECONDS * 1000) { await kv.delete(codeKey(email, purpose)); return null; }
    return stored;
}
export async function incrementAttempts(kv, email, stored, purpose = "sign_in") {
    stored.attempts += 1;
    const remainingTtl = Math.max(60, CODE_TTL_SECONDS - Math.floor((Date.now() - stored.issuedAt) / 1000));
    try {
        await kv.put(codeKey(email, purpose), JSON.stringify(stored), { expirationTtl: remainingTtl });
    } catch {
        await kv.delete(codeKey(email, purpose));
        return MAX_ATTEMPTS;
    }
    return stored.attempts;
}
```

## Account deletion fails and keeps all user data after common owner actions because OWNED_TABLES misses five tables that reference users(id)

- Fingerprint: `src/db/users.ts:deleteUserCascade:OWNED_TABLES-missing-fk-tables`
- Severity: **medium** (likelihood high: Routine actions trigger it every time: turning on the recap-failure email, changing delivery settings, or deleting a workspace. Once deletion_job_steps rows exist, no route removes them, so the failure is permanent. — impact medium: The account-erasure control fails completely for affected accounts. Owned content, third-party recipient data and refresh sessions are retained against the owner's request. The impact is limited to the owner's own data: no other principal gains access, and the failure is visible as a 500 error.)
- Confidence: high — I reproduced the failure independently in a sandboxed local workerd D1 through the real /auth/account/delete route, with three trigger variants and a passing control. The foreign-key definitions and the omission are visible in source. Production D1 enforces foreign keys by default, as the local runtime did.

deleteUserCascade deletes rows from a hard-coded OWNED_TABLES list, then the sessions rows and the users row, all in one atomic D1 batch. Five tables added later also have owner_id REFERENCES users(id) but are not in the list: agent_prefs, delivery_settings, delivery_suppressions, invitation_approvals and deletion_job_steps. D1 enforces foreign keys, so for any account with a row in one of those tables, the final DELETE FROM users fails and the whole batch rolls back. loginbase then returns 500 {"error":"internal"} and skips deleteAllForUser, so refresh sessions are not revoked either. Ordinary owner actions create these rows: PATCH /api/agent/prefs, PATCH /api/delivery and POST /api/workspaces/delete. After any of them the account can never be erased. The users row, workspaces, agent, owned content, third-party recipient data and refresh sessions all remain. Retrying cannot help, because no route removes deletion_job_steps rows.

**Root cause.** OWNED_TABLES in src/db/users.ts:79-106 was not updated when migrations 0032, 0034, 0035 and 0036 added tables with owner_id REFERENCES users(id). With foreign keys enforced, the batch's DELETE FROM users (src/db/users.ts:113) violates the constraint and the atomic batch (line 114) rolls back every earlier delete.

**Intended behavior (invariant).** Account deletion removes every row carrying the user's owner_id, then the sessions rows and the users row. After that, loginbase revokes all of the user's sessions and returns 204.

### Ordered trace

1. `entrypoint` — `node_modules/loginbase/dist/account.js:93` (POST /auth/account/delete (mounted via login.app, src/server/app.ts:93)): An authenticated owner submits the emailed delete code. Once it is verified, loginbase calls deletion.onDelete at line 121. If that throws, it returns 500 at line 133 and never reaches deleteAllForUser at line 135.
2. `propagation` — `src/server/auth/login.ts:72` (accountDeletion.onDelete): onDelete calls deleteUserCascade(env.DB, userId).
3. `propagation` — `src/db/users.ts:79` (OWNED_TABLES): The list has 27 tables and omits agent_prefs, delivery_settings, delivery_suppressions, invitation_approvals and deletion_job_steps.
4. `sink` — `src/db/users.ts:114` (deleteUserCascade db.batch): The atomic batch ends with DELETE FROM users (line 113). Rows left in the omitted tables trigger SQLITE_CONSTRAINT_FOREIGNKEY, and the whole batch rolls back.

### Evidence

- `migrations/0036_agent_prefs.sql:6` — agent_prefs.owner_id REFERENCES users(id); the table is not in OWNED_TABLES.
- `migrations/0034_delivery_settings.sql:4` — delivery_settings.owner_id REFERENCES users(id); line 16 does the same for delivery_suppressions. Neither table is in OWNED_TABLES.
- `migrations/0035_workspace_controls.sql:9` — deletion_job_steps.owner_id REFERENCES users(id). startOrResumeDeletion writes one row per step (src/server/deletion.ts:134).
- `migrations/0032_inbox_invitation_approvals.sql:26` — invitation_approvals.owner_id REFERENCES users(id). The table is missing from OWNED_TABLES, but the inbox ingest path has no runtime caller at this commit.
- `src/server/routes/agent.ts:160` — PATCH /api/agent/prefs upserts an agent_prefs row for the caller (INSERT at src/db/agent-prefs.ts:65).
- `src/server/routes/delivery.ts:108` — PATCH /api/delivery upserts delivery_settings (line 108) and adds delivery_suppressions (line 115).
- `src/db/users.ts:111` — deleteUserCascade builds its statements only from OWNED_TABLES.
- `node_modules/loginbase/dist/account.js:135` — deleteAllForUser (session revocation) runs only after onDelete succeeds.

### Principal and affected resource

There is no adversary. A normal account owner asks to delete their account, and the erasure control fails permanently. The owner's data, the meeting participants' data and the owner's refresh sessions persist. The client sees a 500 error, not a false success.

### Conditions and containment

- (authentication_level) The account owner is signed in and submits a valid emailed delete code.
- (data_state) The account has at least one row in agent_prefs, delivery_settings, delivery_suppressions or deletion_job_steps. Routine owner actions create these: PATCH /api/agent/prefs, PATCH /api/delivery and POST /api/workspaces/delete. invitation_approvals rows are latent at this commit.
- (system_configuration) D1 enforces foreign keys. Local workerd D1 reported PRAGMA foreign_keys = 1, matching D1's default.

### Native input / fixture

```
PATCH /api/agent/prefs {"recapFailureEmail":true}, then POST /auth/account/delete {"code":"123456"} (dummy delete_code:<email> seeded in local AUTH_KV)
```
```
PATCH /api/delivery {"guestLinkAccess":false}, then POST /auth/account/delete {"code":"123456"}
```
```
POST /api/workspaces/delete {"workspaceName":"<WS name>"}, then POST /auth/account/delete {"code":"123456"}
```

### Bounded local instructions

1. Make a scratch work copy and add tests/worker/audit-verify-account-delete.test.ts (artifact evidence/check-1.test.ts). For each case it onboards a dummy user with findOrCreateUser, createWorkspace and createAgent, inserts a dummy sessions row, and signs an access token with the test JWT_SECRET.
2. Enumerate sqlite_master and PRAGMA foreign_key_list to find tables with owner_id -> users not in OWNED_TABLES, and read PRAGMA foreign_keys.
3. Control: seed delete_code:<email> in local AUTH_KV, POST /auth/account/delete, then check the users, workspaces and sessions rows.
4. Variants: run PATCH /api/agent/prefs, PATCH /api/delivery or POST /api/workspaces/delete first, then the same delete. Also call deleteUserCascade directly to capture the error.
5. Run: tools/sandbox-run.sh verify-account-delete 300 work -- npx vitest run --project worker tests/worker/audit-verify-account-delete.test.ts

### Observed output

Tables missing from OWNED_TABLES: [agent_prefs, deletion_job_steps, delivery_settings, delivery_suppressions, invitation_approvals]; foreign_keys = 1. CONTROL: 204, user row null, 0 workspaces, 0 sessions. PREFS: PATCH 200, then delete 500 {"error":"internal"}, with the user row, 1 workspace and 1 session remaining. Calling deleteUserCascade directly raised D1_ERROR: FOREIGN KEY constraint failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_FOREIGNKEY). DELIVERY: PATCH 200, then delete 500, same rows remaining. WSDEL: 202, then delete 500, same rows remaining.

Retained artifacts: `agents/hunt-workspace/artifacts/evidence/check-1.log`, `agents/verify-account-delete/artifacts/evidence/check-1.log`

### Remediation and regression

Add every owner_id table to OWNED_TABLES. No other foreign keys exist, so they only need to come before the users delete. Add a regression test that enumerates every table with an owner_id -> users foreign key and asserts it is in OWNED_TABLES. The test should also assert that POST /auth/account/delete returns 204 after the prefs, delivery-settings and workspace-deletion writes.

`src/db/users.ts`:
```
export const OWNED_TABLES = [
  "deletion_job_steps",
  "deletion_jobs",
  "invitation_approvals",
  "delivery_suppressions",
  "delivery_settings",
  "agent_prefs",
  "audit_events",
  "delivery_events",
  "recording_chunks",
  "capture_sessions",
  "usage_reservations",
  "chat_citations",
  "messages",
  "conversations",
  "action_items",
  "minutes",
  "transcript_segments",
  "transcripts",
  "inbound_messages",
  "recap_deliveries",
  "recap_versions",
  "meeting_guest_grants",
  "recipient_list_entries",
  "recipient_lists",
  "meeting_grants",
  "meetings",
  "meeting_occurrences",
  "meeting_events",
  "workspace_members",
  "workspaces",
  "organizer_policies",
  "agents",
] as const;
```
