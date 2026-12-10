---
id: 026
title: Workspace controls for MeetScript: workspace, members, privacy, usage
status: blocked
deps: [016]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/workspaces.test.ts && npx playwright test tests/e2e/settings.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-11]
screens: [S-21, S-22, S-23, S-24]
skills: [db, api, authz, frontend, app-shell]
---
# 026 - Workspace controls for MeetScript: workspace, members, privacy, usage

## Context
The settings area: workspace name and owner controls, members and roles, privacy (retention, disclosure version, export, deletion with a typed confirmation), and usage (captured, reserved and remaining minutes, concurrency and duration caps, no paid plans). A member without the owner role sees the settings read-only. Follow the architecture sections 3 and 4 and the design's S-21 to S-24 artboards. Realizes FR-11.

## Acceptance criteria (Gherkin)
- **Given** the Workspace settings **when** an owner opens them **then** `default`, `loading` and `error` render; a member without the owner role sees the `no-permission` state with the reason.
- **Given** the Members page **when** an owner opens it **then** it lists verified members and roles; revocation asks for confirmation; `default`, `empty`, `revoke-confirm`, `loading` and `error` render.
- **Given** the Privacy page **when** an owner sets retention or reviews the disclosure **then** `PATCH /api/workspaces/privacy` validates the values; `default`, `delete-confirm`, `deletion-pending`, `loading` and `error` render.
- **Given** deletion **when** the owner types the workspace name and confirms **then** `POST /api/workspaces/delete` tombstones and fences reads and sends at once, and shows each cleanup step until it completes; a failed step shows Retry and never claims completion.
- **Given** the Usage page **when** it renders **then** it shows the operational limits with "Operational safety limits — no paid plans"; `default`, `exhausted`, `loading` and `error` render.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/workspaces.ts` (`GET/PATCH /api/workspaces`, `GET/POST /api/workspaces/members`, `GET/PATCH /api/workspaces/privacy`, `POST /api/workspaces/delete`, `GET /api/usage`) behind `requireUser()` and `can("workspace.write")`; `src/schemas/workspaces.ts` (zod); list all in `ROUTES`.
- `src/db/workspaces.ts` owner-scoped; deletion tombstones before any read or send resumes.
- `src/pages/app/settings/*.astro` under the `App` layout with the pill nav (Workspace, Members, Privacy, Usage, Delivery) and one component per page.
- `tests/worker/workspaces.test.ts` covers the role gate, validation, the tombstone fence and owner scope; `tests/e2e/settings.spec.ts` forces each state with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the four pages before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per screen, state and viewport under `evidence/026/`, named by the factory rule (`S-21` to `S-24`). The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:13:02+00:00)
