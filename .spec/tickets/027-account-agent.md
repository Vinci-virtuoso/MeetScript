---
id: 027
title: Account agent and recap-failure notifications for MeetScript
status: blocked
deps: [016, 010]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/agent-prefs.test.ts && npx playwright test tests/e2e/account-agent.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-12]
screens: [S-11]
skills: [db, api, authz, frontend, app-shell, email]
---
# 027 - Account agent and recap-failure notifications for MeetScript

## Context
The account page's product content: the user's agent card and the recap-failure email opt-in ("Email me when a recap cannot be sent"), a switch off by default for new users, sent through the email seam only after the owner approves outbound mail. Ticket 014 already built the account page shell (profile, sessions, sign out everywhere); this ticket adds the agent card and the opt-in. Follow the architecture sections 3 and 7 and the design's S-11 artboard. Realizes FR-12.

## Acceptance criteria (Gherkin)
- **Given** the Account page **when** it renders **then** the agent card shows the address, name and status beside the profile and sessions; `default`, `loading` and `error` render as the mockup draws them.
- **Given** the recap-failure switch **when** a new user opens Account **then** it is off; when they turn it on **then** `PATCH /api/agent/prefs` stores it.
- **Given** a recap failure **when** it occurs **then** the notification goes through `createEmailProvider(env).send` only when the opt-in is on, and never otherwise.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/agent.ts` gains `PATCH /api/agent/prefs` behind `requireUser()` and `can("agent.write")`; `src/schemas/agent.ts` adds the prefs shape; list the route in `ROUTES`.
- `src/components/Account.tsx` (from ticket 014) gains the agent card and the `Switch`; the switch name describes the on state.
- `tests/worker/agent-prefs.test.ts` covers the default-off, the store and the owner scope; `tests/e2e/account-agent.spec.ts` forces each state with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the page before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-11 state and viewport under `evidence/027/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:13:07+00:00)
