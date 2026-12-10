---
id: 018
title: Join a meeting from a pasted link for MeetScript
status: doing
deps: [016, 017]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/join.test.ts && npx playwright test tests/e2e/join.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-4]
screens: [S-15]
skills: [db, api, authz, frontend, app-shell]
---
# 018 - Join a meeting from a pasted link for MeetScript

## Context
The Join meeting dialog and the capture lifecycle state machine. The user pastes a Google Meet link, keeps Now or chooses Scheduled, picks access, duration and recipients, and confirms consent. `POST /api/meetings` validates everything before any write; while `CAPTURE_ENABLED` is not `"true"`, the dialog shows the honest "capture is unavailable" state before any input and writes nothing. Follow the architecture sections 3, 5 and 6 and the design's S-15 artboard. Realizes FR-4; the meeting detail status strip comes in ticket 019.

## Acceptance criteria (Gherkin)
- **Given** the Join dialog **when** it opens **then** it shows the URL field, Now/Scheduled, access, duration, recipients and the consent checkbox; while capture is off the unavailable state says so before any input.
- **Given** a link that is not a Google Meet link **when** the user submits **then** the field error shows "Use a Google Meet link such as https://meet.google.com/abc-defg-hij." and nothing is written.
- **Given** a valid link and consent **when** the user submits while capture is off **then** the answer is 503 `capture_unavailable`, the honest state shows, and no meeting row is written.
- **Given** a valid link and consent **when** the user submits with a chosen scheduled time **then** `POST /api/meetings` validates the timezone and duration cap and, with capture on, creates one meeting and one occurrence; a duplicate active link links to the meeting in progress; exhausted limits explain the reset date.
- **Given** the lifecycle **when** a meeting state changes **then** the state machine only allows the transitions the domain defines and the status strip reads the server's state.
- **Given** every dialog state at 390 px and 1280 px **when** axe runs **then** there is no serious violation, focus moves to the title, Escape closes and returns focus to the trigger, and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/meetings.ts` (POST) behind `requireUser()` and `can("meeting.write")`; `src/schemas/join.ts` reuses the domain's `normalizeMeetUrl` shape; `src/server/coordinator/capture.ts` declares the lifecycle transitions and the `CAPTURE_ENABLED` gate.
- `src/components/JoinDialog.tsx` as a `Dialog` island with `data-ready`, `ErrorBoundary`, optimistic submit and rollback; the status strip component `src/components/StatusStrip.tsx` is shared with ticket 019.
- `tests/worker/join.test.ts` covers the URL validation, the unavailable gate, the transition rules and the quota states; `tests/e2e/join.spec.ts` forces `default`, `scheduled`, `error`, `quota`, `duplicate`, `unavailable`, `loading` and `success` with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the dialog before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-15 state and viewport under `evidence/018/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
- Required dependencies 016 and 017 are both blocked. This checkout has no onboarding completion flow, no `GET /api/home` implementation for the populated S-15 backdrop, and no `src/server/routes/meetings.ts` module to extend with POST. Complete those dependencies before building 018 rather than rebuilding them in this ticket.
- The URL error acceptance criterion requires the exact sentence `Use a Google Meet link such as https://meet.google.com/abc-defg-hij.` The approved S-15 error artboard adds a comma after `link` and a second sentence about Zoom and Teams. The architecture requires the artboard copy verbatim. Decide which copy is binding before building the dialog.
