---
id: 016
title: Agent identity, onboarding and workspace for MeetScript
status: blocked
deps: [007, 012]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/agent.test.ts && npx playwright test tests/e2e/agent-onboarding.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*", "src/db/users.ts"]
realizes: [FR-1]
screens: [S-12, S-18]
skills: [db, api, authz, frontend, app-shell]
---
# 016 - Agent identity, onboarding and workspace for MeetScript

## Context
One agent per user, created at onboarding. The user names the first workspace, approves the recording disclosure and sees the agent address. The Agent page shows the address, name, status, default workspace and organizer policy. This ticket adds the `agents` and `organizer_policies` migrations and repositories, the `/api/agent`, `/api/agent/organizers` and `/api/onboarding` routes, and the two screens. Follow the architecture sections 3 and 4 and the design's S-12 and S-18 artboards. Realizes FR-1.

## Acceptance criteria (Gherkin)
- **Given** a signed-in user without an agent **when** they open `/onboarding` **then** the default state shows the workspace name field and the disclosure checkbox; a missing name or unchecked consent shows the field error and keeps the input.
- **Given** a valid workspace name and consent **when** the user submits **then** `POST /api/onboarding` creates one agent and one workspace, records `consent_version`, and the user sees the agent address (the `invitation` state when they arrived from an invitation).
- **Given** a second onboarding attempt **when** it runs **then** it does not create a second agent and returns the existing agent.
- **Given** the Agent page **when** it renders **then** it shows the address, name, status, default workspace and the organizer policy, in `default`, `setup-required`, `suspended`, `empty`, `loading` and `error` states as the mockup draws them.
- **Given** `GET /api/agent` **when** called by another user or without a token **then** it answers 404 or 401 and never reveals another user's agent.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- Migrations `0014_agents.sql` and `0015_organizer_policies.sql`; `src/db/agents.ts`, `src/db/organizer-policies.ts` in the shape of `src/db/splits.ts` (every query filters by the owner).
- `src/schemas/agent.ts` (zod), `src/server/routes/agent.ts` (GET/PATCH `/api/agent`, GET `/api/agent/organizers`, POST `/api/onboarding`) behind `requireUser()` and `can()`; list every route in `ROUTES`.
- `src/pages/onboarding/index.astro` and `src/pages/app/agent/index.astro` under the `App` layout, with `src/components/Onboarding.tsx` and `src/components/AgentPage.tsx` islands (`apiFetch`, `data-ready`, `ErrorBoundary`).
- `tests/worker/agent.test.ts` covers the owner scope, the one-agent invariant and the routes; `tests/e2e/agent-onboarding.spec.ts` forces each state with mocked responses and saves a screenshot per state and viewport.
- Run the `better-interface` skill on the two screens before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per screen, state and viewport under `evidence/016/`, named by the factory rule (`S-12`, `S-18`). The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:12:08+00:00)

## Blocked
verify failed: npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/agent.test.ts && npx playwright test tests/e2e/agent-onboarding.spec.ts
Failure lines:
 ❯  worker  tests/worker/agent.test.ts (1 test | 1 failed) 37ms
   × creates one agent and workspace, records consent, and returns the same records on retry 36ms
 FAIL   worker  tests/worker/agent.test.ts > creates one agent and workspace, records consent, and returns the same records on retry
AssertionError: expected 404 to be 201 // Object.is equality
 Test Files  1 failed (1)
      Tests  1 failed (1)
---
Last lines:
 ❯ tests/worker/agent.test.ts:25:26
     23|
     24|   const created = await onboard("Product team");
     25|   expect(created.status).toBe(201);
       |                          ^
     26|   const first = await created.json<{ agent: { id: string; address: str…
     27|   expect(first.agent.address).toMatch(/^[^@]+@[^@]+$/);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  04:59:20
   Duration  4.86s (transform 1.37s, setup 275ms, import 3.29s, tests 37ms, environment 0ms) (attempt 2, 2026-12-10T04:59:25+00:00)
