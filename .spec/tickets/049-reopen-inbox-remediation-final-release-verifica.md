---
id: 049
title: Inbox remediation: final release verification
status: blocked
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

## Blocked
verify timed out after 60m: npm run verify
The run was cut off before it finished; this is not a test failure. Raise [build] verify_timeout_min in factory.toml.
Last lines before the cut:
  ✓  361 [motion] › tests/e2e/landing-typewriter.spec.ts:197:3 › live scene › the sample is still running once the scene reports live, even after a slow first render (22.0s)
  ✓  362 [motion] › tests/e2e/landing-typewriter.spec.ts:205:3 › live scene › the sample presses its keys, prints on the sheet, moves and returns the carriage, feeds the paper and counts (1.6m)
  ✓  363 [motion] › tests/e2e/landing-typewriter.spec.ts:248:3 › live scene › Type stops the sample at once and focuses the sheet (22.6s)
  ✓  364 [motion] › tests/e2e/landing-typewriter.spec.ts:261:3 › live scene › the paper stops the sample at once (28.4s)
  ✓  365 [motion] › tests/e2e/landing-typewriter.spec.ts:271:3 › live scene › any control stops the sample at once (26.3s) (attempt 2, 2026-12-14T19:28:52+00:00)
