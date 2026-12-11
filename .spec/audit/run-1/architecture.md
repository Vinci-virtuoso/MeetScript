# MeetScript architecture summary (audit run-1, commit d8c4c7e, profile standard)

## 1. Product, principals, protected resources
MeetScript is a personal meeting agent (one agent per user) that will join Google Meet, transcribe, write minutes and email organizer-approved recaps. Live capture is disabled (`CAPTURE_ENABLED="false"` in every env, `wrangler.jsonc:17,50,85`). Principals:
- Anonymous visitor: public pages, `/api/health`, `/healthz`, `POST /api/client-errors`, `GET /api/openapi.json`, all loginbase `/auth/*` and `/auth/web/*` routes, `GET /api/dev/mail` when `DEV_MAIL_PEEK==="1"` (`src/server/routes/dev.ts:11-17`).
- Signed-in user (tenant = `users.id`): Bearer access JWT (HS256, 15 min) via `requireUser` (`src/server/auth/require-user.ts:14-30`); refresh cookie `MeetScript_session` (HttpOnly, Secure, Lax, Path=/auth/web, 30 d; `src/server/auth/web.ts:52-60`). Owns meetings, transcripts, minutes, actions, inbox, chat, deliveries via `owner_id` SQL scoping.
- Workspace owner / member: owner writes; a member is any non-revoked `workspace_members` row whose email equals the caller's email (`src/db/workspace-members.ts:157-163`, `src/server/workspaces.ts:46-69`), read-only settings/members/privacy.
- Recap guest: 256-bit grant token (SHA-256 stored) + matching email (Bearer user or signed guest cookie) → read one meeting's minutes and transcript (`src/server/routes/guest.ts:124-177`, `src/policy/can.ts:44-48`).
- Invitation sender (email/ICS organizer): parsed by `src/lib/invitation-parse.ts`; no runtime ingress is wired yet (`ingestInvitation` has no route caller).
- Cron / queue / Workers AI: `scheduled()` exists (`src/server/cron.ts:33-37`) but is not wired into the Astro entry; queue is producer-only; `AI` binding absent so chat uses a fixture answer.
Protected resources: transcripts, minutes, recordings metadata, recipient emails, sessions, guest grants, the shared `JWT_SECRET`, operator email/AI spend.

## 2. Comparable baseline
loginbase 3.1.0 (OTP, refresh rotation with reuse detection, GitHub OAuth) supplies auth semantics; `docs/cloudflare-rebuild/platform-kit/**` is the upstream reference for server/auth/email code. Stateless short-lived JWTs that survive logout until expiry are an accepted trade-off in that baseline.

## 3. Stack and execution limits
TypeScript; Astro 7 SSR on `@astrojs/cloudflare` 14, Hono 4.13 mounted first (`src/fetch.ts:12-28`), React 19 islands, D1, KV `AUTH_KV`, rate limiters, queue producer, Analytics Engine. Envs: top-level local (DEV_MAIL_PEEK=1, APP_ORIGIN 127.0.0.1, same D1/KV ids as production), `env.preview`, `env.production` (no DEV_MAIL_PEEK). Offline checks: `vitest --project worker` (workerd/Miniflare, local D1, dummy `JWT_SECRET`) and `--project unit` run inside `tools/sandbox-run.sh` from a scratch work copy (`tools/make-workcopy.sh`). Not reproducible: OAuth provider endpoints, Mailysend, Workers AI, queues consumers, cron wiring, Cloudflare edge/WAF.

## 4. Entry surfaces and key paths
- Hono middleware (`src/server/app.ts:47-100`): request headers/CSP, CORS allowlist, `originCheck` on mutating `/api/*` and `/auth/*` (missing Origin allowed except `/auth/web/*`), `authRateLimit` on code routes (fails open), 404 catch-alls.
- Auth: `/auth/web/code/*`, refresh/logout/revoke, GitHub start/done (otc exchange), Google OIDC start/done (`src/server/auth/google.ts`), raw loginbase `/auth/*`, account delete.
- Owner APIs: `/api/meetings*`, `/api/actions*`, `/api/inbox*`, `/api/scheduled*`, `/api/chat*`, `/api/delivery`, `/api/agent*`, `/api/onboarding`, `/api/home`, `/api/usage`, `/api/me*`, `/api/workspaces*`.
- Guest: `/api/guest/meetings/:id?grant=` sets a guest cookie on GET.
- Latent pipelines: invitation parse → inbox approve (ATTENDEEs become recap recipients, `src/server/routes/inbox.ts:204-219`) → recap delivery (`src/server/workflows/recap.ts`) with HMAC(JWT_SECRET) guest-link tokens.
- Chat: owner-scoped LIKE retrieval over transcript segments → prompt → stored answer (`src/server/chat.ts`, `src/server/routes/chat.ts`).
- Lifecycle: workspace deletion steps (`src/server/deletion.ts`), account deletion cascade (`src/db/users.ts:79-115`), retention purge.
- Client: Astro pages read `next`, `email`, etc.; `safeNext` (`src/server/auth/google.ts:69-71`, `src/components/SignIn.tsx`) gates redirects.

## 5. Trust boundaries and strongest controls
- Session: JWT signature+expiry+user existence; no per-request session revocation check.
- CSRF: Origin allowlist + SameSite=Lax + Bearer-in-memory access token.
- Tenant isolation: owner-scoped SQL in `src/db/*.ts`; `requireCan` 404s.
- Workspace: owner-id check on writes; email-match membership on reads.
- Guest: token hash + email binding + expiry/revocation check.
- Dev surfaces: runtime var `DEV_MAIL_PEEK` only.
- Join/capture: `CAPTURE_ENABLED` + consent version.

## 6. Starting paths
`src/server/**`, `src/db/**`, `src/policy/**`, `src/lib/invitation-parse.ts`, `src/email/**`, `src/pages/**`, `src/components/**`, `migrations/**`, `wrangler.jsonc`, `astro.config.mjs`, `scripts/**`, `package.json`, `package-lock.json`, `legacy/**` (historical, not built).

## 7. Prior coverage
No prior runs (no sibling `run-*` directories). All units are seeded `prior_status: "none"`; no exclusions.

## 8. Companion selection
Selected: WEB-PROTOCOL-AND-AUTH (cookies, JWT, OAuth/OIDC, CSRF, account linking), CLIENT-SIDE (SPA redirects, rendering, framing, CORS), DATA-ISOLATION-AND-LIFECYCLE (owner-scoped D1, membership, deletion/retention, guest grants), RESOURCE-EXHAUSTION-AND-AVAILABILITY (unauthenticated endpoints, unbounded parser, no chat limits), CLOUD-AND-DEPLOYMENT (wrangler env precedence, dev vars, shared resource ids), AI-AND-LLM (transcript-to-prompt chat), PROTOCOLS-RPC-AND-MESSAGING (email/ICS ingest, queue delivery idempotency), SUPPLY-CHAIN-AND-RELEASE (lockfile, build scripts, deploy script). Excluded: MEMORY-SAFETY-AND-BINARY (no native/unsafe code in scope), DESKTOP-MOBILE-AND-LOCAL-IPC (no desktop/mobile/IPC surface).
