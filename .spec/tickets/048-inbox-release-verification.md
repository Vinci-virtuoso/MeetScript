---
id: 048
title: Record inbox remediation evidence and remaining release decisions
status: ready
deps: [044, 045, 046, 047]
verify: "test -s .spec/inbox-remediation-release.md"
budget: 8
owns_outputs: [".spec/inbox-remediation-release.md"]
scope_out: [".spec/design/*", ".lavish/design.html", "wrangler.jsonc", "scripts/deploy.sh"]
realizes: [FR-4, FR-5, FR-6, FR-11]
screens: []
---
# 048 — Inbox release verification and decision record

## Acceptance
- Write `.spec/inbox-remediation-release.md`. Collect the focused regression evidence from tickets 044–047: source commits, commands, results and any unverified behavior. The factory-generated final verification ticket runs the full suite after this release note and records its result there. Do not run that full suite twice or weaken assertions.
- In the release note, account for every one of the 28 numbered items in `.lavish/audit-source-validation.html`: fixed with evidence, proposed deferral with rationale, or needs separate verification. Review auth/session and guest-access items first; record any owner decisions and unresolved release blockers. An automated build pass cannot accept risk. Do not start unrelated repairs in this verification ticket; draft separate tickets when triage requires fixes.
- Document a read-only first-cron impact check and the required production safeguards: correct scoped zone ID/token, default and production dev mail peek off, capture off, routing-rule headroom, retention impact, monitoring and a rollback plan. Do not query or change production, set credentials, migrate, deploy or create routing rules in this ticket.
- Prepare a deferred post-approval smoke checklist for two controlled test accounts: live Google Calendar delivery to the right owner, duplicate prevention, organizer update/cancellation and owner review, persisted ownership, routing cleanup and editable Join preview without actual joining. Clearly label the smoke test unrun until explicitly authorized and performed.
- After the build: independent defensive source re-review of the changed code. Deployment remains a separate owner approval.
