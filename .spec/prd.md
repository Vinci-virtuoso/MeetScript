---
type: prd
project: MeetScript
milestone: v1 - Honest notebook, local only
created: 2026-12-09
updated: 2026-12-09
status: draft
classification:
  projectType: web_app
  domain: meeting assistant
  complexity: high
  context: brownfield
source: [ "[[vision]]", "design/DESIGN.md", "design/EXPERIENCE.md", "research.md" ]
---
# PRD - MeetScript: v1 - Honest notebook, local only

> One milestone only. Builds on the Vision and the approved design; it references them, it does not duplicate them. This is an existing web rebuild, not new market research.

## Executive summary

MeetScript gives one verified user one email-addressed meeting agent. The user invites the agent by email or calendar invitation, or pastes a Google Meet link for now or a scheduled time. With consent established, the agent attends visibly and records audio; the system turns real audio into a versioned transcript, cited minutes and actions, and sends one individual recap email per organizer-approved recipient. Source links open the meeting read-only after a verified-email sign-in.

Milestone 1 builds the complete application the design draws — every screen, every state, the data model and the honest return loops — and runs it locally with `CAPTURE_ENABLED=false`. Live capture, real transcription and real outbound mail stay disabled and are reported honestly: mocked or fixture passes are never presented as real audio feasibility. The owner approved this offline-first order; nothing is deployed, provisioned or pushed without a separate explicit approval.

## Success criteria (measurable)

- **User success:** a signed-in owner creates one agent, pastes a Meet link and sees the honest "capture is unavailable" state before any input; meetings, inbox, scheduled, actions, chat, usage and delivery screens render their states from server data; a verified recipient opens a source link and reads the meeting read-only.
- **Technical success:** `npm run verify` passes from a clean checkout; every screen renders at 390 px and 1280 px with zero serious axe violations; the landing LCP is under 2.5 s and CLS under 0.1.
- **Measurable outcomes:** API reads under 300 ms at p95; writes under 500 ms at p95; input feedback under 100 ms; 0 console errors in the Playwright suite; every FR and NFR below appears in at least one ticket.

## Scope

- **MVP (this milestone):** the full application from `.spec/design/` — landing (S-1) through account (S-11) from the platform skills, and onboarding, meetings, meeting detail, join, chat, actions, agent, inbox, scheduled, workspace/members/privacy settings, usage and delivery (S-12 to S-25) as product work — with the personal-agent data model, the frozen API, the capture lifecycle states and the honest "capture unavailable" path. Capture, transcription, minutes and recap run only against labelled fixtures.
- **Growth (next):** the real G0 capture gate, one real pasted-link recap, then the email/ICS inbox and scheduled attendance against real services.
- **Out of scope:** real audio capture, real transcription/minutes generation, real outbound email, DNS or domain routing, provisioning, deployment and any paid runtime test (all require separate approval). See also §Out of scope.

## User journeys

The approved design owns the journeys; these mirror its `UJ-n` ids and are not rewritten.

- **UJ-1. Get my own meeting agent** — the visitor reads the landing, signs up with an email code, names a workspace, approves the recording disclosure and lands on a first-run home with one next step. (S-1, S-6, S-7, S-12, S-10 first-run)
- **UJ-2. Record a meeting now from a pasted link** — from home, paste a Meet link, choose Now or Scheduled, access, duration and recipients, confirm consent, then the status strip shows the real lifecycle; while capture is off the dialog says so before any input. (S-10, S-15, S-14, S-24)
- **UJ-3. Invite the agent from my calendar and let it attend on time** — the agent receives an invitation, the owner approves and binds it to a workspace, the occurrence appears in Scheduled and joins at the start time. (S-19, S-20, S-18, S-14)
- **UJ-4. Send the recap to the approved recipients automatically** — after processing, each approved recipient gets one email; the Recap tab shows delivery state; a recipient signs in with an email code and reads the meeting read-only. (S-14, S-25, S-6, S-7, S-5)
- **UJ-5. Check a decision against what was said** — a source chip on the minutes opens the exact transcript segment; playback starts only on request. (S-14)
- **UJ-6. Ask a cited question across meetings** — chat answers with source chips and a Sources panel; no evidence means an explicit abstention. (S-16)
- **UJ-7. Review and complete the actions** — actions are reviewed, edited and completed with Undo; a newer change shows a conflict instead of overwriting. (S-17)
- **UJ-8. Manage my account and sign out** — the account menu opens Account; the user reviews sessions and signs out everywhere. (S-8, S-11, S-9)
- **UJ-9. Control workspace privacy and deletion** — an owner sets retention, reviews the disclosure and deletes workspace content with a typed confirmation. (S-23, S-21)

