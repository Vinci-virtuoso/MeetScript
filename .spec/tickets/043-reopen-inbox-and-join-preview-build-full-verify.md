---
id: 043
title: Inbox and Join preview build: full verify after tickets 038-042
status: doing
deps: [038, 039, 040, 041, 042]
verify: "npm run verify"
scope_out: []
---
# 043 Reopened build

## Why
Inbox and Join preview build: full verify after tickets 038-042

## Acceptance criteria
- The full suite `npm run verify` passes.
- Do not weaken or skip a test.

## Verification
`npm run verify` exited 0: 378 Vitest tests and 374 Playwright tests passed. The production dependency audit found 0 vulnerabilities.

## First failure (resolved)
verify failed: npm run verify
Failure lines:
 ❯  unit  tests/unit/deploy.test.ts (5 tests | 1 failed) 27ms
     × keeps both deploy envs on distinct custom-domain origins 7ms
 FAIL   unit  tests/unit/deploy.test.ts > deploy sequence > keeps both deploy envs on distinct custom-domain origins
AssertionError: expected 'src/worker.ts' to be undefined
 Test Files  1 failed | 38 passed (39)
      Tests  1 failed | 377 passed (378)
---
Last lines:
 ❯ tests/unit/deploy.test.ts:62:22
     60|       env: Record<string, { name: string; routes?: { pattern: string; …
     61|     };
     62|     expect(cfg.main).toBeUndefined();
       |                      ^
     63|     expect(cfg.assets).toBeUndefined();
     64|     expect(cfg.env.preview).toBeTruthy();

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 38 passed (39)
      Tests  1 failed | 377 passed (378)
   Start at  07:37:44
   Duration  147.78s (transform 19.88s, setup 70.51s, import 20.36s, tests 23.69s, environment 7ms) (attempt 2, 2026-12-12T07:40:12+00:00)
