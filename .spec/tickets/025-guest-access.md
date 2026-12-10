---
id: 025
title: Guest access via verified email for MeetScript
status: blocked
deps: [024]
verify: "npm run dev:vars && npm run build && npm run db:migrate && npx vitest run --project worker tests/worker/guest.test.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "src/site.ts", "src/layouts/*", "src/server/auth/*"]
realizes: [FR-10]
screens: []
skills: [db, api, authz, email]
---
# 025 - Guest access via verified email for MeetScript

## Context
The server side of the share loop: a recap source link resolves through a verified-email sign-in to a scoped, per-meeting guest grant, and the meeting opens read-only. A forwarded link or knowledge of an email address alone grants nothing; a recipient without a grant gets the neutral not-found page. The guest UI state is built by ticket 019; this ticket provides the grant verification and the read-only endpoint. Follow the architecture sections 3, 4 and 7 and the PRD FR-10. Realizes FR-10.

## Acceptance criteria (Gherkin)
- **Given** a grant token in a source link **when** the recipient verifies their email **then** `GET /api/guest/meetings/:id` answers the meeting and minutes read-only for an unexpired, unrevoked grant that matches the verified identity.
- **Given** a recipient without a grant, a wrong email, an expired or a revoked grant **when** they open the link **then** the answer is 404 `not_found` and the neutral not-found page shows; no hidden meeting is confirmed.
- **Given** the guest endpoint **when** called **then** it never answers an audio URL, never lists other meetings and never implies a workspace membership.
- **Given** a revocation **when** it happens **then** later link access is blocked at once.

## Implementation notes
- `src/db/guest-grants.ts` (the token-hash unique index, expiry and revocation); `src/server/routes/guest.ts` (`GET /api/guest/meetings/:id`, and the link-resolution helper) behind a grant cookie and `can("guest.read")`; list the route in `ROUTES`.
- The grant token is single-use per verification, verified through the auth skill's email-code path; the recap email carries the link (ticket 024 renders it).
- `tests/worker/guest.test.ts` covers the grant matrix: verified/wrong/expired/revoked, the no-audio invariant and the 404 shape.
- No screens in this ticket: the guest UI state is built and screenshotted by ticket 019.

## Evidence
The vitest output in the ticket log is the proof. No screenshots: the guest state's screenshot is owned by ticket 019.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:12:56+00:00)