## Glossary

- **Meeting** — one recorded or planned Google Meet session. Not "call".
- **Minutes** — the cited summary of a meeting (decisions, unresolved questions, actions). Not "notes" or "summary".
- **Source** — a citation stub (`03:24 ↗`) that opens the exact transcript segment. Not "citation" in UI copy.
- **Agent** — the user's email-addressed attendee; its participant name is "MeetScript — recording".
- **Recap** — the automatic email sent to approved recipients after processing.
- **Recipient** — an approved email identity with a scoped, per-meeting guest grant.
- **Organizer** — the meeting authority linked to an approved organizer policy.
- **Workspace** — the tenant that scopes events, meetings, minutes and grants.
- **Occurrence** — one scheduled attendance of an event at a normalized UTC time.
- **Grant** — a per-meeting, per-recipient read permission; never a workspace membership.

## Functional requirements

### Platform

These are the selected platform skills' requirements, copied word for word. The tickets named beside each one instantiate them.

#### Scaffold

- **FR-SCAF-1 Health endpoint.** Given the Worker is deployed, when a client requests `GET /healthz`, then the response is 200 with `status: ok` and `checks.db: ok`, and it is 503 with `degraded` when D1 does not answer. (ticket 001)
- **FR-SCAF-2 Request id and log line.** Given any request, when the Worker answers, then the response carries `X-Request-Id` and exactly one JSON log line with `rid`, `method`, `path`, `status` and `ms` is written. (ticket 001)
- **FR-SCAF-3 One verify gate.** Given a clean checkout, when `npm run verify` runs, then types, unit and worker tests, the build, the local migrations, the Playwright suite with axe and `npm audit --omit=dev` all pass, or the command fails. (ticket 001)

#### Database

- **FR-DB-1 Schema from migrations.** Given a fresh D1 database, when `wrangler d1 migrations apply DB` runs, then every table and index the code reads exists, and running it again changes nothing. (ticket 002)
- **FR-DB-2 Owner scoped data.** Given two users with rows in a user-owned table, when the first user lists, reads, updates or deletes, then only the first user's rows are touched and a row of the second user answers as not found. (ticket 002)

#### API

- **FR-API-1 One error shape.** Given any `/api/*` or `/auth/*` route, when it fails, then the body is `{ error, message }` with an optional field list and the status is the one the contract names. (ticket 003)
- **FR-API-2 Validated input.** Given a write route, when the body does not match its zod schema, then the answer is 400 `validation_error` with the failing field paths and nothing is written. (ticket 003)
- **FR-API-3 Documented routes.** Given the deployed Worker, when a client requests `GET /api/openapi.json`, then every `/api/*` route appears with its request and response schemas. (ticket 003)
- **FR-API-4 Same-site writes.** Given a state-changing request with a foreign `Origin` header, when it reaches `/api/*`, then the answer is 403 `forbidden_origin`. (ticket 003)

#### Authentication

