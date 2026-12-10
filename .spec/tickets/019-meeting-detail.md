---
id: 019
title: Meeting detail for MeetScript: cited minutes, transcript, audio, actions, recap
status: blocked
deps: [016, 018]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/meeting-detail.test.ts && npx playwright test tests/e2e/meeting-detail.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-4, FR-7, FR-9, FR-10]
screens: [S-14]
skills: [db, api, authz, frontend, app-shell]
---
# 019 - Meeting detail for MeetScript: cited minutes, transcript, audio, actions, recap

## Context
The meeting detail page: the status strip (the lifecycle states from ticket 018), the Minutes, Transcript, Audio, Actions and Recap tabs, the receipt stubs that open the exact transcript segment, the versioned transcript, the audio player that seeks only on request, and the guest read-only state. Follow the architecture sections 3 and 4 and the design's S-14 artboard (all states). Realizes FR-4 (the status strip states), FR-7, FR-9 (the Recap tab) and FR-10 (the guest state UI).

## Acceptance criteria (Gherkin)
- **Given** a meeting **when** the detail page renders **then** the status strip shows the real lifecycle and Stop is a real button in the strip; `recording`, `waiting`, `processing`, `partial` and `auth-required` states render as the mockup draws them.
- **Given** the Minutes tab **when** it renders **then** every factual line carries a receipt stub that opens the exact transcript segment, and a section with no evidence says "No evidence found".
- **Given** the Transcript tab **when** the user selects a source chip **then** the exact segment is highlighted and playback starts only when the user asks; `transcript` renders with search and Unknown speaker.
- **Given** the Audio tab **when** it renders **then** playback is authorized, seek is labelled, and retention-expired audio says so while the transcript stays.
- **Given** the Recap tab **when** it renders **then** each recipient's delivery state (queued, accepted by the provider, delivered with evidence, failed, suppressed) is shown with Retry on failed sends.
- **Given** the guest state **when** a verified recipient opens the meeting **then** it renders read-only with no audio URL, no workspace membership and no other meeting.
- **Given** `default`, `empty`, `loading` and `error` states at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- Routes: `GET /api/meetings/:id`, `GET /api/meetings/:id/transcript`, `GET /api/meetings/:id/recaps` behind `requireUser()` and `can("meeting.read")`; the guest state reads `GET /api/guest/meetings/:id` (ticket 025 provides the backend). List every route in `ROUTES`.
- `src/pages/app/meetings/[id].astro` under the `App` layout with `src/components/MeetingDetail.tsx`; tabs keep the URL (`?tab=transcript`) so back and reload hold.
- Repositories: `src/db/transcripts.ts`, `src/db/minutes.ts`, `src/db/actions.ts` (read paths), owner-scoped.
- `tests/worker/meeting-detail.test.ts` covers the versioned reads and owner scope; `tests/e2e/meeting-detail.spec.ts` forces each state with mocked responses and saves a screenshot per state and viewport.
- Run the `better-interface` skill on the page before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-14 state and viewport under `evidence/019/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T05:10:30+00:00)
