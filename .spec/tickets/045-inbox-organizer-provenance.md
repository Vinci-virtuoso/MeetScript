---
id: 045
title: Require trustworthy sender provenance or owner review for changes to approved invites
status: doing
deps: [044, 038]
verify: "npx vitest run --project worker tests/worker/inbox-organizer-provenance.test.ts tests/worker/inbox-updates.test.ts tests/worker/inbound-email.test.ts"
budget: 8
owns_outputs: ["tests/worker/inbox-organizer-provenance.test.ts"]
requires_outputs: ["src/server/inbound-email.ts"]
scope_out: [".spec/design/*", ".lavish/design.html", "wrangler.jsonc", "scripts/deploy.sh"]
realizes: [FR-5, FR-6]
screens: []
---
# 045 — Do not treat claimed organizer identity as authority

Source-review item **12**, audit run 5: `inbox-calendar-update-trusts-claimed-organizer-address`. Source confirms the application trust gap, not what Cloudflare accepts in production.

## Acceptance
- Visible `From`, calendar organizer, calendar UID and message-supplied authentication headers are not proof of authority. Separate claimed identity from trusted provenance in the parser/ingestion contract and remove misleading verification labels.
- If no documented, independently trustworthy delivery signal can bind the sender to the organizer or an authorized delegate, default to **owner review**. An unverified update/cancellation may be shown as a clearly labelled pending proposal; it cannot silently mutate a prior approval, invalidate its schedule, or replace the canonical record. An owner can explicitly accept or dismiss it. Do not base release on an undocumented Cloudflare header or an assertion from the raw email.
- A trusted or owner-accepted change matches only the intended owner and event series. A reschedule requires fresh approval; a confirmed cancellation retires the schedule once. Stale and duplicate changes stay harmless. First invitations still arrive pending approval; nothing starts capture.
- Tests exercise policy decisions with typed trusted/unknown fixture inputs and owner decisions; no forged-email examples, provider calls, or attempts to bypass transport checks.

## Evidence
- `evidence/045/first-failure.txt`
- `evidence/045/verify.txt`
- `evidence/045/proposal-390.png`
- `evidence/045/proposal-1280.png`