- **FR-AUTH-1 Request a code.** Given a visitor on the sign-in screen, when they submit a valid email, then a 6 digit code is sent to that address and the code screen shows the address and the cooldown; an invalid email shows the error state and nothing is sent. (ticket 005)
- **FR-AUTH-2 Verify the code.** Given a code was sent, when the visitor enters the right code within 10 minutes, then they are signed in (session cookie set, access token in memory) and land on `next`; a wrong code shows the wrong-code state, an expired code the expired state, and the fifth wrong code the too-many-attempts state with a way to request a new code. (ticket 005)
- **FR-AUTH-3 Stay signed in and sign out.** Given a signed-in user, when they open a new page, then the session is restored from the cookie without a new code; when they choose Sign out, then the session is revoked on the server, the cookie is cleared and the shell shows the signed-out state; when they choose Sign out everywhere on the account page, then every session of the user is revoked. (ticket 005)
- **FR-AUTH-4 Protected API.** Given any `/api/*` route without an `@public` marker, when a request arrives without a valid Bearer token, then the answer is 401 with the error envelope and no data. (ticket 005)
- **FR-AUTH-5 GitHub sign-in.** Given the GitHub OAuth app is configured for the env, when the visitor chooses Continue with GitHub and GitHub returns a verified email, then they are signed in like FR-AUTH-2; when it is not configured, the button is not shown. (ticket 005)
- **FR-AUTH-6 Google sign-in.** Given the Google OAuth client is configured for the env, when the visitor chooses Continue with Google and Google returns an ID token that verifies (signature, issuer, audience, expiry, nonce) with a verified email, then they are signed in like FR-AUTH-2, into the existing user when that email already has one; when the token does not verify or the email is not verified, the sign-in screen shows the error state and no session is made; when it is not configured, the button is not shown. (ticket 005)

#### Authorization

- **FR-AUTHZ-1 Policy at the boundary.** Given a signed-in user and a resource another user owns, when they read, change or delete it through the API, then the answer is 404 with the error envelope and the row is unchanged. (ticket 007)
- **FR-AUTHZ-2 Policies are tested.** Given the policy module, when the unit tests run, then every action has a test for the allowed case and the refused case. (ticket 007)

#### Frontend

- **FR-FE-1 Tokens only.** Given any UI file, when the factory checks it, then it has no color literal and the app's tokens file equals `.spec/design/tokens.css`. (ticket 004)
- **FR-FE-2 Accessible at both widths.** Given every screen and state, when the Playwright suite runs at 390 px and 1280 px, then axe reports no serious violation and every control is at least 44 px tall on the phone layout. (ticket 004)
- **FR-FE-3 Errors are reported.** Given an island throws while rendering, when the user sees the error state, then one report reaches `POST /api/client-errors` and the rest of the page keeps working. (ticket 004)

#### App shell

- **FR-SHELL-1 Landing.** Given a visitor opens `/`, when the page renders, then they see the hero with the product's one idea and one primary action, how it works, the pricing teaser when payments is selected, the FAQ and the final call to action, with the nav in its signed-out state and the footer. (ticket 013)
- **FR-SHELL-2 Legal and about pages.** Given a visitor opens `/about`, `/terms` or `/privacy`, when the page renders, then it carries real content for this product, a `<title>`, a description and the shell. (ticket 013)
- **FR-SHELL-3 Not found.** Given a visitor opens an unknown path, when the Worker answers, then the status is 404 and the not-found page offers the way to the landing and to sign in. (ticket 012)
- **FR-SHELL-4 Found and shared.** Given any page, when a crawler or a link preview reads it, then it finds the title, the description, the canonical URL and the Open Graph image; `/sitemap.xml` lists every public page and `/robots.txt` names the sitemap and disallows the app, account, API and auth paths. (ticket 012)
- **FR-SHELL-5 Home.** Given a signed-in user opens `/app`, when they have no data on their first visit, then they see the first-run state with the one next step; when they have no data later, the empty state; when they have data, the default state; a slow load shows the skeleton and a failed load the error state with a retry. (ticket 014)
- **FR-SHELL-6 Account.** Given a signed-in user opens `/account`, when the page renders, then they see their email, the sessions list with the current one marked, and Sign out everywhere; when they choose it, every session is revoked and the shell shows the signed-out state. (ticket 014)
- **FR-SHELL-7 Theme.** Given any page, when the user picks Light, Dark or System in the footer control, then the page recolors from the tokens of that theme at once and the choice holds on the next page. (ticket 012)

#### Motion

