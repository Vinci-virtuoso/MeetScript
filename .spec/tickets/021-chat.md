---
id: 021
title: Cited chat for MeetScript: ask across meetings with sources
status: blocked
deps: [016]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/chat.test.ts && npx playwright test tests/e2e/chat.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-8]
screens: [S-16]
skills: [db, api, authz, frontend, app-shell]
---
# 021 - Cited chat for MeetScript: ask across meetings with sources

## Context
The Chat page: ask a question across authorized meetings, the answer streams with source chips and a Sources panel, and no evidence means an explicit abstention, never a guess. The send key folds into a paper plane only after the server accepts the question; a failed request keeps the question and offers Retry. Follow the architecture sections 3 and 6 and the design's S-16 artboard. Realizes FR-8.

## Acceptance criteria (Gherkin)
- **Given** the Chat page **when** it renders **then** the empty state shows the scope chips and a sample question hint; `loading` and `error` render as the mockup draws them.
- **Given** a question **when** the user sends it **then** the answer streams with source chips and a Sources panel; the send key folds into a plane only after the server accepted the question, and a failed request keeps the question with Retry.
- **Given** a query with no evidence **when** it runs **then** the answer is an explicit abstention, never a guess, and the no-evidence state renders.
- **Given** Enter and Shift+Enter **when** the user types **then** Enter sends, Shift+Enter adds a line, and IME composition never sends.
- **Given** every state above at 390 px and 1280 px **when** axe runs **then** there is no serious violation, the thread is a log announced at sentence ends only, and the rendered pages carry no inline `style=` attribute.

## Implementation notes
- `src/server/routes/chat.ts` (`GET /api/chat/conversations`, `POST /api/chat/conversations`, `POST /api/chat` streaming) behind `requireUser()` and `can("chat.ask")`; `src/schemas/chat.ts` (zod); list all in `ROUTES`.
- `src/db/conversations.ts` and `src/db/messages.ts` owner-scoped; the retrieval reauthorizes every candidate against D1 before generation, in the architecture's shape (generation runs through Workers AI when enabled, else a labelled abstention fixture).
- `src/pages/app/chat/index.astro` under the `App` layout with `src/components/chat/ChatPage.tsx`, `Trace.tsx` and `Message.tsx`.
- `tests/worker/chat.test.ts` covers owner scope, abstention and the stream contract; `tests/e2e/chat.spec.ts` forces `default`, `empty`, `no-evidence`, `streaming`, `loading` and `error` with mocked responses and saves a screenshot per state.
- Run the `better-interface` skill on the page before the screenshot step and fix every HIGH finding.

## Evidence
One screenshot per S-16 state and viewport under `evidence/021/`, named by the factory rule. The vitest and Playwright output in the ticket log is the proof for axe.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T05:10:53+00:00)
