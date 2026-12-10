---
id: 031
title: How it works scene ride for MeetScript: GSAP ScrollTrigger horizontal ride
status: blocked
deps: [015]
verify: "npm run dev:vars && npm run build && npx playwright test tests/e2e/landing-scene-ride.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "migrations/*", "src/db/*", "src/server/*", "src/payments/*", "src/layouts/*", "src/site.ts"]
realizes: [FR-MOTION-2, FR-MOTION-3]
screens: [landing]
skills: [motion, frontend, app-shell]
---
# 031 - How it works scene ride for MeetScript: GSAP ScrollTrigger horizontal ride

## Context
The How it works section of the landing. Port `motion/steps-scroll.mjs` from `.lavish/prototype-src/` with GSAP ScrollTrigger; do not invent new motion. The ride pins from 768 px wide and 600 px tall and scrubs a horizontal track through three scenes; below that size it stacks and scrubs each scene. Realizes FR-MOTION-3 (the Steps scene row of the storyboard) and its FR-MOTION-2 fallback; architecture section Front end and design system.

## Acceptance criteria (Gherkin)
- **Given** a viewport at least 768 px wide and 600 px tall **when** the section reaches the top of the viewport and the visitor scrolls in small steps **then** GSAP ScrollTrigger pins the section and scrubs a horizontal track through the three scenes, with a progress rail and a velocity skew of at most 7 degrees.
- **Given** the pinned ride **when** each scene scrubs **then** scene 1 shows the invite card flying in, the agent address popping and an Approved stamp landing; scene 2 shows the frosted-glass Meet call (glass top bar with Stop recording, glass tiles, the agent tile ringed and glowing in vermilion, a Meet-style control dock) with a solid `--color-band` fallback under reduced transparency or without `backdrop-filter`; scene 3 shows transcript lines entering, connector paths drawing to the receipt stubs and recap emails fanning out.
- **Given** the ride **when** it snaps **then** `inertia` is false, `directional` is false, and the ride snaps to each scene.
- **Given** a viewport below 768 px wide or below 600 px tall **when** the visitor scrolls **then** each scene scrubs vertically without a pin.
- **Given** the system asks for reduced motion **when** the section renders **then** the three scenes show their finished states stacked, with no pin, skew or scrub.
- **Given** JavaScript does not run **when** the section renders **then** the three scenes still show their finished states and the copy is an ordered list of three steps with real headings.
- **Given** the section at 390, 768 and 1280 px in light and dark **when** axe runs **then** there is no serious violation and the illustrations are `aria-hidden`.

## Implementation notes
- `npm install gsap@3.15.0` (exact, the motion platform version; the prototype used 3.15.1 with the same API). Native scroll stays; do not start Lenis (ticket 015 installs it; the approved design rejects smooth scroll, architecture Motion deviation).
- `src/components/landing/SceneRide.tsx` ports `.lavish/prototype-src/motion/steps-scroll.mjs` inside `gsap.context()`; pin, snap (`inertia: false`, `directional: false`), the 7-degree velocity skew cap and the progress rail come from that file, not from new motion.
- Scene 2 reuses the approved glass treatment and the solid `--color-band` fallback; no color literal and no new asset.
- `tests/e2e/landing-scene-ride.spec.ts` scrolls in small steps and asserts the pin, the per-scene states and the snap, as `.lavish/prototype-src/landing-verify.mjs` does; motion scenarios run under `test.use({ reducedMotion: "no-preference" })`. Name GSAP in `THIRD-PARTY.md`.

## Evidence
One screenshot of the How it works section per viewport in the default state and one with reduced motion, under the evidence folder of this ticket, named by the factory rule. The Playwright output in the ticket log is the proof for the pin, the scrub, the snap and the fallbacks.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:13:28+00:00)
