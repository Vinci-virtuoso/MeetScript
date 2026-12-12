---
id: 042
title: Join dialog lets the owner type the Meet link as a labelled preview while capture is off
status: doing
deps: []
verify: "npx playwright test tests/e2e/join.spec.ts --project chromium"
budget: 6
scope_out: [".spec/design/*", ".lavish/design.html", "src/styles/tokens.css", "public/tokens.css", "src/server/*", "src/db/*", "migrations/*"]
owns_outputs: []
realizes: [FR-4]
screens: [S-15]
---
# 042 - Join link preview while capture is unavailable

## Context
Production sets `CAPTURE_ENABLED=false` (real capture is the future G0 milestone). When
`/api/usage` reports `captureEnabled: false`, `src/components/JoinDialog.tsx` renders the
`unavailable` phase with a **disabled** `#join-url-unavailable` input, so the owner cannot type or
paste a link and reported it as broken. Owner decision (D): keep the field editable as a clearly
labelled preview; nothing is saved and the agent does not join.

## Acceptance criteria (Gherkin)
- **Given** capture is unavailable **when** the Join dialog opens **then** the existing warning
  ("Live capture is not open yet." and its explanation) still shows, and the Google Meet link field is
  enabled: the owner can focus, type, paste and edit it, by keyboard and on a 390 px touch viewport.
- **Given** that field **then** its description, connected with `aria-describedby`, reads exactly:
  "Preview only: this link isn't saved and your agent won't join yet."
- **Given** a typed link **then** the Join action stays disabled, Enter in the field submits nothing,
  and no request to `/api/meetings` is made (assert with a request listener).
- **Given** capture is enabled (existing tests' fixtures) **then** the normal form, validation,
  consent, quota and duplicate states behave exactly as before.
- **Given** the screen S-15 unavailable state **then** axe reports no serious violations at 390 and
  1280 px, and the evidence screenshots for S-15 unavailable are refreshed.

## Implementation notes
- Change only the `unavailable` branch of `JoinDialog.tsx` (local state for the preview value; it is
  cleared when the dialog closes). Use the existing `Input` component and existing text tokens.
- Update `tests/e2e/join.spec.ts` (the test around "Live capture is not open yet.") from "disabled"
  to the new preview behavior. Do not weaken other assertions.
- The server gate (`isCaptureEnabled`) stays as it is.

## Evidence

- `evidence/042/S-15-default-desktop.png`
- `evidence/042/S-15-default-mobile.png`
- `evidence/042/S-15-duplicate-desktop.png`
- `evidence/042/S-15-duplicate-mobile.png`
- `evidence/042/S-15-error-desktop.png`
- `evidence/042/S-15-error-mobile.png`
- `evidence/042/S-15-loading-desktop.png`
- `evidence/042/S-15-loading-mobile.png`
- `evidence/042/S-15-quota-desktop.png`
- `evidence/042/S-15-quota-mobile.png`
- `evidence/042/S-15-scheduled-desktop.png`
- `evidence/042/S-15-scheduled-mobile.png`
- `evidence/042/S-15-success-desktop.png`
- `evidence/042/S-15-success-mobile.png`
- `evidence/042/S-15-unavailable-desktop.png`
- `evidence/042/S-15-unavailable-mobile.png`
- `evidence/042/first-failure.txt`
