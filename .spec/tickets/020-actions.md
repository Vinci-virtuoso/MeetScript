---
id: 020
title: Actions page for MeetScript: review, edit, complete, conflicts
status: blocked
deps: [016, 019]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/actions.test.ts && npx playwright test tests/e2e/actions.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-7]
screens: [S-17]
skills: [db, api, authz, frontend, app-shell]
---
# 020 - Actions page for MeetScript: review, edit, complete, conflicts

## Context
The Actions page: review open actions, edit an action in the drawer (owner, due date, notes), complete an action with Undo, and resolve a revision conflict by showing both versions instead of overwriting. Follow the architecture sections 3 and 6 and the design's S-17 artboard. Realizes FR-7.

## Acceptance criteria (Gherkin)
- **Given** the Actions page **when** it renders **then** it lists actions filtered to Open with owner, due date, status and source.
- **Given** an action **when** the user edits it in the drawer and saves **then** `PATCH /api/actions/:id` validates the fields, the edit is optimistic with Undo in the toast, and a completed action stays complete after a refresh.
- **Given** a newer change by someone else **when** the user saves **then** the answer is 409 with both versions and the conflict state lets them keep theirs or take the newer one; nothing is silently overwritten.
- **Given** a filter with no match **when** the page renders **then** the no-results state offers Clear filters; `empty`, `loading` and `error` states render as the mockup draws them.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/actions.ts` (`GET /api/actions`, `PATCH /api/actions/:id`) behind `requireUser()` and `can("action.write")`; `src/schemas/actions.ts` (zod with `revision`); list both in `ROUTES`.
- `src/db/actions.ts` (`list`, `count`, `find`, `update`) with the owner and status index; `update` compares `revision` and answers 409 `conflict`.
- `src/pages/app/actions/index.astro` under the `App` layout with `src/components/ActionsPage.tsx`; the edit drawer is a `Sheet` with focus trapping and Escape.
- `tests/worker/actions.test.ts` covers validation, the revision conflict and owner scope; `tests/e2e/actions.spec.ts` forces `default`, `empty`, `no-results`, `editing`, `conflict`, `loading` and `error` with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the page before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-17 state and viewport under `evidence/020/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:12:30+00:00)
