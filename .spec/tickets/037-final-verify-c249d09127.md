---
id: 037
title: Make the full verification suite green
status: doing
deps: []
verify: "npm run verify"
scope_out: []
---
# 037 Full verification

## Why
Every ticket passed its own verify, but the full suite `npm run verify` failed after the last one. Find each failure below and fix its cause with the narrowest change. A test whose expectation is out of date against the approved behaviour is fixed in the test; a real regression is fixed in the code. Do not weaken or skip a test.

## Failure
Failure lines:
  ✘  348 [motion] › tests/e2e/landing-scene-ride.spec.ts:375:3 › the ride › caps the velocity skew at 7 degrees (23.8s)
  ✘  356 [motion] › tests/e2e/landing-typewriter.spec.ts:197:3 › live scene › the sample presses its keys, prints on the sheet, moves and returns the carriage, feeds the paper and counts (37.3s)
  ✘  357 [motion] › tests/e2e/landing-typewriter.spec.ts:197:3 › live scene › the sample presses its keys, prints on the sheet, moves and returns the carriage, feeds the paper and counts (retry #1) (36.8s)
  ✘  358 [motion] › tests/e2e/landing-typewriter.spec.ts:197:3 › live scene › the sample presses its keys, prints on the sheet, moves and returns the carriage, feeds the paper and counts (retry #2) (37.0s)
  ✘  359 [motion] › tests/e2e/landing-typewriter.spec.ts:231:3 › live scene › Type stops the sample at once and focuses the sheet (30.5s)
  ✘  360 [motion] › tests/e2e/landing-typewriter.spec.ts:231:3 › live scene › Type stops the sample at once and focuses the sheet (retry #1) (29.5s)
  ✘  361 [motion] › tests/e2e/landing-typewriter.spec.ts:231:3 › live scene › Type stops the sample at once and focuses the sheet (retry #2) (30.5s)
  ✘  362 [motion] › tests/e2e/landing-typewriter.spec.ts:244:3 › live scene › the paper stops the sample at once (30.2s)
  ✘  363 [motion] › tests/e2e/landing-typewriter.spec.ts:244:3 › live scene › the paper stops the sample at once (retry #1) (29.8s)
  ✘  364 [motion] › tests/e2e/landing-typewriter.spec.ts:244:3 › live scene › the paper stops the sample at once (retry #2) (28.6s)
  ✘  365 [motion] › tests/e2e/landing-typewriter.spec.ts:254:3 › live scene › any control stops the sample at once (30.2s)
  ✘  366 [motion] › tests/e2e/landing-typewriter.spec.ts:254:3 › live scene › any control stops the sample at once (retry #1) (29.6s)
  ✘  367 [motion] › tests/e2e/landing-typewriter.spec.ts:254:3 › live scene › any control stops the sample at once (retry #2) (28.7s)
  ✘  368 [motion] › tests/e2e/landing-typewriter.spec.ts:264:3 › live scene › the sample stops off-screen and in a hidden tab (29.1s)
  ✘  369 [motion] › tests/e2e/landing-typewriter.spec.ts:264:3 › live scene › the sample stops off-screen and in a hidden tab (retry #1) (29.8s)
  ✘  370 [motion] › tests/e2e/landing-typewriter.spec.ts:264:3 › live scene › the sample stops off-screen and in a hidden tab (retry #2) (29.3s)
    Error: expect(received).toBe(expected) // Object.is equality
    Error: Timeout 20000ms exceeded while waiting on the predicate
  5 failed
  1 flaky
---
Last lines:
        npx playwright show-trace test-results/landing-scene-ride-the-rid-828b7--velocity-skew-at-7-degrees-motion/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  Slow test file: [motion] › tests/e2e/landing-carousel.spec.ts (8.2m)
  Consider running tests from slow files in parallel. See: https://playwright.dev/docs/test-parallel
  5 failed
    [motion] › tests/e2e/landing-typewriter.spec.ts:197:3 › live scene › the sample presses its keys, prints on the sheet, moves and returns the carriage, feeds the paper and counts 
    [motion] › tests/e2e/landing-typewriter.spec.ts:231:3 › live scene › Type stops the sample at once and focuses the sheet 
    [motion] › tests/e2e/landing-typewriter.spec.ts:244:3 › live scene › the paper stops the sample at once 
    [motion] › tests/e2e/landing-typewriter.spec.ts:254:3 › live scene › any control stops the sample at once 
    [motion] › tests/e2e/landing-typewriter.spec.ts:264:3 › live scene › the sample stops off-screen and in a hidden tab 
  1 flaky
    [motion] › tests/e2e/landing-scene-ride.spec.ts:375:3 › the ride › caps the velocity skew at 7 degrees 
  365 passed (52.6m)
