---
type: architecture
project: MeetScript
created: 2026-12-09
updated: 2026-12-09
status: draft
inputs: [ "prd.md", "[[vision]]", "platform.md", "design/DESIGN.md", "design/EXPERIENCE.md", "research.md", "handoff.md" ]
tokens_path: src/styles/tokens.css
---
# Architecture - MeetScript

> Derived from the PRD, the vision, the platform skills and the binding handoff. It changes only when they change. The platform skills decide everything their rows in section 2 name; this file adds only the product's deltas. Live capture stays off (`CAPTURE_ENABLED=false`); the capture and AI lanes are designed for G0, not claimed as working.

## 1. System overview

Four deployable units, the smallest number the NFRs allow: the **web Worker** (Astro pages, Hono API, auth, email, Durable Objects, queue producers), the **inbound Email Worker** (the agent inbox), the **capture Container** (Chromium + virtual audio + FFmpeg, gated by G0) and the **cloud services** (D1, R2, KV, Queues, Workflows, Workers AI, Vectorize, Analytics Engine). The platform stack fixes the web Worker; the product adds the personal-agent data model and the capture/processing/delivery lane.

```mermaid
flowchart TD
  V[Visitor or user] --> W[Web Worker: Astro + Hono + React islands]
  V --> E[Email Worker: agent inbox]
  E --> D1[(D1: agents, events, meetings, minutes, deliveries)]
  E --> R2[(R2: retained invitation payloads)]
  W --> D1
  W --> KV[(KV AUTH_KV: auth counters)]
  W --> R2[(R2 RECORDINGS: audio chunks, manifests, exports)]
  W --> AE[(Analytics Engine EVENTS)]
  W --> SDO[MeetingSession DO: capture coordination]
  W --> UDO[WorkspaceUsage DO: quota]
  W --> CDO[Scheduler DO: next-occurrence alarm]
  SDO --> CTR[Cloudflare Container: capture runner]
  CTR --> R2
  W --> Q1[(Queue CAPTURE_QUEUE)]
  W --> Q2[(Queue DELIVERY_QUEUE)]
  W --> WF[Workflows: RECAP_WORKFLOW, INDEX_WORKFLOW]
  Q1 --> AI[Workers AI: STT and generation]
  WF --> AI
  Q2 --> M[Email seam: Mailysend / Resend / dev]
  WF --> VX[(Vectorize MEETING_VECTORS)]
  AI --> VX
  E -- "Cloudflare Email Routing" --> V
```

Decisions:

- **One web Worker, not many.** Chosen: the scaffold's single Worker carries pages, API, auth, email, the three Durable Objects and the queue producers; the inbound email handler is a second entrypoint in the same repo sharing D1/R2. Rejected: a separate jobs service, because the platform stack already puts Hono in front of everything and one Worker keeps the request log line, the origin check and the error envelope in one place.
- **D1 is the source of truth; Durable Objects coordinate, they do not store the ledger.** Chosen: relational rows for events, meetings, minutes and deliveries; DOs only for per-entity hot state (capture lifecycle, quota counts, the next alarm). Rejected: DOs as the primary store, because joins, indexes and migrations are what the db skill fixes and the handoff's schema is relational.
- **Capture runs in a Cloudflare Container under a Durable Object; G0 gates it.** Chosen: the handoff forbids managed capture and VM fallback, so the design is Containers + DO with `CAPTURE_ENABLED=false` until G0 passes. Rejected: any hosted browser service or VM, by the handoff.
- **Processing and delivery are async (Queues + Workflows), never in a request.** Chosen: transcription, minutes and recap render are long-running and must survive Worker restarts. Rejected: a synchronous request, which would exceed the Worker CPU budget and time out.
- **The landing is prerendered and poster-first.** Chosen by the motion skill: static HTML, the poster `<img>` as LCP, three.js lazy. Rejected: an SSR landing (no HTML for the budget check and a slower LCP).

## 2. Stack

Platform concerns (the skill decided; only deltas are listed):

| Concern | Skill | Product deltas |
|---|---|---|
| scaffold | platform/scaffold/SKILL.md version 1 | Worker name `meetscript` / `meetscript-preview`; Analytics Engine dataset `meetscript_events`; `tokens_path` `src/styles/tokens.css`; the email seam replaces the dev transport |
| db | platform/db/SKILL.md version 1 | migrations `0001` users, `0002`-`0004` loginbase, `0005`-`0013` eventbase, then `0014`-`0030` product tables (section 4) |
| api | platform/api/SKILL.md version 1 | product resources `/api/agent`, `/api/home`, `/api/meetings`, `/api/chat`, `/api/actions`, `/api/inbox`, `/api/scheduled`, `/api/delivery`, `/api/workspaces`, `/api/usage`, `/api/guest/*` in `ROUTES` |
| auth | platform/auth/SKILL.md version 3 | GitHub and Google keys stay unset (buttons hidden); `EMAIL_FROM` `MeetScript <noreply@mail.divineweb.co>` on the Mailysend sending domain |
| authz | platform/authz/SKILL.md version 1 | actions `agent.read`, `agent.write`, `workspace.read`, `workspace.write`, `meeting.read`, `meeting.write`, `meeting.delete`, `action.write`, `chat.ask`, `inbox.write`, `schedule.write`, `delivery.read`, `delivery.write`, `guest.read` |
| frontend | platform/frontend/SKILL.md version 1 | product components in `src/components/`; no `input-otp` (one six-digit `<input>`) |
| app-shell | platform/app-shell/SKILL.md version 1 | `PAGES` carries the product routes of section 8b; landing copy is the mockup's; no pricing teaser (payments not selected) |
| motion | platform/motion/SKILL.md version 1 | the hero scene is the typewriter from `.lavish/prototype-src/`; `three@0.186.1`, `gsap@3.15.0`, `remotion@4.0.549`, `@remotion/player@4.0.549`, `react` and `react-dom` `19.2.0`; no Lenis (design deviation: native scroll) |
| email | platform/email/SKILL.md version 1 | messages: the sign-in code, the recap, the owner's failure notification |
| deploy | platform/deploy/SKILL.md version 1 | HTTP checks `/healthz`, `/`, `/api/openapi.json`; `REQUIRED_SECRETS` the union of the selected skills' `secrets:` |

