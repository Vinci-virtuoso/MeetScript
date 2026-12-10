---
id: 034
title: Make the full verification suite green
status: ready
deps: []
verify: "npm run verify"
scope_out: []
---
# 034 Full verification

## Why
Every ticket passed its own verify, but the full suite `npm run verify` failed after the last one. Find each failure below and fix its cause with the narrowest change. A test whose expectation is out of date against the approved behaviour is fixed in the test; a real regression is fixed in the code. Do not weaken or skip a test.

## Failure
Failure lines:
 ❯  unit  tests/unit/breakpoints.test.ts (2 tests | 1 failed) 27ms
     × uses no arbitrary 1200 px media variant in the source 22ms
 FAIL   unit  tests/unit/breakpoints.test.ts > the design breakpoints > uses no arbitrary 1200 px media variant in the source
AssertionError: expected [ Array(1) ] to deeply equal []
 Test Files  1 failed | 31 passed (32)
      Tests  1 failed | 348 passed (349)
---
Last lines:
 ❯ tests/unit/breakpoints.test.ts:30:23
     28|       .filter((path) => readFileSync(path, "utf8").includes("min-[1200…
     29|       .map((path) => path.slice(root.length));
     30|     expect(offenders).toEqual([]);
       |                       ^
     31|   });
     32| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 31 passed (32)
      Tests  1 failed | 348 passed (349)
   Start at  23:39:35
   Duration  101.26s (transform 3.00s, setup 6.38s, import 49.82s, tests 17.85s, environment 8ms)
