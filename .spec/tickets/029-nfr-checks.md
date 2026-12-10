---
id: 029
title: NFR checks and the frozen contract for MeetScript
status: blocked
deps: [019, 023, 024]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/nfr.test.ts && npx vitest run --project unit tests/unit/contract.test.ts && bash scripts/load-check.mjs && bash scripts/budget-check.mjs"
budget: 4
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts"]
realizes: [NFR-1, NFR-2, NFR-3, NFR-4, NFR-5, NFR-6, NFR-7, NFR-8]
screens: []
skills: [scaffold, db, api, motion]
---
# 029 - NFR checks and the frozen contract for MeetScript

## Context
Measurable checks for the eight NFRs and the frozen API contract. `scripts/load-check.mjs` runs a small load against the local Worker and asserts the p95 targets of NFR-2; `scripts/budget-check.mjs` reads the build output and asserts the landing JavaScript budget of NFR-8; the query-plan test checks each fast query of the architecture section 4 against `EXPLAIN QUERY PLAN`; the contract test checks `GET /api/openapi.json` lists every route of section 3 with its schemas. Follow the PRD NFR-1 to NFR-8 and the architecture sections 3, 4, 5 and 9.

## Acceptance criteria (Gherkin)
- **Given** the local Worker **when** `load-check.mjs` runs **then** `/api/me` and `/api/meetings` answer under 300 ms at p95 and `/api/meetings` (POST) settles under 500 ms.
- **Given** the production build **when** `budget-check.mjs` runs **then** the landing's JavaScript before the lazy three.js chunk is at most 150 KB gzip and three.js is a separate lazy chunk.
- **Given** the query-plan test **when** it runs **then** every query of section 4 uses an index and no full scan (NFR-4).
- **Given** the contract test **when** it runs **then** `GET /api/openapi.json` lists every route of section 3 with its request and response schemas.
- **Given** the route tests **when** they run **then** a row another user owns answers 404 and a foreign-origin write answers 403 (NFR-6).

## Implementation notes
- The cron reconciler schedule (`*/5 * * * *`) lives in `wrangler.jsonc` (ticket 001 extends it in ticket 023).
- Retention cleanup runs in the same cron and deletes audio older than 30 days and transcript/minutes older than 90 days per the workspace policy (NFR-5).

## Evidence
The vitest and script output in the ticket log is the proof. No screens in this ticket.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:13:15+00:00)