Product additions (pinned when installed):

| Need | Choice | Version |
|---|---|---|
| Calendar/invitation parsing (deterministic, RFC 5545/5546) | `ical.js` (review license before pinning) | pin at install |
| Email MIME parsing | `postal-mime` | pin at install |
| Vector search | Cloudflare Vectorize `MEETING_VECTORS` | dimension pinned after model validation |
| Transcription and generation | Workers AI `AI` binding (Whisper for STT, a text model for minutes/chat), through AI Gateway | model ids pinned after real-input validation |
| Capture runner | Cloudflare Container (Chromium + virtual audio + FFmpeg), image digest recorded at G0 | gated by `CAPTURE_ENABLED` |

**All infrastructure is on Cloudflare.** Map of needs to primitives:

| Need | Primitive | Why (rejected) |
|---|---|---|
| Pages, API, auth, email, DOs, queue producers | Workers (one Worker per env) | global, stateless (rejected: Pages Functions — the skills fix Workers) |
| Relational source of truth | D1 `DB` | events, meetings, minutes and deliveries are relational (rejected: Durable Objects as the ledger) |
| Auth counters and codes | KV `AUTH_KV` | short-lived, TTL fits (rejected: D1) |
| Audio, manifests, exports, raw mail payloads | R2 `RECORDINGS` | private large objects (rejected: D1, which is not for blobs) |
| Per-meeting capture state | Durable Object `MEETING_SESSION` | one hot state machine per meeting (rejected: D1 write races) |
| Per-workspace quota | Durable Object `WORKSPACE_USAGE` | atomic reservation counters (rejected: D1 under burst) |
| Per-agent scheduling alarm | Durable Object `SCHEDULER` | one durable alarm per agent (rejected: in-memory timers) |
| Long-running processing | Queues `CAPTURE_QUEUE`, `DELIVERY_QUEUE`; Workflows `RECAP_WORKFLOW`, `INDEX_WORKFLOW` | survive restarts, bounded retries (rejected: request-time work) |
| Transcription and generation | Workers AI `AI` + AI Gateway | Cloudflare-only AI (rejected: external model APIs) |
| Cited retrieval | Vectorize `MEETING_VECTORS` | embeddings reauthorized against D1 (rejected: full-table scan) |
| Login funnel and product events | Analytics Engine `EVENTS` | eventbase writes (scaffold binding) |
| Rate limits | Rate Limiting `RATE_LIMITER`, `AUTH_RATE_LIMITER` | skills fix them |
| Inbound mail | Cloudflare Email Routing + a second Worker entrypoint | the agent inbox (rejected: IMAP/self-hosted mail) |
| Missed-alarm reconciliation | Cron Trigger `*/5 * * * *` | discovers missed wakes (rejected: relying on alarms alone) |

`wrangler.jsonc` bindings (top level local; `env.preview` and `env.production` repeat every non-inheritable key):

