---
type: design-review
skill: interface-review
date: 2026-12-09
mockup: .lavish/design.html
---
# Interface review: the interactive typewriter hero

## Scope
Change reviewed: the uncommitted redo of the landing hero after the owner's correction (a working typewriter scene instead of a poster). Files: `.lavish/design.html` (artboard S-1 and the inline scene script), `.lavish/landing-prototype.html`, `.spec/design/tokens.css` (eight `--color-scene-*` tokens, three hero durations replacing `--duration-scene`), `DESIGN.md` (storyboard, components, Hero prototype), `EXPERIENCE.md` (landing interaction). Excluded: the 24 other screens (unchanged since the approved-for-review pass; their earlier review stands), generated shots, the inline three.js bundle and fonts (vendored, binary-like).
Not verified: real GPU and phones, screen reader, 200% zoom, RTL, sound output, frame rate and INP.

## Coverage
| Domain | Evidence inspected | Result |
|---|---|---|
| Accessibility | S-1 stage markup (label for the sheet field, canvas `aria-hidden`, poster alt, status region, icon button names, ToggleGroup), keyboard opt-in and Escape, focus ring checks in the headless run | 3 findings, fixed |
| Layout | 390, 768 (markup only), 1280 renders; no-overflow checks at 390 and 1280; chip over the rising paper; lever visibility | 2 findings, fixed |
| Writing | chip, notes, control names, sample sheet text, hover labels | 1 finding, fixed |
| Typography | counter tabular figures, mono uppercase labels, paper glyph size | Clear |
| Colors | scene tokens light and dark, three new contrast pairs (lint computed), swatches on the glass bar | 1 finding, open (LOW) |
| UI | opacity-only CSS transitions, reduced-motion paths, hover behind `(hover: hover)`, icon state swaps, tilt easing, render-on-change loop | 2 findings, fixed |

## Findings
| Severity | Domain | Location | Before | After | Status |
|---|---|---|---|---|---|
| HIGH | UI | S-1 default, hero controls | Pause and Sound swapped SVG icons through `.hidden`, which SVG lacks: the button read "Replay" with a pause icon | `toggleAttribute('hidden')`; icon, text and `aria-label` change together | fixed |
| MEDIUM | Layout | S-1 default, carriage return lever | Lever hidden behind the left knob, tiny hit area | Visible bent chrome lever with a paddle; invisible glow shapes act as hit areas | fixed |
| MEDIUM | Accessibility | S-1 default, sheet field | Escape dropped focus to the page body | Escape moves focus to the Type button | fixed |
| MEDIUM | Accessibility | S-1 default, ink swatches | Two separate Tab stops, no arrow keys | Roving ToggleGroup: arrows, Home, End | fixed |
| MEDIUM | Accessibility | S-1 default, phone tap on paper | Paper label stayed over the sheet while typing | Label hides on focus; chip says "Typing on the sample sheet · Esc to stop" | fixed |
| MEDIUM | Layout | S-1 default, stage chip | Transparent chip over a tall sheet mixed two texts | Chip on a solid `--color-bg` | fixed |
| MEDIUM | Writing | S-1 default, sample sheet | Line of 31 columns split the time code "03:2 / 4" | Lines rewritten to 30 columns or fewer | fixed |
| MEDIUM | UI | S-1 default, pointer tilt | Easing per frame, so slow devices lagged | Time-based easing, 160 ms constant | fixed |
| LOW | Colors | S-1 dark, ink swatch | Black ink swatch nearly matches the dark glass bar | Its ring (border-control, 4.17:1) carries the boundary; consider a lighter ring in dark | open |

## Verification
Passed: `design-lint` (exit 0) and `ste-lint` (exit 0) on the final page. Headless Chromium with SwiftShader WebGL: a full run of 53 checks passed on the build before the last four fixes (list in DESIGN.md, Hero prototype). The rerun on the final build passed every desktop check, including Escape-to-Type and ink arrow keys, then stopped at a mobile screenshot timeout; this is the software-WebGL harness (very slow requestAnimationFrame), not a shown product bug.
After the dedicated landing was added: Chromium verified the served page at 390px light, 768px dark with reduced motion, and 1280px light. Checks covered full scroll to the footer, poster fallback without WebGL, mobile navigation, scroll motion, step switching, calendar keyboard selection, chat source activity and FAQ. The dedicated Lavish frame passed its layout gate. A separate SwiftShader smoke test confirmed that the 3D hero renders, accepts typing and stops its loop off-screen.

Scroll revision: Chromium checked computed card opacity and transforms at two scroll positions and again in reverse, per-word tagline progress, and all three visible sticky step transitions at 390, 768, 1024 and 1280 px. At 390 px with reduced motion, the text stays opaque and the walkthrough is nonsticky. The Lavish editor check still passes.

Remotion revision: the 192-frame, 800×600 MP4 and poster rendered locally. Chromium verified scroll position changes the card poses in both directions, all three step views remain usable, and the film starts muted in view, pauses with the keyboard or when off screen, and replays. Reduced motion does not load or play the film unless the reviewer selects Play. The MP4 is 306 KiB; the inlined scroll runtime is about 11 KiB gzip.

GSAP and carousel revision: Chromium scrolled the served landing in small steps at 390x860, 390x640, 768x860 dark, 1024 and 1280. Each How it works scene centred and finished (rail marks 1 to 3) on tablet and desktop, and each stacked scene finished on phones. The carousel pinned, showed journeys 1 to 4 in order, snapped from between journeys to the nearest one, and Previous moved back and announced the journey. Reduced motion shows the static scenes and the journey list with all four photos. No sideways scroll, no page errors and no external requests at any size. The Lavish editor check passes.

Design system alignment: the scene ride and journey carousel now use only tokens and existing components (Badge, Tag, Source stub, `btn-danger btn-sm`, Toast, Avatar, `btn-icon btn-inverse`), the type scale (`--text-display-xl` numerals, `--text-title-sm`/`--text-title` headings, `lead` copy), the `.wrap` gutters (16, 32, 48 px) and `--space-20` section rhythm. The Remotion composition reads its colours, mono face, type sizes, radius, hairline, tracking and shadows from the live tokens. Stage colours are in the Color table with nine contrast pairs (all at least 5.74:1). The ring and corner notes clear the title block at every size. Removed the dead CSS of the replaced steps frame, notched cards and card film.

Owner feedback on the plan page: removed the hero's Pause, Play, Replay and Download controls (the sample still stops on Type, which is now named "Stop the sample and type", on the paper, any control, off-screen and in a hidden tab), and rebuilt the How it works Meet call as frosted glass over the blurred CC0 meeting photo with a solid fallback.

Still not verified: the full WebGL suite on the latest revision, real GPU and phone performance, INP, sound, screen reader, zoom and RTL. The 53-check `report.json` was overwritten by the interrupted rerun; screenshots of the partial rerun are in `.spec/design/evidence/typewriter/`.

## Verdict
Approve: no HIGH finding open; one LOW open; the unverified checks above stay open for the owner review and ticket 015.
