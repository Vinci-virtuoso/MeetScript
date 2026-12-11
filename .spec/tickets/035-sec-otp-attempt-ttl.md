---
id: 035
title: Count every wrong email code in the last minute of the code lifetime
status: doing
finding: loginbase/code.js:incrementAttempts-ttl-below-kv-minimum
deps: []
verify: "npx vitest run --project worker tests/worker/sec-otp-attempt-ttl.test.ts"
budget: 8
scope_out: [".spec/design/*", ".lavish/design.html", "src/styles/tokens.css", "public/tokens.css", "migrations/*", "src/schemas/*", "src/server/routes/*", "wrangler.jsonc"]
realizes: [FR-AUTH-2, NFR-6]
screens: []
---
# 035 - Count every wrong email code in the last minute of the code lifetime

## Context
Security audit run-1 (`.spec/audit/run-1/`, `FINDINGS-DETAIL.md`) confirmed this finding:

- Title: Email-code attempt limit is not enforced in the last 60 s of each code because KV rejects the attempt-counter write (sign-in and account-delete codes).
- Severity: medium (likelihood medium, impact high). Confidence: high.
- Fingerprint: `loginbase/code.js:incrementAttempts-ttl-below-kv-minimum`

Trace:
1. `src/server/auth/web.ts:96` - `POST /auth/web/code/verify` forwards `{ email, code }` to loginbase `/auth/code/verify`.
2. `src/server/app.ts:73` - the only app-side limit is `authRateLimit` (10 a minute per IP, fails open, `src/server/auth/rate-limit.ts:13`).
3. `node_modules/loginbase/dist/handler.js:99-101` - on a wrong code the handler awaits `incrementAttempts` before the `MAX_ATTEMPTS` burn, with no error handling. `node_modules/loginbase/dist/account.js:109-111` does the same for the `delete_account` code.
4. `node_modules/loginbase/dist/code.js:28-30` - `incrementAttempts` passes `expirationTtl = max(1, 600 - elapsed)` to `kv.put`. Workers KV rejects a TTL below 60, so in the last 59 s the put throws, the request returns 500, the attempt is not counted and the code is not burned.
5. `node_modules/loginbase/dist/code.js:19-22` - `readCode` does not check `issuedAt`, so the code stays valid until KV expires it.
6. `node_modules/loginbase/dist/handler.js:132` - a later correct guess signs in as the target email.

Local reproduction (audit): 8 wrong guesses in the final window returned 500 each with stored attempts 0; the real code then returned 200 with an access token. The delete variant returned 204 and deleted the account. A control with 300 s left burned the code on the 5th wrong guess.

This breaks FR-AUTH-2 ("the fifth wrong code" gives the too-many-attempts state) and NFR-6. The account `onDelete` path (`src/server/auth/login.ts:72`) is reached through the same code module.

## Acceptance criteria (Gherkin)
- **Given** a sign-in code with 50 s of life left (`issuedAt` set to now minus 550 s in `AUTH_KV`) **when** a client posts 5 wrong codes to `POST /auth/web/code/verify` **then** no answer is 500, the stored attempts reach 5 or the code is deleted, and the real code then fails with a non-200 answer.
- **Given** a `delete_account` code with 50 s of life left **when** a signed-in client posts 5 wrong codes to `POST /auth/account/delete` **then** no answer is 500, and the real code then fails and the `users` row remains.
- **Given** a sign-in code record in `AUTH_KV` whose `issuedAt` is 600 s or more in the past **when** a client posts the real code **then** the answer is not 200 and no access token is issued.
- **Given** a code with 50 s of life left **when** the auth layer writes the attempt counter **then** the `expirationTtl` passed to `AUTH_KV.put` is 60 or more.
- **Given** the attempt-counter write fails **when** a client posts a wrong code **then** the code is deleted, so the real code no longer signs in.
- **Given** a code with 300 s of life left **when** a client posts 4 wrong codes and then the real code **then** the answer is 200 with an access token (the normal path still works).

## Build scope
Use the confirmed audit result; no further vulnerability reproduction is requested. Implement the defensive fix and test the intended expiry, storage and lockout invariants with disposable local fixtures. Do not replay the audit demonstration, generate exploit scripts, or contact deployed services.

## Implementation notes
- Do not edit `node_modules/loginbase` in place: it is not in git and the next install drops the change.
- Smallest fix inside the repo: `src/server/auth/login.ts` passes `env.AUTH_KV` as `kv` to loginbase. Pass a thin wrapper instead (for example `src/server/auth/code-kv.ts`) that changes only the `code:` and `delete_code:` keys:
  - `put`: clamp `expirationTtl` to at least 60. If the put throws for a record with `attempts > 0`, delete the key, then rethrow.
  - `get`: parse the record. If `Date.now() - issuedAt >= 600 * 1000`, delete the key and return `null`.
  - Pass every other key and method through unchanged.
- The audit remediation also asks for the same change upstream in loginbase (`code.js`: clamp to 60, `readCode` expiry from `issuedAt`, a failed counter write returns `MAX_ATTEMPTS`). When a fixed loginbase release exists, pin it and remove the wrapper. That upgrade is a separate change.
- An app-side per-email verify limit is defense in depth from the remediation. It is not needed to close this finding; do not change the frozen auth routes for it.
- The regression test seeds `AUTH_KV` records directly with an old `issuedAt` (as in the audit test `agents/verify-otp-ttl/artifacts/evidence/check-1.test.ts`). It fails on the code today and passes after the fix.

## Evidence
- `tests/worker/sec-otp-attempt-ttl.test.ts`
