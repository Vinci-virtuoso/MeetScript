# FINDINGS-DETAIL — MeetScript run-3

This run has **no confirmed findings at medium, high, or critical severity**. The four confirmed records are all **low** severity and are carried same-source from run-1 (commit `d8c4c7e`), re-verified against the current source (`45cbd6a`) in Phase 3 and Phase 5. Their complete source path, target-native reproduction, and remediation are in `findings.json`.

The two run-1 medium findings were remediated and are recorded as `rejected`:

- `loginbase/code.js:incrementAttempts-ttl-below-kv-minimum` — remediated by ticket 035 (`src/server/auth/code-kv.ts`, wired at `src/server/auth/login.ts:53`; regression `tests/worker/sec-otp-attempt-ttl.test.ts`).
- `src/db/users.ts:deleteUserCascade:OWNED_TABLES-missing-fk-tables` — remediated by ticket 036 (`src/db/users.ts` `OWNED_TABLES`; regression `tests/worker/sec-account-delete-fk.test.ts`).

Because this run is a defensive, source-only post-fix re-audit, no new runtime reproduction was produced. The low-severity confirmed records retain the run-1 sandboxed observed results as recorded evidence, and their source paths were independently confirmed unchanged.
