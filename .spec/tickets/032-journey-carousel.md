---
id: 032
title: Journey carousel for MeetScript: Remotion Player, lazy import, CC0 photos
status: blocked
deps: [015]
verify: "npm run dev:vars && npm run build && npx playwright test tests/e2e/landing-carousel.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "migrations/*", "src/db/*", "src/server/*", "src/payments/*", "src/layouts/*", "src/site.ts"]
realizes: [FR-MOTION-2, FR-MOTION-3]
screens: [landing]
skills: [motion, frontend, app-shell]
---
# 032 - Journey carousel for MeetScript: Remotion Player, lazy import, CC0 photos

## Context
The What your agent handles section of the landing. Port `motion/AgentCarousel.jsx` and `motion/carousel-mount.jsx` from `.lavish/prototype-src/` with Remotion and the Remotion Player; do not invent new motion. The Player must load through a dynamic `import()` when the section nears the viewport so the landing stays inside the motion budget. Realizes FR-MOTION-3 (the Journey carousel row of the storyboard) and its FR-MOTION-2 fallback; architecture section Front end and design system.

## Acceptance criteria (Gherkin)
- **Given** the carousel section nears the viewport **when** it does **then** the Remotion Player loads through a dynamic `import()` and the first-route JavaScript before three.js stays at most 150 KB gzip.
- **Given** the Player is mounted and the visitor scrolls in small steps **when** the section reaches the top of the viewport **then** the Player is pinned and seeked frame by frame by scroll, the stage colour blends, a dot glides along the ring of four labels, and paper notes slide in at the corners.
- **Given** the carousel **when** it snaps **then** it snaps to each journey, and the title and description cross-fade above the stage.
- **Given** the Previous and Next controls **when** the visitor selects them **then** the carousel scrolls to the previous or next journey, the first and last journeys disable the right control, and a status region announces the position such as "2 of 4: title".
- **Given** the system asks for reduced motion **when** the section renders **then** the four journeys show as a static list with round photos and the drawn stage is not pinned or scrubbed.
- **Given** the four CC0 photos **when** the build ships them **then** they are the four photos from `.lavish/prototype-src/motion/photos/` and their sources are named in `.lavish/THIRD-PARTY.md`.
- **Given** the section at 390, 768 and 1280 px in light and dark **when** axe runs **then** there is no serious violation, the four journeys are a real list for screen readers, and the drawn stage is `aria-hidden`.

## Implementation notes
- `npm install remotion@4.0.549 @remotion/player@4.0.549` (exact versions) and `react@19.2.0 react-dom@19.2.0`. The owner is a solopreneur, so the Remotion Free License applies; name it in `THIRD-PARTY.md`.
- `src/components/landing/JourneyCarousel.tsx` ports `.lavish/prototype-src/motion/AgentCarousel.jsx` and `carousel-mount.jsx`; the Player is loaded only through `await import("@remotion/player")` when the section nears the viewport.
- The stage uses `--color-stage-1..4` and `--color-stage-text`/`--color-stage-muted`; Previous and Next are `btn-icon btn-inverse` with accessible names; no color literal.
- `tests/e2e/landing-carousel.spec.ts` scrolls in small steps and asserts the pin, the seek, the snap, the controls and the static list, as `.lavish/prototype-src/landing-verify.mjs` does; motion scenarios run under `test.use({ reducedMotion: "no-preference" })`. Name Remotion and the photos in `THIRD-PARTY.md`.

## Evidence
One screenshot of the carousel section per viewport in the default state and one with reduced motion, under the evidence folder of this ticket, named by the factory rule. The Playwright output in the ticket log is the proof for the lazy import, the seek, the controls and the fallback.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:13:34+00:00)