| Binding | Kind | Value |
|---|---|---|
| `DB` | d1_databases | `meetscript` / `meetscript-preview` |
| `AUTH_KV` | kv_namespaces | `meetscript-auth` / `meetscript-preview-auth` |
| `EVENTS` | analytics_engine_datasets | `meetscript_events` |
| `RATE_LIMITER` | ratelimits | 60 a minute |
| `AUTH_RATE_LIMITER` | ratelimits | 10 a minute |
| `RECORDINGS` | r2_buckets | `meetscript-recordings` / `meetscript-preview-recordings` |
| `MEETING_SESSION`, `WORKSPACE_USAGE`, `SCHEDULER` | durable_objects | `MeetingSession`, `WorkspaceUsage`, `Scheduler` (migrations tag v1) |
| `CAPTURE_QUEUE`, `DELIVERY_QUEUE` | queues | `meetscript-capture`, `meetscript-delivery` |
| `RECAP_WORKFLOW`, `INDEX_WORKFLOW` | workflows | bound in `src/server/workflows/` |
| `MEETING_VECTORS` | vector_indexes | `meetscript-vectors` (dimension from the pinned model) |
| `AI` | ai | Workers AI binding |
| `MAILYSEND` | services | `sei-mailysend` (preview and production only) |
| vars | `APP_ORIGIN` (`https://meetscript.divineweb.co`, preview `-preview`), `EMAIL_FROM`, `MAILYSEND_API_URL`, `CAPTURE_ENABLED` `"false"`, `CONSENT_VERSION`, `DEV_MAIL_PEEK` (top level only) |
| triggers | `crons: ["*/5 * * * *"]` |
| secrets | `JWT_SECRET`, `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `MAILYSEND_API_KEY`; optional `RESEND_API_KEY` |

Limits designed within: Worker CPU 30 s paid per request, and every API route does one to six D1 statements and at most one outside call with a 10 s timeout; long work runs in Queues/Workflows, never in a request. D1 10 GB a database (NFR-4 stays under 4 GB at 100x). Durable Object storage per instance stays small (state, not audio); audio lives in R2. The Container lane is gated by `CAPTURE_ENABLED=false` and is never reached in milestone 1.

Services outside Cloudflare: Mailysend and Resend are approved external services. No other outside service exists; the inbox is Cloudflare Email Routing.

## 3. Boundaries and contracts

| Module | Responsibility | Public interface | Data it owns |
|---|---|---|---|
| `src/pages/` | Astro routes and prerendered landing; no business logic | page components | none |
| `src/layouts/` | `Base.astro`, `App.astro`, the shared shell | layout props | none |
| `src/site.ts` | the `SITE` and `PAGES` registry | `SITE`, `PAGES` | none |
| `src/components/` | product islands and the component map | each component's props | none |
| `src/components/ui/` | the shadcn primitives (frontend skill) | `button`, `input`, `field`, `card`, ... | none |
| `src/components/shell/` | `Nav.astro`, `Footer.astro`, `ThemeSwitch.tsx` | shell components | none |
| `src/server/routes/` | one Hono module per resource; no SQL | route modules | none |
| `src/server/auth/` | loginbase web layer, Google, `requireUser()` | auth routes | the session (loginbase) |
| `src/server/workflows/` | the capture and delivery workflows | workflow handlers | none (state in D1/R2) |
| `src/server/coordinator/` | capture DO, quota DO, scheduler DO | DO classes | per-entity hot state |
| `src/email/` | the email seam | `createEmailProvider(env)` | mail transport choice |
| `src/db/` | the only place with SQL; one module per table | repository functions | D1 rows |
| `src/schemas/` | zod schemas shared by server and browser | schema exports | none |
| `src/lib/` | `apiFetch`, `auth-client`, `motion`, `format`, `report-error` | client helpers | page-memory token |

**Frozen external API (a change needs a decision).** The platform routes are the skills' contracts: `/auth/web/code/send`, `/auth/web/code/verify`, `/auth/web/refresh`, `/auth/web/logout`, `/auth/web/logout-all`, `/auth/web/github/*`, `/auth/web/google/*`, `GET /api/me`, `GET /api/me/sessions`, `POST /api/client-errors`, `GET /api/openapi.json`, `GET /healthz`, `/sitemap.xml`, `/robots.txt`, `/og.png`. The product freezes these routes (each in the `ROUTES` registry with zod schemas):

| Route | Method | Request | Success | Errors | Consumed by |
|---|---|---|---|---|---|
| `/api/agent` | GET/PATCH | `{}` / `{ displayName?, organizerPolicy? }` | `{ agent }` | 401, 404 | S-11, S-18 |
| `/api/onboarding` | POST | `{ workspaceName, consentVersion }` | `{ agent, workspace }` | 400, 409 | S-12 |
| `/api/home` | GET | `{}` | `{ continueCard, recentMeetings, openActions, nextOccurrence, usage }` | 401 | S-10 |
| `/api/meetings` | GET | `?q=&status=&access=&cursor=` | `{ rows, nextCursor, count }` | 400, 401 | S-13 |
| `/api/meetings` | POST | `{ url, title?, timezone, visibility, durationMinutes, when: "now"\|"scheduled", startsAt?, recipients[], consent, consentVersion }` | `{ meeting }` or 503 `capture_unavailable` | 400, 409, 429 | S-15 |
| `/api/meetings/:id` | GET | `{}` | `{ meeting, minutes, status }` | 401, 404 | S-14 |
| `/api/meetings/:id/transcript` | GET | `?version=&segment=` | `{ transcript, segments }` | 401, 404 | S-14 |
| `/api/meetings/:id/recaps` | GET/POST | `{}` / `{ resend: true }` | `{ deliveries }` | 401, 404, 409 | S-14 recap |
| `/api/actions` | GET/PATCH | `?status=&owner=&cursor=` / `{ id, title, ownerId, dueDate, status, revision }` | `{ rows, nextCursor }` / `{ action }` | 400, 401, 409 | S-17 |
| `/api/chat/conversations` | GET/POST | `{}` / `{ scope }` | `{ conversations }` / `{ conversation }` | 401 | S-16 |
| `/api/chat` | POST | `{ conversationId, question }` | streaming `{ delta, sources }` | 400, 401, 409 | S-16 |
| `/api/inbox` | GET | `?cursor=` | `{ rows, nextCursor }` | 401 | S-19 |
| `/api/inbox/:id/approve` | POST | `{ workspaceId, recipientListRevision }` | `{ invitation, occurrence }` | 400, 401, 404, 409 | S-19 |
| `/api/scheduled` | GET | `?from=&to=&cursor=` | `{ rows, nextCursor }` | 401 | S-20 |
| `/api/scheduled/:id/cancel` | POST | `{}` | 204 | 401, 404, 409 | S-20 |
| `/api/delivery` | GET/PATCH | `{}` / `{ senderPolicy?, guestLinkAccess }` | `{ policy, history }` | 401 | S-25 |
| `/api/workspaces` | GET/PATCH | `{}` / `{ name? }` | `{ workspace }` | 401, 403 | S-21 |
| `/api/workspaces/members` | GET/POST | `{}` / `{ email, role }` | `{ members }` | 400, 401, 403, 409 | S-22 |
| `/api/workspaces/privacy` | GET/PATCH | `{}` / `{ audioDays, contentDays, disclosureVersion }` | `{ privacy }` | 401, 403 | S-23 |
| `/api/workspaces/delete` | POST | `{ workspaceName }` | 202 `{ deletionJob }` | 401, 403, 409 | S-23 |
| `/api/usage` | GET | `{}` | `{ capturedSeconds, reservedSeconds, remainingSeconds, concurrency, durationCap }` | 401 | S-24 |
| `/api/guest/meetings/:id` | GET | `{}` (grant cookie from the email code) | `{ meeting, minutes }` | 401, 403, 404 | S-14 guest |
| `/api/agent/prefs` | PATCH | `{ recapFailureEmail: boolean }` | `{ prefs }` | 401, 404 | S-11 |

**Frozen data schema.** The D1 migrations of section 4, append-only. A change is a new migration after a decision.

**Frozen screen contract.** `.spec/design/EXPERIENCE.md` (the screen table) and `.lavish/design.html` (the mockup). Only a new design import changes them.

## 4. Data model

Platform tables first (db and auth skills): `users` (email, plan dropped), loginbase's `sessions`, `auth_events` and counters, eventbase's `events` and follow-ups. Product tables are additive:

| Table | Key | Indexes for the main queries | Owner |
|---|---|---|---|
| `agents` | `id` ULID | `idx_agents_user_id` UNIQUE (one agent a user) | the user (`user_id`) |
| `organizer_policies` | `id` | `idx_organizer_policies_agent_id` | the user via the agent |
| `meeting_events` | `id` | `idx_meeting_events_workspace_uid` UNIQUE (workspace, calendar_uid), `idx_meeting_events_agent` | the workspace |
| `meeting_occurrences` | `id` | `idx_occurrences_due` (starts_at_utc, state), `idx_occurrences_agent` | the workspace |
| `meetings` | `workspace_id, id` | `idx_meetings_cursor` (workspace, created_at DESC, id DESC), `idx_meetings_meet_code` partial UNIQUE (active) | the workspace |
| `meeting_grants` | `workspace_id, meeting_id, user_id` | PK | the workspace |
| `recipient_lists` / `recipient_list_entries` | `id` / `list_id, address_hash` | `idx_recipient_entries_list` | the workspace |
| `meeting_guest_grants` | `id` | `idx_guest_grants_token` UNIQUE (grant_token_hash), `idx_guest_grants_meeting` | the workspace |
| `recap_versions` | `workspace_id, meeting_id, version` | PK | the workspace |
| `recap_deliveries` | `id` | `idx_deliveries_retry` (status, available_at), `idx_deliveries_meeting` | the workspace |
| `inbound_messages` | `id` | `idx_inbound_fingerprint` UNIQUE (agent, fingerprint), `idx_inbound_agent` | the user via the agent |
| `transcripts` / `transcript_segments` | `workspace_id, meeting_id, version` / `+id` | PK | the workspace |
| `minutes` | `workspace_id, meeting_id, version` | PK | the workspace |
| `action_items` | `workspace_id, meeting_id, id` | `idx_actions_owner` (owner_id, status), `idx_actions_meeting` | the workspace |
| `conversations` / `messages` / `chat_citations` | `workspace_id, id` / `+id` / `+id` | `idx_messages_conversation` | the workspace |
| `usage_reservations` | `workspace_id, dispatch_key` | PK | the workspace |
| `capture_sessions` / `recording_chunks` | `workspace_id, meeting_id, id` / `+sequence` | PK; `idx_chunks_r2_key` UNIQUE | the workspace |
| `delivery_events` | `id` | `idx_delivery_events_delivery` | the workspace |
| `audit_events` / `deletion_jobs` | `id` | `idx_audit_workspace`, `idx_deletion_status` | the workspace |

Queries that must stay fast at 100x (1,000 users): agent by user (index), meetings by workspace newest first (cursor index), the active meet-code dedupe (partial unique index), due occurrences (starts index), deliveries to retry (status index), guest grant by token hash (unique index), transcript by meeting and version (PK). Ticket 029 checks each with `EXPLAIN QUERY PLAN` (no `SCAN`).

Migration: plain append-only SQL files under `migrations/`, applied with `wrangler d1 migrations apply DB` (locally in `npm run verify`, remotely before each deploy). The product tables extend the foundation, they never rewrite it in place.

## 5. Scaling plan

- **Stateless:** the web Worker (every request reads D1/KV/R2 and returns). **State:** D1 (the ledger), R2 (audio and payloads), KV (auth counters), Durable Objects (per-entity hot state only).
- **Cached:** the landing is prerendered static HTML; public pages are static; private `/api/*` answers carry `Cache-Control: no-store`. Vector lookups read Vectorize, then reauthorize every candidate against D1 before emission.
- **Async:** transcription, minutes, recap render and delivery run in Queues and Workflows; the scheduler reconciler runs on a Cron Trigger. Nothing long-running blocks a request.
- **10x (100 users, 10 requests a second, 2 captures):** the first limit is the D1 single writer under refresh-token rotation and delivery status writes during a recap burst. Change: batch eventbase and `delivery_events` writes through a Queue; keep D1 for the ledger rows. The second limit is the per-IP auth rate limit for users behind one NAT; the loginbase per-email counter already covers that path.
- **100x (1,000 users, 50 requests a second, 20 captures):** the first limit is D1 write rate and hot rows on the `meetings` cursor and `deliveries` retry index. Change: shard hot writes by workspace across D1 databases when the write rate approaches the limit, and move delivery retry state to the `DELIVERY_QUEUE` with a D1 row only on terminal states. The second limit is Workers AI concurrency (20 simultaneous transcriptions); the Queue's concurrency setting plus AI Gateway rate limits bound it, and R2 chunk size caps the per-job CPU. R2 (200 GB) and D1 (under 4 GB) stay far from their limits; Vectorize namespace per workspace keeps candidate sets small.

## 6. Failure handling

- **Timeouts:** every browser call has a 10 s timeout (`AbortController` in `apiFetch`); every outside call (Mailysend, Resend) has a 10 s timeout; workflow steps have step timeouts and the Queue has a max retry.
- **Retries:** GETs retry twice with backoff (0.5 s, 2 s); POSTs never auto-retry in the browser; the delivery Queue retries definitive failures with bounded backoff and a DLQ; the cron reconciler rediscovers missed alarms. loginbase reuse detection and the Queue's at-least-once delivery never create a second meeting or recap.
- **Idempotency:** `recap_deliveries` carries a stable `send_intent_id` and an `Idempotency-Key` honoured for 24 hours; a duplicate invitation is deduped by the `(agent, fingerprint)` unique index; a guest grant token is single-use-per-verification; every write route is idempotent by revision.
- **What the user sees:** while `CAPTURE_ENABLED=false`, the join dialog says capture is unavailable before any input; a stale capture heartbeat shows "Connection lost — checking capture", never "recording"; a failed recap send shows the cause and Retry in the delivery history; a slow read shows a skeleton that matches the layout, not a spinner; a failed write keeps the input and offers Retry.

## 7. Security

As platform/auth, platform/authz and platform/api: the HttpOnly Secure SameSite=Lax cookie scoped to `/auth/web`, the access JWT in page memory only, `requireUser()` on every `/api/*` route without `@public`, `can()` at every route boundary, zod at every write, the origin check on every state-changing request, the rate limiters, and the signed provider callbacks where they exist.

- Product `can()` union: `agent.read`, `agent.write`, `workspace.read`, `workspace.write`, `meeting.read`, `meeting.write`, `meeting.delete`, `action.write`, `chat.ask`, `inbox.write`, `schedule.write`, `delivery.read`, `delivery.write`, `guest.read`.
- Every user-owned repository function takes `ownerId` and filters by `owner_id = ?`; a row another user owns answers 404, never 403. Guest access is a scoped `meeting_guest_grants` row with a token hash, verified-email identity and an expiry, never a workspace membership and never a public audio URL.
- Secrets (from the skills) live in the Worker env only: `JWT_SECRET`, `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `MAILYSEND_API_KEY`, optional `RESEND_API_KEY`. Local placeholders come from `scripts/write-dev-vars.mjs`, never committed.
- Capture secrets (runner credentials, container config) are out of milestone 1; they are designed as workspace/meeting/epoch-scoped and revoked on stop, deletion or authority loss.

## 8. Observability

As platform/scaffold: one JSON log line per request (`rid`, `method`, `path`, `status`, `ms`), `X-Request-Id` on every response, `GET /healthz` with a D1 round trip, and Cloudflare Workers observability on.

- Key metrics (from the log lines and Analytics Engine): p95 latency per route (NFR-2), the 5xx rate (alert above 0.1% over one hour), the 429 count on `/auth/code/*`, queue depth and DLQ age for `CAPTURE_QUEUE` and `DELIVERY_QUEUE`, and capture lifecycle transitions (`waiting`, `recording`, `stopping`, `processing`, `ready`, `partial`, `failed`).
- Events (log lines, no personal data): `code_sent`, `signed_in`, `agent_created`, `meeting_created`, `invitation_received`, `invitation_approved`, `occurrence_cancelled`, `recap_queued`, `recap_delivered`, `recap_failed`, `guest_grant_checked`, `workspace_deleted`.
- The capture honesty rule: a stage, a transcript segment or an audio activity is logged and shown only when the server observed it; no invented progress.

## 8b. Front end and design system

The approved design is the UI. `tokens_path` is `src/styles/tokens.css`; ticket 001 copies `.spec/design/tokens.css` there byte for byte and `Base.astro` loads `/tokens.css` first on every page. The factory rejects any ticket that changes the copy or adds a color literal to UI code.

- **Framework:** Astro 7 SSR pages with React 19 islands (`client:load`), served from the Worker static assets (the scaffold's `ASSETS`); shadcn components under `src/components/ui/` mapped onto the tokens via `@theme inline reference` in `src/styles/global.css`. The first route stays inside the budget because the landing is prerendered static HTML and three.js is a lazy island; other routes code-split per page with `client:load` islands only where interaction exists.
- **Breakpoints:** the mockup's `@container app (min-width: N)` rules become `@media (min-width: N)` with the same widths — `768px` and `1200px` (phone is the default). The historical 1024 and 1100 px breakpoints are replaced.
- **Motion deviation:** the motion skill installs Lenis in ticket 015 (a fixed platform template). The approved design uses native scroll (`DESIGN.md`, Motion storyboard), so Lenis is installed by 015 but never started: no `startLenis()` call on any page. Tickets 030 to 032 port the prototype motion on native scroll.

**Routes** (one row per page route; every `S-n` of the screen table appears; `Auth` is `public` or `user` — no `pro`, payments not selected):

| Path | Page | Screen | Auth | Data loaded | Ticket |
|---|---|---|---|---|---|
| / | src/pages/index.astro | S-1 | public | none (prerendered) | 013, 030, 031, 032, 015 |
| /about | src/pages/about.astro | S-2 | public | none | 013 |
| /terms | src/pages/terms.astro | S-3 | public | none | 013 |
| /privacy | src/pages/privacy.astro | S-4 | public | none | 013 |
| /404 | src/pages/404.astro | S-5 | public | none | 012 |
| /sign-in | src/pages/sign-in.astro | S-6 | public | none | 006 |
| /sign-in/code | src/pages/sign-in.astro | S-7 | public | none | 006 |
| /app (account control) | src/layouts/App.astro | S-8 | user | GET /api/me | 006 |
| / (account control) | src/layouts/App.astro | S-9 | public | none | 006 |
| /app | src/pages/app/index.astro | S-10 | user | GET /api/me, GET /api/home | 014, 017 |
| /account | src/pages/account/index.astro | S-11 | user | GET /api/me, GET /api/me/sessions, GET /api/agent | 014, 027 |
| /onboarding | src/pages/onboarding/index.astro | S-12 | user | GET /api/agent, POST /api/onboarding | 016 |
| /app/meetings | src/pages/app/meetings/index.astro | S-13 | user | GET /api/meetings | 017 |
| /app/meetings/:id | src/pages/app/meetings/[id].astro | S-14 | user | GET /api/meetings/:id, /transcript, /actions, /recaps | 019 |
| /app (dialog) | src/components/JoinDialog.tsx | S-15 | user | POST /api/meetings | 018 |
| /app/chat | src/pages/app/chat/index.astro | S-16 | user | GET /api/chat/conversations, POST /api/chat | 021 |
| /app/actions | src/pages/app/actions/index.astro | S-17 | user | GET /api/actions | 020 |
| /app/agent | src/pages/app/agent/index.astro | S-18 | user | GET /api/agent, GET /api/agent/organizers | 016 |
| /app/inbox | src/pages/app/inbox/index.astro | S-19 | user | GET /api/inbox | 022 |
| /app/scheduled | src/pages/app/scheduled/index.astro | S-20 | user | GET /api/scheduled | 023 |
| /app/settings/workspace | src/pages/app/settings/workspace.astro | S-21 | user | GET/PATCH /api/workspaces | 026 |
| /app/settings/members | src/pages/app/settings/members.astro | S-22 | user | GET/POST /api/workspaces/members | 026 |
| /app/settings/privacy | src/pages/app/settings/privacy.astro | S-23 | user | GET/PATCH /api/workspaces/privacy, POST /api/workspaces/delete | 026 |
| /app/settings/usage | src/pages/app/settings/usage.astro | S-24 | user | GET /api/usage | 026 |
| /app/settings/delivery | src/pages/app/settings/delivery.astro | S-25 | user | GET/PATCH /api/delivery | 024 |

**Component map** (one row per component in the design inventory; tickets reuse these files, nobody draws a second button):

| Component | File | Props | States |
|---|---|---|---|
| Button | src/components/ui/button.tsx | `variant` (`btn-primary` `btn` `btn-ghost` `btn-subtle` `btn-danger` `btn-inverse` `btn-key`), `size` (`btn-sm` default `btn-lg` `btn-icon`) | default, hover, focus-visible, active, disabled, loading, error |
| Input | src/components/ui/input.tsx | `type`, `value`, `onChange`, `input-mono` | default, hover, focus-visible, disabled, error |
| Field | src/components/ui/field.tsx | `label`, `htmlFor`, `error`, `description` | default, error, disabled |
| Textarea | src/components/ui/textarea.tsx | `value`, `onChange` | default, focus-visible, error |
| Select | src/components/ui/select.tsx | `value`, `items`, `onValueChange` | default, open, focus-visible, disabled, error |
| Checkbox | src/components/ui/checkbox.tsx | `checked`, `onCheckedChange` | default, checked, focus-visible, disabled, error |
| Switch | src/components/ui/switch.tsx | `checked`, `onCheckedChange` | off, on, focus-visible, disabled |
| Toggle group | src/components/ui/toggle-group.tsx | `value`, `items`, `onValueChange`, `aria-pressed` | default, pressed, focus-visible, disabled |
| Input OTP | src/components/SignIn.tsx (one `<input>` with slots) | `value`, `onChange` | empty, typing, checking, wrong code, expired, locked, verified |
| Card | src/components/ui/card.tsx | `variant` (`card-flush` `card-sunken` continue agent) | default, selected, focus-within |
| Journey carousel | src/components/landing/JourneyCarousel.tsx | `journeys` | per journey 1-4, first/last disable, reduced-motion static list |
| Scene ride | src/components/landing/SceneRide.tsx | `scenes` | static finished, pinned/scrubbed, stacked/scrubbed |
| Approval stamp | src/components/landing/SceneRide.tsx | none | static |
| List row | src/components/ui/item.tsx | `title`, `href`, `meta`, `actions` | default, hover, selected, focus-visible, disabled |
| Receipt stub | src/components/ReceiptStub.tsx | `offset`, `href`, `gone` | default, hover, focus-visible, current, gone |
| Badge | src/components/ui/badge.tsx | `variant` | neutral, success, warning, danger, info, accent, outline, count |
| Table | src/components/ui/table.tsx | `columns`, `rows` | default, empty, loading |
| Tabs | src/components/ui/tabs.tsx | `tabs`, `value`, `onValueChange` | default, selected, focus-visible |
| Dialog | src/components/ui/dialog.tsx | `open`, `title`, `onOpenChange` | open, submitting, error, success |
| Alert dialog | src/components/ui/alert-dialog.tsx | `open`, `title`, `confirm` | open, confirming |
| Sheet | src/components/ui/sheet.tsx | `open`, `side`, `onOpenChange` | open, closed |
| Dropdown menu | src/components/ui/dropdown-menu.tsx | `items` | closed, open |
| Toast | src/components/ui/toast.tsx (sonner) | `title`, `action` | in, out |
| Alert | src/components/ui/alert.tsx | `variant` | info, warning, danger, success |
| Status strip | src/components/StatusStrip.tsx | `status`, `elapsed`, `onStop` | scheduled, joining, waiting, recording, stopping, processing, ready, partial, auth-required, failed |
| Trace | src/components/Trace.tsx | `steps` | running, done, error, collapsed |
| Chat message | src/components/chat/Message.tsx | `role`, `body`, `sources` | default, streaming, stopped, error |
| Calendar | src/components/calendar.tsx | `occurrences`, `selected`, `onSelect` | today, selected, conflict, cancelled, on hold, out of month |
| Empty state | src/components/ui/empty.tsx | `title`, `action`, `filtered` | default, filtered |
| Skeleton | src/components/ui/skeleton.tsx | `variant` | loading |
| Avatar | src/components/ui/avatar.tsx | `name`, `agent` | default |
| Accordion | src/components/ui/accordion.tsx | `items` | closed, open, focus-visible |
| Pagination | src/components/ui/pagination.tsx | `page`, `count`, `href` | default, current, disabled |
| Breadcrumb | src/components/ui/breadcrumb.tsx | `items` | default |
| Nav (public) | src/components/shell/Nav.astro | `signedIn` | signed out, signed in |
| Nav (app) | src/components/shell/Sidebar.tsx | `current`, `counts` | default, hover, current, count badge |
| Footer | src/components/shell/Footer.astro | none | default |
| Theme switch | src/components/shell/ThemeSwitch.tsx | `value`, `onValueChange` | default, pressed, focus-visible |
| Separator | src/components/ui/separator.tsx | none | default |
| Hero typewriter controls | src/components/motion/HeroControls.tsx | `ink`, `sound`, `onAction` | default, hover, focus-visible, pressed (Sound, ink); no Pause, Play, Replay or Download |
| Hero typewriter stage | src/components/motion/HeroScene.tsx | `label` | poster, live, typing, reduced, no WebGL |

**Data in the UI:** private reads use `apiFetch` and revalidate on navigation and after a write (server-first, no client cache of private content; it is cleared on sign-out). Action edits are optimistic with Undo in a toast and roll back on a revision conflict; failed writes keep the input and offer Retry. Lists prefetch the next page on hover or focus of the pagination control. Every route renders a skeleton that matches the final geometry after 300 ms and an `ErrorBoundary` per island that reports to `POST /api/client-errors`. Guest and account screens never expose a raw audio URL.

## 9. Verify harness

`npm run verify` at the repo root is the one gate every ticket uses (types, unit and worker vitest projects, the build, the local migrations, the Playwright suite with axe, `npm audit --omit=dev`).

- Platform tickets run their own files (the template `verify:` commands).
- Product API/data tickets run `npx vitest run --project worker <files>` or `--project unit <files>`.
- Product UI tickets run `npm run dev:vars && npm run build && npm run db:migrate && npx playwright test tests/e2e/<spec>.ts` with axe at 390 px and 1280 px, forcing empty, loading and error states with mocked responses.
- Contract tests for the frozen API: `tests/worker/contract.test.ts` (ticket 029) asserts `GET /api/openapi.json` lists every route of section 3 with its schemas, and `tests/e2e/contract.spec.ts` parses recorded responses with the same zod schemas.
- NFR checks (ticket 029): a query-plan test with `EXPLAIN QUERY PLAN`, a load script asserting the p95 targets of NFR-2, and the motion budget check on the build output.

## 10. All agents MUST

- Use the design's token names, component names, copy and screen ids exactly; never restyle or re-flow the mockup; raise a decision instead.
- Colors in UI code are Tailwind utilities that resolve to `var(--color-*)`; never a hex, rgb, hsl or oklch literal; never change `src/styles/tokens.css`.
- Use the glossary words of the PRD in names and copy: meeting, minutes, source, agent, recap, recipient, organizer, workspace, occurrence, grant.
- Files: kebab-case for routes, camelCase for modules and functions, PascalCase for components; SQL lives only in `src/db/`, one module per table; routes never contain SQL.
- Errors: the one `{ error, message, ...fields }` envelope; the browser throws `ApiClientError(status, code, message, fields)` and shows copy, never a raw code.
- Logging: `log(level, msg, fields)` from `src/server/log.ts`; never log bodies, IPs, emails, tokens, amounts, audio or transcript text.
- Config: server config only in `wrangler.jsonc` vars and secrets and `src/site.ts`; no secret in a file; the client origin only from `APP_ORIGIN`.
- Network only through `src/lib/api.ts` and `src/lib/auth-client.ts`; a component or page never calls `fetch` directly.
- Never edit `.spec/design/`, `.lavish/design.html` or `public/tokens.css`; the tokens flow one way, `DESIGN.md` -> code.
- Every mutation is owner-scoped (`owner_id = ?`) and calls `can()` before the write; a row another user owns answers 404.
- Keep `reducedMotion: "reduce"` in the Playwright config; a motion test opts back in with `test.use({ reducedMotion: "no-preference" })`.
- Capture stays off: no code path starts a Container or claims a recording while `CAPTURE_ENABLED` is not `"true"`; mocked tests never count as real audio feasibility.

## 11. FR-to-file map

| Requirement | Files | Tickets |
|---|---|---|
| FR-SCAF-1..3, FR-DB-1..2, FR-API-1..4, FR-AUTH-1..6, FR-AUTHZ-1..2, FR-FE-1..3, FR-SHELL-1..7, FR-MOTION-1..3, FR-MAIL-1..3, FR-DEP-1..3 | the skills' files under `src/`, `migrations/`, `scripts/`, `tests/` | 001, 002, 003, 004, 005, 006, 007, 010, 011, 012, 013, 014, 030, 031, 032, 015 |
| FR-MOTION-4 | `src/components/Home.tsx`, `src/components/Account.tsx`, `src/server/routes/guest.ts`, `src/email/*` | 028 |
| FR-1 | `src/db/agents.ts`, `src/server/routes/agent.ts`, `src/pages/onboarding/*`, `src/pages/app/agent/*` | 016 |
| FR-2 | `src/server/routes/home.ts`, `src/components/Home.tsx`, `src/pages/app/index.astro` | 017 |
| FR-3 | `src/db/meetings.ts`, `src/server/routes/meetings.ts`, `src/pages/app/meetings/*` | 017 |
| FR-4 | `src/server/routes/meetings.ts` (POST), `src/components/JoinDialog.tsx`, `src/components/StatusStrip.tsx`, `src/server/coordinator/capture.ts` | 018, 019 |
| FR-5 | `src/db/inbox.ts`, `src/server/routes/inbox.ts`, `src/pages/app/inbox/*` | 022 |
| FR-6 | `src/db/occurrences.ts`, `src/server/routes/scheduled.ts`, `src/server/coordinator/scheduler.ts`, `src/pages/app/scheduled/*` | 023 |
| FR-7 | `src/db/transcripts.ts`, `src/db/minutes.ts`, `src/db/actions.ts`, `src/server/routes/meetings.ts`, `src/server/routes/actions.ts`, `src/pages/app/meetings/[id].astro`, `src/pages/app/actions/*` | 019, 020 |
| FR-8 | `src/db/conversations.ts`, `src/server/routes/chat.ts`, `src/pages/app/chat/*` | 021 |
| FR-9 | `src/db/recaps.ts`, `src/db/deliveries.ts`, `src/server/routes/delivery.ts`, `src/server/workflows/recap.ts`, `src/pages/app/settings/delivery.astro` | 019, 024 |
| FR-10 | `src/db/guest-grants.ts`, `src/server/routes/guest.ts`, `src/pages/app/meetings/[id].astro` (guest state) | 019, 025 |
| FR-11 | `src/db/workspaces.ts`, `src/server/routes/workspaces.ts`, `src/pages/app/settings/*` | 026 |
| FR-12 | `src/server/routes/agent.ts` (prefs), `src/components/Account.tsx`, `src/email/*` | 027 |
| NFR-1..8 | `tests/worker/nfr.test.ts`, `tests/e2e/contract.spec.ts`, `scripts/load-check.mjs`, `scripts/budget-check.mjs` | 029 |
