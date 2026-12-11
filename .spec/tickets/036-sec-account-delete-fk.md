---
id: 036
title: Delete every owner_id table in the account deletion cascade
status: doing
finding: src/db/users.ts:deleteUserCascade:OWNED_TABLES-missing-fk-tables
deps: []
verify: "npx vitest run --project worker tests/worker/sec-account-delete-fk.test.ts"
budget: 8
scope_out: [".spec/design/*", ".lavish/design.html", "src/styles/tokens.css", "public/tokens.css", "migrations/*", "src/schemas/*", "src/server/routes/*", "src/server/auth/*", "wrangler.jsonc"]
realizes: [FR-DB-2, NFR-6]
screens: []
---
# 036 - Delete every owner_id table in the account deletion cascade

## Context
Security audit run-1 (`.spec/audit/run-1/`, `FINDINGS-DETAIL.md`) confirmed this finding:

- Title: Account deletion fails and keeps all user data after common owner actions because OWNED_TABLES misses five tables that reference users(id).
- Severity: medium (likelihood high, impact medium). Confidence: high.
- Fingerprint: `src/db/users.ts:deleteUserCascade:OWNED_TABLES-missing-fk-tables`

Trace:
1. `node_modules/loginbase/dist/account.js:93` - `POST /auth/account/delete` verifies the delete code and calls `deletion.onDelete` (line 121). If it throws, the answer is 500 (line 133) and `deleteAllForUser` (line 135) does not run, so sessions are not revoked.
2. `src/server/auth/login.ts:72` - `onDelete` calls `deleteUserCascade(env.DB, userId)`.
3. `src/db/users.ts:79-106` - `OWNED_TABLES` omits five tables with `owner_id REFERENCES users(id)`: `agent_prefs` (`migrations/0036_agent_prefs.sql:6`), `delivery_settings` and `delivery_suppressions` (`migrations/0034_delivery_settings.sql:4,16`), `deletion_job_steps` (`migrations/0035_workspace_controls.sql:9`) and `invitation_approvals` (`migrations/0032_inbox_invitation_approvals.sql:26`).
4. `src/db/users.ts:113-114` - the batch ends with `DELETE FROM users`. A row in an omitted table raises `SQLITE_CONSTRAINT_FOREIGNKEY` and the whole batch rolls back.

Routine owner actions create these rows: `PATCH /api/agent/prefs`, `PATCH /api/delivery` and `POST /api/workspaces/delete`. No route removes `deletion_job_steps` rows, so the failure is permanent. Local reproduction (audit): after each of the three writes, `POST /auth/account/delete` returned 500 and the user, workspace and session rows remained. The control without those writes returned 204.

## Acceptance criteria (Gherkin)
- **Given** the migrated local D1 **when** the test lists every table with a foreign key `owner_id -> users(id)` (`sqlite_master` and `PRAGMA foreign_key_list`) **then** each of those tables is in `OWNED_TABLES`.
- **Given** an onboarded user who called `PATCH /api/agent/prefs` with `{"recapFailureEmail":true}` **when** they post a valid delete code to `POST /auth/account/delete` **then** the answer is 204 and no `users`, `workspaces`, `sessions` or `agent_prefs` row of that user remains.
- **Given** an onboarded user who called `PATCH /api/delivery` (settings and a suppression) **when** they delete the account **then** the answer is 204 and no `delivery_settings` or `delivery_suppressions` row of that user remains.
- **Given** an onboarded user who called `POST /api/workspaces/delete` **when** they delete the account **then** the answer is 204 and no `deletion_jobs` or `deletion_job_steps` row of that user remains.
- **Given** a user with an `invitation_approvals` row **when** `deleteUserCascade` runs **then** it resolves and the row is gone.

## Implementation notes
- Smallest fix: in `src/db/users.ts`, add `deletion_job_steps`, `invitation_approvals`, `delivery_suppressions`, `delivery_settings` and `agent_prefs` to `OWNED_TABLES`. Put `deletion_job_steps` before `deletion_jobs`. The audit found no other foreign keys on these tables, so they only need to come before the `users` delete. The audit remediation gives the full ordered list.
- No migration and no route change. `deleteUserCascade` already builds one statement for each table in the list.
- The regression test seeds the delete code in local `AUTH_KV`, as in the audit test `agents/verify-account-delete/artifacts/evidence/check-1.test.ts`. The table-list check makes a future `owner_id` table without a cascade entry fail the test.

## Evidence
- `tests/worker/sec-account-delete-fk.test.ts`
