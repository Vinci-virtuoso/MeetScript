---
id: 049
title: Inbox remediation: final release verification
status: ready
deps: [048]
verify: "npm run verify"
scope_out: [".spec/design/*", ".lavish/design.html", "src/**", "migrations/**", "scripts/deploy.sh", "wrangler*.jsonc"]
---
# 049 Reopened build

## Why
Inbox remediation: final release verification

## Acceptance criteria
- The full suite `npm run verify` passes.
- Do not weaken or skip a test. Record the full verification result in `.spec/inbox-remediation-release.md`.
- This is local release verification. Do not deploy, contact external targets or vendors, attempt vulnerability replay, touch production data or credentials, or implicitly accept an open risk.
