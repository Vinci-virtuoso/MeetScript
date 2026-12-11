---
id: 041
title: Reschedules and cancellations update the original invitation and its scheduled meeting
status: doing
deps: []
verify: "npx vitest run --project worker tests/worker/inbox-updates.test.ts tests/worker/inbox.test.ts"
budget: 8
scope_out: [".spec/design/*", ".lavish/design.html", "src/styles/*", "public/tokens.css", "src/worker.ts", "src/server/inbound-email.ts"]
owns_outputs: ["tests/worker/inbox-updates.test.ts"]
realizes: [FR-5]
screens: []
---
# 041 - One invitation per calendar event, kept current

## Context (reproduced 11 Dec 2026)
`ingestInvitation` (`src/db/inbox.ts`) dedupes only on the fingerprint
`method|uid|sequence|organizer|start` (`src/lib/invitation-parse.ts`). Feeding an invite, then the
same UID rescheduled (SEQUENCE 1, 14:00 -> 16:00), then `METHOD:CANCEL` (SEQUENCE 2) produced three
inbox rows: `needs_approval 14:00`, `needs_approval 16:00`, `cancelled`. The outdated 14:00 entry
stays approvable. Approval (`POST /api/inbox/:id/approve` in `src/server/routes/inbox.ts`) creates or
reuses a `meeting_events` row by `calendar_uid` and creates an occurrence.

Owner decision: update the existing invitation in place; if it was already approved, move or cancel
the scheduled meeting; **never** auto-approve a change.

## Acceptance criteria (Gherkin)
- **Given** a pending invitation for UID U, SEQUENCE 0 **when** a REQUEST for U with SEQUENCE 1 and a
  new time arrives **then** the inbox still has one row for U, showing the new time and title, state
  `needs_approval`, and the new sequence.
- **Given** an approved invitation for U with a scheduled occurrence **when** a higher-SEQUENCE
  REQUEST moves the time **then** the inbox row shows the new time and returns to `needs_approval`
  with a visible note that the organizer changed it; the existing occurrence is cancelled through the
  existing fenced cancel path (`cancelScheduledOccurrence` or the event cancel path), and nothing new
  is scheduled until the owner approves again.
- **Given** a pending or approved invitation for U **when** `METHOD:CANCEL` for U arrives **then** the
  same row becomes `cancelled`, any scheduled occurrence for U is cancelled, and approve answers 409.
- **Given** a message for U with a SEQUENCE lower than or equal to the stored one (out-of-order or
  duplicate) **then** nothing changes.
- **Given** a change for U from an organizer different from the stored organizer **then** it is not
  applied to the existing row; it is stored as its own `needs_approval` invitation flagged as a new
  organizer (no takeover of another organizer's meeting).
- **Given** two owners whose agents both received U **then** each owner's row changes independently;
  no cross-owner read or write.
- **Given** the inbox list API **then** every existing test in `tests/worker/inbox.test.ts` still passes.

## Implementation notes
- Look up an existing row by `(owner_id, agent_id, calendar_uid)` before inserting; keep the
  fingerprint unique index as the duplicate-delivery guard. If schema help is needed, add a migration
  with an index on `(agent_id, calendar_uid)`; do not drop existing indexes.
- Reuse the occurrence cancel helpers; do not add a second cancel path. Keep all queries owner-scoped.
- Inbox UI copy for the changed/cancelled note: reuse existing inbox components and the design's
  existing wording style; no new design tokens.

## Evidence
- `tests/worker/__snapshots__/inbox-updates.test.ts.snap`: inbox list responses showing the reschedule note, new time and cancellation.
- `evidence/041/first-failure.txt`: first run with the incomplete workspace fixture.
- `evidence/041/regression.txt`: original row duplication after fixing the fixture.
- `evidence/041/verify.txt`: both worker suites passing.
