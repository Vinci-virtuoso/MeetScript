---
id: 022
title: Inbox and organizer approval for MeetScript
status: blocked
deps: [016]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/inbox.test.ts && npx playwright test tests/e2e/inbox.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-5]
screens: [S-19]
skills: [db, api, authz, frontend, app-shell]
---
# 022 - Inbox and organizer approval for MeetScript

## Context
The agent's inbox: received invitations with their states, the owner binds an invitation to a workspace, reviews the approved recipients and approves or rejects it. A malformed, ambiguous or untrusted invitation is held as needs review and never joins. The deterministic email/ICS parser is built offline against fixtures; real inbound mail routing is blocked until the owner approves the domain. Follow the architecture sections 3 and 4 and the design's S-19 artboard. Realizes FR-5.

## Acceptance criteria (Gherkin)
- **Given** the Inbox **when** it renders **then** it lists the caller's invitations with received, needs-approval, accepted, rejected, invalid and cancelled states; `default`, `accepted`, `invalid`, `empty`, `loading` and `error` render as the mockup draws them.
- **Given** an invitation from a new organizer **when** the owner approves it **then** `POST /api/inbox/:id/approve` records the organizer identity, workspace, event revision, consent policy and recipient-list version, and binds it to the chosen workspace.
- **Given** an invitation with two Meet links, an unsupported repeat rule or an unsafe attachment **when** it is parsed **then** it is held as `invalid` or needs review and never joins; a spoofed sender or an attendee address alone never grants authority.
- **Given** a duplicate delivery **when** it arrives **then** the `(agent, fingerprint)` unique index dedupes it and no second invitation is created.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/inbox.ts` (`GET /api/inbox`, `POST /api/inbox/:id/approve`, `POST /api/inbox/:id/reject`) behind `requireUser()` and `can("inbox.write")`; `src/schemas/inbox.ts` (zod); list all in `ROUTES`.
- `src/db/inbox.ts` (owner-scoped, the fingerprint unique index); `src/lib/invitation-parse.ts` (deterministic MIME/ICS normalization, no language model in the authority path).
- `src/pages/app/inbox/index.astro` under the `App` layout with `src/components/InboxPage.tsx` (a two-pane triage list and detail).
- `tests/worker/inbox.test.ts` covers the parse matrix, dedupe, owner scope and the approval record; `tests/e2e/inbox.spec.ts` forces each state with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the page before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-19 state and viewport under `evidence/022/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:12:41+00:00)
