---
id: 015d
title: Landing reveals and budget for MeetScript: GSAP reveals, tagline, LCP, CLS, axe
status: draft
deps: [013]
verify: "npm run dev:vars && npm run build && npx playwright test tests/e2e/landing-reveals.spec.ts && bash scripts/budget-check.mjs"
budget: 8
scope_out: [".spec/design/*", "src/styles/tokens.css", "migrations/*", "src/db/*", "src/server/*", "src/payments/*", "src/layouts/*", "src/site.ts"]
realizes: [FR-MOTION-1, FR-MOTION-2, FR-MOTION-3]
screens: [landing]
skills: [motion, frontend, app-shell]
---
# 015d - Landing reveals and budget for MeetScript: GSAP reveals, tagline, LCP, CLS, axe

## Context
The rest of the former ticket 015: the GSAP reveals, the word-by-word tagline, the hero copy entrance and the budget, LCP, CLS and axe checks. Port the reveal rows of the approved `## Motion storyboard`; do not invent new motion. Native scroll stays; Lenis is not used. Realizes FR-MOTION-1 (LCP and CLS), FR-MOTION-2 (reduced-motion reveal fallbacks) and FR-MOTION-3 (the reveal and tagline rows); architecture section Front end and design system.

## Acceptance criteria (Gherkin)
- **Given** a visitor opens `/` **when** the page loads **then** the two lines of the h1 rise 20 px and fade in line by line 70 ms apart; the eyebrow, lead and actions follow at 70 ms steps; and the h1 keeps its full accessible name.
- **Given** the proof band enters the viewport **when** its top reaches 82% once **then** "They said" then "You get" fade in and rise 12 px 70 ms apart, and the cited 03:24 row and its stub highlight together.
- **Given** the tagline scrolls into view **when** the visitor scrolls in small steps **then** words brighten in reading order tied to scroll position, scrolling back reverses the effect, the sentence has one `aria-label`, and the words are `aria-hidden`.
- **Given** the final band enters the viewport once **when** it does **then** the heading and the ink pill fade in and rise 12 px 70 ms apart.
- **Given** the system asks for reduced motion **when** the landing renders **then** every reveal and the tagline show their final state at full opacity with no movement.
- **Given** the production build **when** the motion check reads `dist/` **then** the landing JavaScript before three.js is at most 150 KB gzip, three.js is in a separate lazy chunk, the LCP is under 2.5 s, and the layout shift of the landing load is under 0.1.
- **Given** the landing at 390, 768 and 1280 px in light and dark **when** axe runs **then** there is no serious violation.

## Implementation notes
- `npm install gsap@3.15.1` (exact, matching the prototype). Wrap every ScrollTrigger in `gsap.context()`. Native scroll stays; do not install or start Lenis (the approved design rejects it, architecture Motion deviation).
- `src/components/motion/Reveal.tsx` and one island or CSS rule per reveal row: hero headline, proof reveal, tagline reveal, final call and the FAQ item. Use the storyboard durations, easings and fallbacks.
- `tests/e2e/landing-reveals.spec.ts` scrolls in small steps and asserts each reveal state and the reduced-motion fallback, as `.lavish/prototype-src/landing-verify.mjs` does; motion scenarios run under `test.use({ reducedMotion: "no-preference" })`. Keep `reducedMotion: "reduce"` in `playwright.config.ts`.
- The budget check is `scripts/budget-check.mjs` (also used by ticket 029); the LCP and CLS numbers come from the Playwright trace.

## Evidence
One screenshot of the landing per viewport in the default state and one with reduced motion, under the evidence folder of this ticket, named by the factory rule. The Playwright output in the ticket log is the proof for LCP, CLS and axe; the motion check output is the proof for the budget.
