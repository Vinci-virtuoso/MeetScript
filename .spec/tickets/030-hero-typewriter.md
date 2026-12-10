---
id: 030
title: Hero typewriter island for MeetScript: poster first, lazy three.js, stop rules
status: blocked
deps: [015]
verify: "npm run dev:vars && npm run build && npx playwright test tests/e2e/landing-typewriter.spec.ts"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "migrations/*", "src/db/*", "src/server/*", "src/payments/*", "src/layouts/*", "src/site.ts"]
realizes: [FR-MOTION-1, FR-MOTION-2, FR-MOTION-3]
screens: [landing]
skills: [motion, frontend, app-shell]
---
# 030 - Hero typewriter island for MeetScript: poster first, lazy three.js, stop rules

## Context
The hero lane of the landing that ticket 013 built. Port `tw/typewriter-scene.mjs` and `tw/entry.mjs` from `.lavish/prototype-src/` as the `HeroScene` React island; do not invent new motion. three.js loads only through a dynamic `import("three")` after the poster paints. Realizes FR-MOTION-1 (poster first, lazy three.js), FR-MOTION-2 (reduced-motion and no-WebGL fallbacks) and the hero rows of FR-MOTION-3; architecture section Front end and design system.

## Acceptance criteria (Gherkin)
- **Given** a visitor opens `/` at 390 px with a mid-range phone profile (4x CPU slowdown, fast 4G) **when** the page loads **then** the largest contentful paint is the hero poster image, it happens before 2.5 s, and no request for the three.js chunk starts before the first paint.
- **Given** the scene is live **when** the sample typing runs **then** each character presses its key, prints on the sheet and moves the carriage; each line end returns the carriage and feeds the paper; the sheet counter updates; and the control bar shows ink swatches, Type, Carriage return, Line feed, New sheet and Sound only, with no Pause, Play, Replay or Download.
- **Given** the sample typing runs **when** the visitor selects Type (accessible name "Stop the sample and type"), the paper or any control **then** the sample stops at once; it also stops off-screen and in a hidden tab.
- **Given** the visitor selects Type or the paper and types **then** each character presses its key, prints in the chosen ink and moves the carriage; Backspace removes the last character; Enter, the lever or the Carriage return control returns the carriage; the right platen knob or Line feed feeds a line; a full sheet starts a new one.
- **Given** hover or keyboard focus on a physical part (lever, platen knob, ribbon spool, paper) **when** it happens **then** the part name shows in an ink label at the part and a focus-colour halo shows.
- **Given** a fine pointer **when** it moves over the stage **then** the machine turns toward it at most 4 degrees of yaw and 2 of pitch, eased frame-rate independently.
- **Given** the system asks for reduced motion **when** the landing renders **then** the poster stays with "Start the typewriter", no canvas is shown, no tilt runs, and the visitor can start typing once with moves set at once.
- **Given** a browser without WebGL, or a lost WebGL context **when** the landing renders **then** the poster stays with a one-line note, no error reaches the console, and the page is usable.
- **Given** the hero leaves the viewport or the tab is hidden **when** the render loop runs **then** it stops (the frame counter stays the same for one second) and it starts again when the hero returns; on unmount every geometry, material, texture, shadow map and the renderer is disposed.

## Implementation notes
- `npm install three@0.186.1` and `npm install -D @types/three@0.186.0` (exact). three.js only through `await import("three")` inside the island, after the poster paints.
- `src/components/motion/HeroScene.tsx` (the canvas over the poster `<img>` plus a labelled `<textarea>`) and `src/components/motion/HeroControls.tsx` (ink swatches, Type, Carriage return, Line feed, New sheet, Sound; no Pause, Play, Replay or Download). Port the scene source from `.lavish/prototype-src/tw/`, do not redraw it.
- The poster is `<picture>` with AVIF and WebP fallbacks (`public/hero-poster.avif`, `.webp`), `width`, `height`, `srcset` and `fetchpriority="high"`. The canvas sits over it and fades in after its first rendered frame.
- Sound is off by default; a synthesized click and bell start only after the visitor turns Sound on. Ink swatches are a roving ToggleGroup with arrow keys.
- The render loop renders only on change, stops off-screen and on `visibilitychange`, and disposes fully on unmount. A lost WebGL context falls back to the poster.
- `tests/e2e/landing-typewriter.spec.ts` scrolls in small steps and asserts each state, as `.lavish/prototype-src/landing-verify.mjs` does; scenarios with motion run under `test.use({ reducedMotion: "no-preference" })`. Keep `reducedMotion: "reduce"` in `playwright.config.ts`. Name three.js in `THIRD-PARTY.md`.

## Evidence
One screenshot of the landing hero per viewport in the default state and one with reduced motion, under the evidence folder of this ticket, named by the factory rule (screen id, state, mobile or desktop). The Playwright output in the ticket log is the proof for LCP, the stop rules, the controls and the fallbacks.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T03:13:21+00:00)
