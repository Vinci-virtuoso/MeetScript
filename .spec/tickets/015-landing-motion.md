---
id: 015
title: Landing motion for MeetScript: poster first, GSAP and Lenis islands, lazy three.js scene, reduced motion
status: blocked
deps: [013]
verify: "npm run verify"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "migrations/*", "src/db/*", "src/server/*", "src/payments/*", "src/layouts/*", "src/site.ts"]
realizes: [FR-MOTION-1, FR-MOTION-2, FR-MOTION-3]
screens: [landing]
skills: [motion, frontend, app-shell]
---
# 015 - Landing motion for MeetScript: poster first, GSAP and Lenis islands, lazy three.js scene, reduced motion

## Context
The motion layer of the MeetScript landing that ticket 013 built: the hero poster as the LCP element, the three.js scene loaded after the first paint as a `client:visible` island, the GSAP and ScrollTrigger reveals and Lenis smooth scrolling from the design's `## Motion storyboard`, the reduced-motion and no-WebGL fallbacks, and the budget. Follow the motion, frontend and app-shell skills (Platform section of your prompt) and the Design section; read the vendored motion skills the Platform section lists by path. Realizes FR-MOTION-1 to FR-MOTION-3; architecture section Front end and design system.

## Acceptance criteria (Gherkin)
- **Given** a visitor opens `/` at 390 px with a mid-range phone profile (4x CPU slowdown, fast 4G) **when** the page loads **then** the largest contentful paint is the hero poster image, it happens before 2.5 s, and no request for the three.js chunk starts before the first paint.
- **Given** the system asks for reduced motion **when** the landing renders and the visitor scrolls to the end **then** the poster stays in the hero, no canvas is shown, Lenis is not started, nothing is pinned, and every section is visible without movement.
- **Given** a browser without WebGL **when** the landing renders **then** the poster stays in the hero, no error reaches the console, and the page is fully usable.
- **Given** the scene is running **when** the hero leaves the viewport or the tab is hidden **then** the render loop stops (the frame counter stays the same for one second) and it starts again when the hero comes back.
- **Given** each row of the `## Motion storyboard` **when** its trigger happens **then** the element moves with the listed motion, duration and easing, and under reduced motion it shows the listed fallback.
- **Given** the production build **when** the motion check reads `dist/` **then** the landing's JavaScript before three.js is at most 150 KB gzip, three.js is in a separate lazy chunk, and the layout shift of the landing load is under 0.1.
- **Given** the landing at 390, 768 and 1280 px in light and dark **when** axe runs **then** there is no serious violation.

## Implementation notes
- `npm install three@0.186.1 gsap@3.15.0 lenis@1.3.27` and `npm install -D @types/three@0.186.0` (exact).
- `src/lib/motion.ts`, `src/components/motion/HeroScene.tsx`, `src/components/motion/Reveal.tsx` and one island or CSS rule per storyboard row, as the motion skill's recipe says. three.js only through `await import("three")`.
- `src/pages/index.astro`: add `export const prerender = true`, the `<picture>` poster (`public/hero-poster.avif` and `.webp`, with `width`, `height`, `srcset` and `fetchpriority="high"`) and the islands with `client:visible`. Keep 013's markup and copy; add motion only.
- `tests/e2e/landing-motion.spec.ts` covers every scenario above; the scenarios with motion run in a `describe` with `test.use({ reducedMotion: "no-preference" })` and wait for the animation to settle before they assert. Keep `reducedMotion: "reduce"` in `playwright.config.js`. `tests/unit/motion.test.ts` covers the helpers. Name GSAP's license in `THIRD-PARTY.md`.
- Run the `web-motion-auditor` and `optimize-web-animations` skills (vendored, by path) on the landing before the screenshot step and fix every finding they mark as a blocker.

## Evidence
One screenshot of the landing per viewport in the default state and one with reduced motion, under the evidence folder of this ticket, named by the factory rule (screen id, state, mobile or desktop). The Playwright output in the ticket log is the proof for LCP, CLS, the pause and axe; the motion check output is the proof for the budget.

## Decisions (binding, 2026-12-10, resolves the earlier block)
- Scope: 015 is the motion foundation only. It installs the libraries, adds `src/lib/motion.ts`, the hero poster as the LCP element, the lazy `client:visible` three.js island, the reduced-motion and no-WebGL fallbacks, `prerender = true` and the 150 KB budget. The storyboard rows for the hero typewriter, the Steps scene ride and the Journey carousel belong to tickets 030, 031 and 032; the "each storyboard row" criterion covers only the rows those tickets do not own (the simple reveals).
- Lenis: install `lenis@1.3.27` exactly as the platform recipe says, but never start it on any page (architecture section 8b, the approved native-scroll design). The reduced-motion criterion "Lenis is not started" holds on every page. Do not add the Lenis island.
- Evidence: `evidence/015/S-1-default-mobile.png`, `S-1-default-desktop.png`, `S-1-reduced-mobile.png`, `S-1-reduced-desktop.png` of the landing as it stands after this ticket. Poster-only is correct for 015.
- TDD: add `tests/e2e/landing-motion.spec.ts` and `tests/unit/motion.test.ts` in the same change as the source.

## Blocked
no changes since the checkpoint (attempt 2, 2026-12-10T05:09:42+00:00)
