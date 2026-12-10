---
id: 024
title: Recap delivery and delivery settings for MeetScript
status: blocked
deps: [019, 010]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/delivery.test.ts && npx playwright test tests/e2e/delivery.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-9]
screens: [S-25]
skills: [db, api, authz, frontend, app-shell, email]
---
# 024 - Recap delivery and delivery settings for MeetScript

## Context
The delivery outbox and settings: after processing, each organizer-approved recipient gets one individual recap email; the Recap tab and the Delivery settings page show queued, provider-accepted, delivered (with evidence), failed and suppressed states, with Retry on failure. The delivery runs through the email seam with an idempotency key, never a raw mail API. Follow the architecture sections 3 and 6 and the design's S-25 artboard. Realizes FR-9.

## Acceptance criteria (Gherkin)
- **Given** a processed meeting **when** the delivery workflow runs **then** one delivery row is created per approved recipient from one recap version, and each message goes through `createEmailProvider(env).send` with an `Idempotency-Key`.
- **Given** a retry **when** it runs within 24 hours **then** the provider delivers the notification once; a definitive failure shows the cause and Retry in the history.
- **Given** the Delivery settings page **when** it renders **then** it shows the approved recipient policy, sender setup, guest link access, suppressions and the delivery history; `default`, `empty`, `failed`, `loading` and `error` render as the mockup draws them.
- **Given** `GET /api/delivery` **when** called by another user **then** it answers only the caller's policy and history.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/delivery.ts` (`GET /api/delivery`, `PATCH /api/delivery`) behind `requireUser()` and `can("delivery.write")`; `src/schemas/delivery.ts` (zod); list both in `ROUTES`.
- `src/db/deliveries.ts` (owner-scoped, the retry index, the stable `send_intent_id`); `src/server/workflows/recap.ts` renders the recap artifact and enqueues `DELIVERY_QUEUE`.
- `src/pages/app/settings/delivery.astro` under the `App` layout with `src/components/DeliverySettings.tsx`.
- `tests/worker/delivery.test.ts` covers the per-recipient rows, the idempotency key, retry and owner scope; `tests/e2e/delivery.spec.ts` forces each state with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the page before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-25 state and viewport under `evidence/024/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:12:52+00:00)
