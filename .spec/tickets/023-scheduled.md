---
id: 023
title: Scheduled attendance for MeetScript
status: blocked
deps: [016, 018]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/scheduled.test.ts && npx playwright test tests/e2e/scheduled.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-6]
screens: [S-20]
skills: [db, api, authz, frontend, app-shell]
---
# 023 - Scheduled attendance for MeetScript

## Context
The Scheduled page: upcoming occurrences by day in the user's time zone, cancellation, conflict resolution, and the durable dispatch path that rechecks authority, membership and quotas before start and never depends on an open browser. Follow the architecture sections 3, 5 and 6 and the design's S-20 artboard. Realizes FR-6.

## Acceptance criteria (Gherkin)
- **Given** the Scheduled page **when** it renders **then** it lists occurrences by day in the user's time zone with scheduled, rescheduled, cancelled, conflict, missed and blocked states; `default`, `conflict`, `empty`, `loading`, `error` and `long-list` render as the mockup draws them.
- **Given** an occurrence **when** the user cancels it **then** `POST /api/scheduled/:id/cancel` fences the occurrence and releases unused reservations; a cancelled event removes the occurrence.
- **Given** two overlapping occurrences **when** they exist **then** the conflict state shows them for the user to resolve; no silent late attendance happens.
- **Given** dispatch **when** the start time is reached **then** the scheduler DO rechecks the latest event revision, membership, organizer approval, consent and quotas before any capture; a stale alarm cannot start a second bot.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/scheduled.ts` (`GET /api/scheduled`, `POST /api/scheduled/:id/cancel`) behind `requireUser()` and `can("schedule.write")`; `src/schemas/scheduled.ts` (zod); list both in `ROUTES`.
- `src/db/occurrences.ts` (owner-scoped, the due index, at most 100 occurrences in 90 days); `src/server/coordinator/scheduler.ts` (the per-agent DO alarm) and the cron reconciler.
- `src/pages/app/scheduled/index.astro` under the `App` layout with `src/components/ScheduledPage.tsx` and `src/components/calendar.tsx`.
- `tests/worker/scheduled.test.ts` covers timezone normalization, cancellation, conflicts and the at-most-one-bot race; `tests/e2e/scheduled.spec.ts` forces each state with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the page before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-20 state and viewport under `evidence/023/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T05:11:18+00:00)
