# MeetScript security audit — architecture summary (run-3, scoped post-fix re-audit)

## 1. Product and principals

MeetScript is a personal meeting agent: a signed-in owner joins a meeting, the agent captures audio, produces minutes/receipts, and sends recaps to approved recipients; guests can read a recap via a signed link. The owner is the trusted principal; lower-trust principals are anonymous visitors, unauthenticated callers to `/auth/*`, authenticated owners acting on their own rows, and (latent) guests holding a signed recap link. Ordinary trust-sensitive actions: email-code sign-in, GitHub/Google OAuth login, account deletion, meeting deletion, workspace deletion, guest recap read, and authenticated create routes.

## 2. Scope of this run

This is a **scoped post-fix re-audit** (defensive source review only). It (a) reviews fix tickets 035 and 036 against their mitigations, (b) inspects their regression tests and the recorded build results, and (c) reassesses every prior run-1 finding (6 confirmed, 4 needs_validation, 1 unvalidated candidate, 3 rejected). No exploit development, no attack-probe replay, no target-code execution, and no live-service contact. Anything not establishable by source inspection stays `needs_validation`.

## 3. Source state and prior-run comparison

- Reviewed commit `45cbd6a008b9700d63f65ddaa5b120b3989d6c7e` (clean worktree), on top of run-1's commit `d8c4c7e`.
- `git diff d8c4c7e..HEAD` shows the only security-relevant changes are the two fixes:
  - Ticket 035: new `src/server/auth/code-kv.ts`, edit `src/server/auth/login.ts` (wraps `AUTH_KV`), test `tests/worker/sec-otp-attempt-ttl.test.ts`.
  - Ticket 036: edit `src/db/users.ts` (`OWNED_TABLES` +5), test `tests/worker/sec-account-delete-fk.test.ts`.
- Ticket 037 changed only `src/components/motion/typewriter.ts` and two e2e landing specs (UI animation) — not security relevant.
- All other prior-finding source paths are byte-identical to run-1, so those records are carried same-source (confirmed) or carried needs_validation.

## 4. Tech stack, deployment, and offline limits

TypeScript Worker on Cloudflare (Hono on `loginbase` 3.1.0 auth), D1 SQLite, KV, Astro/React frontend. Build/test: `npx vitest run --project worker`, `npm run typecheck`, `npm run build`. This run did not execute them; the factory build logs record that both new regression suites passed (035: 6/6 plus affected auth suites 37 passed, tsc clean; 036: 5/5 plus affected suites 76 passed) and the factory state is `built` (`all tickets done`).

## 5. Entry surfaces and the important paths in scope

- `/auth/web/code/*` and loginbase `/auth/code/*` → loginbase `code.js` (`storeCode`, `readCode`, `incrementAttempts`) → `AUTH_KV` through the new `createCodeKv` wrapper.
- `/auth/account/delete` → loginbase `account.js` → `src/server/auth/login.ts` `onDelete` → `src/db/users.ts` `deleteUserCascade`.
- `/auth/web/github/start|done` → loginbase `github.js` (state + one-time code).
- `/auth/web/google/*` and `src/components/SignIn.tsx` `safeNext`.
- `/api/meetings/:id` DELETE → `src/db/meetings.ts` `deleteMeeting`.
- `/api/guest/meetings/:id` → `src/policy/can.ts` `guest.read`.
- `/api/chat*`, `/api/workspaces/members`, `/api/onboarding` authenticated create routes.
- `/api/dev/mail` behind `DEV_MAIL_PEEK`.
- `legacy/backend/script.py` (historical, not built).

## 6. Trust boundaries and the strongest source-visible controls

- Owner isolation: owner-scoped D1 repositories return 404 on foreign rows (`requireUser` + `ownedX` helpers).
- Auth: loginbase email OTP + OAuth; Google OIDC flow has `__Host-` flow cookie, PKCE, nonce, constant-time state check.
- Origin/CSRF: `src/server/middleware/origin.ts` originCheck on mutating routes.
- Secrets/config: `wrangler.jsonc` envs, `DEV_MAIL_PEEK`, `CAPTURE_ENABLED=false`.
- The two fixes are the new controls under review: `createCodeKv` (TTL clamp ≥60, issuedAt expiry, delete-on-failed-counter-write) and `OWNED_TABLES` (complete owner_id cascade).

## 7. Repository-relative starting paths

`src/server/auth/code-kv.ts`, `src/server/auth/login.ts`, `src/db/users.ts`, `src/server/auth/web.ts`, `src/server/auth/google.ts`, `src/components/SignIn.tsx`, `src/db/meetings.ts`, `src/server/routes/meetings.ts`, `src/server/routes/guest.ts`, `src/policy/can.ts`, `src/server/routes/chat.ts`, `src/server/routes/dev.ts`, `wrangler.jsonc`, `node_modules/loginbase/dist/`, `legacy/backend/`.

## 8. Prior coverage gaps carried into this run

- The two fixed findings are `prior_confirmed_changed_source` revalidation units (must be re-hunted, not excluded).
- The unvalidated candidate `loginbase/kv-read-modify-write-otp-counters` becomes a `prior_needs_validation` unit (the 035 fix did not make the loginbase counter read-modify-write atomic; the ticket explicitly scoped out an app-side per-email limit).
- The four unchanged confirmed and four unchanged needs_validation records are carried same-source and sent through the current Phase 3/Phase 5 verification path.
- The three unchanged rejected records remain rejected (documented in the report, not re-seeded as units).

## 9. Companion selection

Selected: WEB-PROTOCOL-AND-AUTH (OAuth binding, session invalidation), CLIENT-SIDE (navigation confusion), DATA-ISOLATION-AND-LIFECYCLE (soft-delete/tombstone), RESOURCE-EXHAUSTION-AND-AVAILABILITY (cardinality), CLOUD-AND-DEPLOYMENT (env precedence drift), SUPPLY-CHAIN-AND-RELEASE (git-history secret). Excluded: MEMORY-SAFETY (no native code), DESKTOP-MOBILE-IPC (no such surface), AI-AND-LLM and PROTOCOLS-RPC-AND-MESSAGING (not in post-fix scope).
