---
id: 028
title: Honest return loops for MeetScript: continue card, reminder opt-in, share link
status: blocked
deps: [017, 025, 027]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/return-loops.test.ts && npx playwright test tests/e2e/return-loops.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*"]
realizes: [FR-MOTION-4]
screens: []
skills: [motion, email]
---
# 028 - Honest return loops for MeetScript: continue card, reminder opt-in, share link

## Context
The motion skill's FR-MOTION-4, as product work. Three honest loops only: home opens on the user's last saved meeting (the continue card); the recap-failure reminder is an opt-in on Account sent through the email seam; the recap email's source link opens the meeting read-only for that verified recipient. None of the forbidden patterns: no exit-intent popup, no blocked back navigation, no confirm-shaming copy, no fake scarcity or live counters. Follow the motion skill and the PRD FR-MOTION-4. The landing motion itself is tickets 030, 031, 032 and 015.

## Acceptance criteria (Gherkin)
- **Given** a returning user **when** they open Home **then** the continue card is the meeting they worked on last, ready to continue, or the live capture when one runs.
- **Given** the recap-failure reminder **when** the user has not turned it on **then** no email is sent; when they turned it on, exactly one notification is sent through `createEmailProvider(env).send` for a real failure of their own data.
- **Given** the recap source link **when** a verified recipient opens it **then** the meeting opens read-only (FR-10) with the primary action; no public link or audio URL exists.
- **Given** the product **when** the motion check runs **then** it has no exit-intent popup, no `beforeunload` outside a form with unsaved input, no confirm-shaming copy and no fake scarcity or live counter.
- **Given** the loops at 390 px and 1280 px **when** axe runs **then** there is no serious violation.

## Implementation notes
- Wire the continue card into `src/components/Home.tsx` (ticket 017), the opt-in into `src/components/Account.tsx` (ticket 027), and the share link into the recap render (ticket 024) and the guest route (ticket 025). This ticket touches only the loop wiring, not the screens' layout.
- `tests/worker/return-loops.test.ts` covers the one-notification invariant and the opt-in gate; `tests/e2e/return-loops.spec.ts` walks the three loops with mocked responses and the motion check reads the build for the forbidden patterns.
- Read the vendored motion skills by path (text only); the motion skill wins where they differ.

## Evidence
The vitest and Playwright output in the ticket log is the proof. No new screens: the loops render inside the screens of tickets 017, 025 and 027.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:13:11+00:00)