- **FR-MOTION-1 Poster first.** Given a visitor opens `/` on a mid-range phone, when the page loads, then the hero poster image is the largest contentful paint within 2.5 s at p75, the layout does not shift (CLS < 0.1), and three.js is requested only after the first paint. (tickets 015a, 015d)
- **FR-MOTION-2 Reduced motion and no WebGL.** Given the visitor's system asks for reduced motion, or the browser has no WebGL, when the landing renders, then the poster stays, no scene runs, native scroll stays, nothing is pinned or scroll-jacked, and every section is readable without movement. (tickets 015a, 015b, 015c, 015d)
- **FR-MOTION-3 Motion follows the storyboard.** Given the approved `## Motion storyboard`, when the landing is scrolled, then each listed element moves with its trigger, motion, duration and easing, and no other element moves; a scene that leaves the viewport or a hidden tab stops rendering. (tickets 015a, 015b, 015c, 015d)
- **FR-MOTION-4 Honest return loops.** Given a returning user, when they come back, then home opens on their last saved object, a reminder email arrives only when they turned it on, and a shared link opens a read-only view; the product has no exit-intent popup, no blocked back navigation, no confirm-shaming copy and no fake scarcity or live counter. (ticket 028)

#### Email

- **FR-MAIL-1 One seam.** Given any message the product sends, when the code sends it, then it goes through `createEmailProvider(env).send` and the transport is chosen from the env, never hard coded. (ticket 010)
- **FR-MAIL-2 Idempotent notifications.** Given a notification with an idempotency key, when the send is retried within 24 hours, then the provider delivers it once. (ticket 010)
- **FR-MAIL-3 Local mail peek.** Given the local config, when a code is sent, then `GET /api/dev/mail?to=` returns it; given a deploy env, when the same route is called, then the answer is 404. (ticket 010)

#### Deploy

- **FR-DEP-1 Secrets before deploy.** Given the selected skills' secret names, when the deploy stage starts, then every name is present on the target Worker or is put by the factory from the env file, or the stage stops with a line naming the missing one and nothing is deployed. (ticket 011)
- **FR-DEP-2 Migrations before deploy.** Given pending migrations, when the deploy runs, then they are applied to the remote database before the new version serves traffic. (ticket 011)
- **FR-DEP-3 Live check.** Given the deployed URL, when `/healthz` is requested, then it answers 200 with `checks.db: ok`, and the URL is recorded in `.spec/deploy-url.txt`. (ticket 011)

### Product

#### FR-1: Agent identity and onboarding
A verified user owns one agent with a stable address, a display name, a status, a default workspace and an organizer policy; onboarding creates the first workspace, names the agent and records the disclosure approval. Realizes UJ-1 and UJ-3. Shown by S-12 and S-18.

**Consequences (testable):**
- `GET /api/agent` answers exactly one agent for the user; `POST /api/onboarding` creates the workspace and the agent and records `consent_version`.
- A second onboarding attempt does not create a second agent.
- The agent page renders `default`, `setup-required`, `suspended`, `empty`, `loading` and `error`.

#### FR-2: Home overview
The signed-in start page opens on the continue card (the last meeting or the live capture), recent minutes, open actions, the next scheduled meeting and the usage line. Realizes UJ-1 and UJ-2. Shown by S-10.

**Consequences (testable):**
- `GET /api/home` answers the continue card, recent minutes, open actions, the next occurrence and usage in one payload.
- The default, first-run, empty, loading, error and sample states each render as the mockup draws them.

#### FR-3: Meetings library
The user searches and filters every meeting they may access, with date, duration, status and access shown. Realizes UJ-2 and UJ-5. Shown by S-13.

**Consequences (testable):**
- `GET /api/meetings?q=&status=&access=&cursor=` lists only the caller's meetings, newest first, 25 rows a page with a count.
- `default`, `empty`, `no-results`, `loading`, `error`, `long-list` and `offline` states render.

