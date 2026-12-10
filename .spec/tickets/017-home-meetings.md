---
id: 017
title: Home overview and meetings library for MeetScript
status: blocked
deps: [016]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/home-meetings.test.ts && npx playwright test tests/e2e/home-meetings.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/layouts/*", "src/server/auth/*"]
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

## Decisions (binding, 2026-12-10, resolves the earlier block)
- Dependency 016 delivers onboarding first. Build after it; do not rebuild onboarding here.
- S-10 `sample`: add the public `/sample` row to `PAGES` in `src/site.ts` (this one row is in scope for 017: `auth: "public"`, `sitemap: true`, `publicNav: true`, `publicNavLabel: "Sample meeting"`, taking that label from the home row) and point the public "Sample meeting" links at `/sample`. Update the shell and SEO tests that list the PAGES rows.
- S-13 access filter: a second filter group in the same toolbar with the same chip component as the status filters (All, Private, Workspace), backed by `?access=`.
- S-13 offline with no data: show the artboard's offline bar above the S-13 `empty` layout, with the copy "You are offline. Meetings will load when you reconnect." With data, follow the offline artboard.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T05:10:06+00:00)
