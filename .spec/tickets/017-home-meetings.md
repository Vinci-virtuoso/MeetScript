---
id: 017
title: Home overview and meetings library for MeetScript
status: blocked
deps: [016]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/home-meetings.test.ts && npx playwright test tests/e2e/home-meetings.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-2, FR-3]
screens: [S-10, S-13]
skills: [db, api, authz, frontend, app-shell]
---
# 017 - Home overview and meetings library for MeetScript

## Context
The product content of Home (the continue card on the last meeting or the live capture, recent minutes, open actions, the next scheduled meeting, the usage line) and the Meetings library (search and filter every accessible meeting, 25 rows a page with a count). Ticket 014 already built the home page shell and its first-run/empty/loading/error states; this ticket adds `/api/home` and `/api/meetings` and the default content. Follow the architecture sections 3 and 4 and the design's S-10 and S-13 artboards. Realizes FR-2 and FR-3.

## Acceptance criteria (Gherkin)
- **Given** a signed-in user with meetings **when** they open `/app` **then** the default state shows the continue card on the last meeting, recent minutes, open actions, the next occurrence and the usage line, from `GET /api/home`.
- **Given** a signed-in user with no meetings **when** they open `/app` **then** the first-run or empty state shows the one next step, as ticket 014 drew it.
- **Given** the Meetings page **when** it renders **then** it lists the caller's meetings with date, duration, status and access, newest first, 25 rows a page with page links and a count; the search and status/access filters keep their values in the URL.
- **Given** the Meetings page **when** a filter has no match **then** the no-results state names the filter and offers Clear filters; a failed load shows the error state with Retry; a slow load shows the skeleton rows; the offline bar shows when the read fails with no cached data.
- **Given** `GET /api/meetings` **when** called by another user **then** it answers only the caller's rows and a meeting another user owns answers 404.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/home.ts` and `src/server/routes/meetings.ts` behind `requireUser()`; `src/schemas/home.ts` and `src/schemas/meetings.ts` (zod for the list query and the cursor); list both in `ROUTES`.
- `src/components/Home.tsx` (the continue card, recent minutes, actions, next occurrence, usage) and `src/pages/app/meetings/index.astro` with `src/components/MeetingsList.tsx`; the Home shell states from ticket 014 stay unchanged.
- Repositories: `src/db/meetings.ts` (`list`, `count`, `find`, `search`) with the cursor index, owner-scoped.
- `tests/worker/home-meetings.test.ts` covers the payload, pagination and owner scope; `tests/e2e/home-meetings.spec.ts` forces each state with mocked responses and saves a screenshot per state and viewport.
- Run the `better-interface` skill on the two screens before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per screen, state and viewport under `evidence/017/`, named by the factory rule (`S-10`, `S-13`). The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:12:14+00:00)

## Blocked
verify failed: npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/home-meetings.test.ts && npx playwright test tests/e2e/home-meetings.spec.ts
Failure lines:
 ❯  worker  tests/worker/home-meetings.test.ts (2 tests | 2 failed) 19ms
   × requires sign-in for GET /api/home 16ms
   × requires sign-in for GET /api/meetings 1ms
 FAIL   worker  tests/worker/home-meetings.test.ts > requires sign-in for GET /api/home
 FAIL   worker  tests/worker/home-meetings.test.ts > requires sign-in for GET /api/meetings
AssertionError: expected 404 to be 401 // Object.is equality
 Test Files  1 failed (1)
      Tests  2 failed (2)
---
Last lines:
 ❯ tests/worker/home-meetings.test.ts:11:27
      9|   await waitOnExecutionContext(ctx);
     10|
     11|   expect(response.status).toBe(401);
       |                           ^
     12|   expect(await response.json()).toMatchObject({
     13|     error: "unauthorized",

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯


 Test Files  1 failed (1)
      Tests  2 failed (2)
   Start at  05:02:31
   Duration  5.03s (transform 1.54s, setup 361ms, import 3.48s, tests 19ms, environment 0ms) (attempt 2, 2026-12-10T05:02:37+00:00)