#### FR-4: Join a meeting from a pasted link
The user pastes a Google Meet link, keeps Now or chooses Scheduled, picks access, duration and recipients, confirms consent, and the status strip shows the real lifecycle. While `CAPTURE_ENABLED=false`, the dialog says capture is unavailable before any input. Realizes UJ-2. Shown by S-15 and S-14.

**Consequences (testable):**
- A non-Meet link shows the field error and writes nothing; a valid link with consent answered `unavailable` shows the honest state and writes nothing.
- `POST /api/meetings` validates the link, timezone, duration cap and consent before any write.
- S-15 renders `default`, `scheduled`, `error`, `quota`, `duplicate`, `unavailable`, `loading` and `success`; S-14 renders `recording`, `waiting`, `processing`, `partial` and `auth-required`.

#### FR-5: Inbox and organizer approval
The agent's inbox lists received invitations with their states; the owner binds an invitation to a workspace, reviews the approved recipients and approves or rejects it. A malformed or ambiguous invitation is held as needs review and never joins. Realizes UJ-3. Shown by S-19.

**Consequences (testable):**
- `GET /api/inbox` lists only the caller's invitations; `POST /api/inbox/:id/approve` records the organizer identity, workspace, event revision, consent policy and recipient-list version.
- `default`, `accepted`, `invalid`, `empty`, `loading` and `error` states render.

#### FR-6: Scheduled attendance
Occurrences appear under their day in the user's time zone; the user cancels an occurrence or resolves a conflict; dispatch rechecks authority, membership and quotas before start and never depends on an open browser. Realizes UJ-3. Shown by S-20.

**Consequences (testable):**
- `GET /api/scheduled?from=&to=&cursor=` returns at most 100 occurrences in 90 days, with conflicts marked.
- `POST /api/scheduled/:id/cancel` fences the occurrence; `default`, `conflict`, `empty`, `loading`, `error` and `long-list` states render.

#### FR-7: Cited minutes, transcript and actions
Minutes carry a receipt stub on every factual line; the transcript seeks to the exact segment on request; actions are reviewed, edited and completed with Undo and conflict handling. Realizes UJ-5 and UJ-7. Shown by S-14 and S-17.

**Consequences (testable):**
- `GET /api/meetings/:id` and `GET /api/meetings/:id/transcript` answer versioned, source-cited content; a section with no evidence says so.
- `PATCH /api/actions/:id` with an older revision answers a conflict and never overwrites.
- S-14 `default`, `transcript`, `empty`, `loading` and `error`; S-17 `default`, `empty`, `no-results`, `editing`, `conflict`, `loading` and `error` render.

#### FR-8: Cited chat
The user asks a question across authorized meetings and the answer streams with source chips and a Sources panel; no evidence means an explicit abstention, never a guess. Realizes UJ-6. Shown by S-16.

**Consequences (testable):**
- `POST /api/chat` streams a response whose claims cite exact transcript versions; a zero-evidence query answers an abstention.
- `default`, `empty`, `no-evidence`, `streaming`, `loading` and `error` states render.

#### FR-9: Automatic recap delivery
After processing, each organizer-approved recipient gets one individual recap email; the Recap tab and delivery settings show queued, provider-accepted, delivered (with evidence), failed and suppressed states, with retry. Realizes UJ-4. Shown by S-14 recap and S-25.

**Consequences (testable):**
- The delivery outbox creates one row per recipient from one recap version; a retry carries an idempotency key and never sends twice.
- `GET /api/delivery` answers the policy and history; S-25 `default`, `empty`, `failed`, `loading` and `error` render.

#### FR-10: Guest access via verified email
A recipient opens a source link, signs in with an email code and reads that meeting read-only under a scoped grant; a recipient without a grant gets the neutral not-found page. Realizes UJ-4. Shown by S-14 guest.

**Consequences (testable):**
- `GET /api/guest/meetings/:id` answers only for a verified identity with an unexpired, unrevoked grant; otherwise 404 `not_found`.
- S-14 `guest` renders read-only with no audio URL and no workspace membership.

#### FR-11: Workspace controls
An owner sets retention and reviews the disclosure, manages members and roles, and deletes workspace content with a typed confirmation that fences reads and sends at once. Realizes UJ-9. Shown by S-21, S-22, S-23 and S-24.

**Consequences (testable):**
- `PATCH /api/workspaces/privacy` validates retention and disclosure; deletion tombstones and fences before any read or send resumes.
- S-21 `default`, `no-permission`, `loading`, `error`; S-22 `default`, `empty`, `revoke-confirm`, `loading`, `error`; S-23 `default`, `delete-confirm`, `deletion-pending`, `loading`, `error`; S-24 `default`, `exhausted`, `loading`, `error` render.

#### FR-12: Account agent and notifications
Account shows the user's agent and the recap-failure email opt-in ("Email me when a recap cannot be sent"), off by default, through the email seam. Realizes UJ-8. Shown by S-11.

**Consequences (testable):**
- `PATCH /api/agent/prefs` stores the opt-in; a failure notification goes through `createEmailProvider(env).send` only when it is on.
- The account agent card and the opt-in switch render beside the profile and sessions (FR-SHELL-6).

## Non-functional requirements

- **NFR-1 Load.** Launch: 10 users, at most 1 API request a second, one capture at a time (evidence: owner-only, no production deployment authorized). At 100x: 1,000 users, 50 API requests a second, 20 concurrent captures (assumption).
- **NFR-2 Latency.** API reads under 300 ms at p95 and writes under 500 ms at p95; landing LCP under 2.5 s and INP under 200 ms at p75 on a mid-range phone; input feedback within 100 ms (evidence: the motion budget and the experience rules).
- **NFR-3 Availability.** 99.5% monthly for the deployed preview Worker (assumption).
- **NFR-4 Data volume.** One full meeting is at most 120 minutes of audio, about 100 MB in R2; transcript, minutes and actions about 1 MB in D1. At 100x with 30-day audio retention, R2 holds about 200 GB and D1 stays under 4 GB (assumption).
- **NFR-5 Retention.** Audio 30 days, transcript/minutes/actions 90 days, raw invitation payloads 7 days after event finalization; owners may shorten (evidence: PRD FR-A07).
- **NFR-6 Privacy and security.** Owner scoping on every row, verified-email guest grants only, no cross-owner data leak, secrets from environment variables only, no audio or transcript bodies in logs (evidence: the PRD and the scaffold skill).
- **NFR-7 Accessibility and layout.** WCAG 2.2 AA; CLS under 0.1; reflow at 320 px and 200% zoom; touch targets 44 px on phones (evidence: the design accessibility rules).
- **NFR-8 JavaScript budget.** The landing's first-route JavaScript is at most 150 KB gzip before the lazy three.js chunk; three.js is a separate lazy chunk (evidence: the motion budget).

## Assumptions

- Cloudflare Containers is the capture runtime (the handoff rules out any managed capture or VM fallback), but it needs a higher account plan and owner approval; G0 stays blocked until then.
- Cloudflare Email Routing/Email Workers is the inbound mail path; the agent domain and routing need owner approval and are not configured.
- Workers AI model ids for transcription and generation, and the Vectorize dimension, are pinned only after real-input validation.
- The owner approves the final terms, privacy, disclosure, retention and contact copy before any live use.

## Out of scope

- Real audio capture, real transcription, minutes or RAG generation against real meetings.
- Real outbound recap or sign-in email; the deployed Worker runs the dev transport until `MAILYSEND_API_KEY` is set with owner approval.
- DNS or agent-domain configuration, inbound mail routing, Cloudflare provisioning, deploy, any paid runtime test, remote push or PR merge.
- Google Calendar synchronization, Zoom, Teams, video, a general mailbox or IMAP, and autonomous web/email tools.
- Billing, pricing, checkout, subscriptions and any paid plan (durable non-goal).

## Open questions for architecture

- Where the capture, processing and delivery state lives (Durable Objects, Queues, Workflows, R2) and how it degrades honestly while capture is off.
- How the personal-agent schema extends the existing foundation migration without breaking the frozen contracts.
- How the guest read-only view and the recap source link enforce a scoped, verifiable grant.
