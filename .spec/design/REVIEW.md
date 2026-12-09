---
type: design-review
skill: interface-review
date: 2026-12-09
mockup: .lavish/design.html
---
# Interface review - MeetScript design

## Scope
| Field | Value |
|---|---|
| Target | `working` (uncommitted change) |
| Base ref | `HEAD` at `aa742d4` (factory: redo design) |
| Head ref | working tree |
| Commits | 0 committed, 4 files uncommitted (`.lavish/design.html`, `.spec/design/tokens.css`, `.spec/design/DESIGN.md`, `.spec/design/EXPERIENCE.md`) |
| Files in scope | 4 after exclusions |
| Excluded | `.spec/design/shots/*.png` and `index.json` (generated output), `.lavish/design-viewer.js` and `.css` (factory files, unchanged), the inline base64 hero poster (binary) |
| Surfaces expanded | all 25 screens and 109 artboards of the mockup, because `tokens.css` and the product CSS are shared by every surface; no consumer left out |

Stack: a static mockup, one product stylesheet (`<style id="design-css">`) on `tokens.css`, container queries on the artboard (`@container app`, 768 and 1200 px), shadcn component names as class names. Project convention documents found: `.spec/design/DESIGN.md`, `.spec/design/EXPERIENCE.md`, the owner brief `/home/ubuntu/Tropos/.inbox/meetscript-redesign/BRIEF.md` and its reference notes. The change is the whole redesign, so every finding below is `Introduced` (caused by this change) and was found and fixed during the review.

Not inspected: a running app (there is no implementation of this design yet), the three.js scene in motion (only its poster is in the mockup), a screen reader, a real keyboard walk through overlays (the mockup draws overlay states statically).

## Coverage
| Domain | Evidence inspected | Result |
|---|---|---|
| Accessibility | names of every button, link, switch and image (design-lint); one `h1`, one `main` and at most one `btn-primary` per artboard (scan of all 109 artboards); `aria-hidden` on focusable elements; focus-visible ring; labels and `has-error` wiring on S-6, S-7, S-15, S-17; touch target sizes at 390 px; the reduced-motion block; inert sample frames | 4 findings, all fixed |
| Layout | horizontal overflow and clipping of every artboard at 320, 390, 768 and 1280 px (Playwright sweep of element bounds and scroll width); grid balance on S-1 and S-10 at 1280 px; control distinctness on S-20 | 4 findings, 3 fixed, 1 LOW open |
| Writing | every visible string of S-1 to S-9 and the app states; banned patterns (`Oops`, `successfully`, `Please`, `Click here`, `Learn more`, `Are you sure`, `OK`, `Yes`, `!` in errors); error copy names a cause and a way out; claims on the landing against the PRD | 1 finding, fixed |
| Typography | computed font family and weight of every text node on all 109 artboards against the loaded faces; sizes under 12 px; heading levels; measure and wrap rules in the product CSS; tabular figures on times | 2 findings, fixed |
| Colors | 32 token pairs computed in light and dark (all pass, see DESIGN.md Contrast); color literals in the product CSS (none, design-lint); status meaning carried by icon and text; glass fallback | 1 finding (a viewer style leak in shot mode), fixed |
| UI | transitions name their properties; press scale excludes disabled; hover behind `(hover: hover)`; overscroll contained on overlays; motion is transform and opacity; one radius family; warm-tinted shadows; selected, current and pressed states drawn on every composite control | 2 findings fixed, 1 LOW open |

## Findings
| Severity | Domain | Location | Before | After | Status |
|---|---|---|---|---|---|
| HIGH | Layout | S-1 default, 390 px: notched journey cards | `.notch-cover { aspect-ratio: 4 / 3; overflow: hidden }` clipped the inbox mini view; "Approve and schedule" sat under the notch and was cut | Content-sized cover: `min-height: 260px; padding: var(--space-16) var(--space-5) var(--space-20)`, the mini view centered and clear of the notch; the wide card fills its two rows from 768 px | fixed |
| HIGH | Layout | S-1 to S-9 default, S-10 first-run, S-12 default, S-14 default, S-19 invalid, S-22 default, S-25 default, and the app header of every app screen, 320 px | Horizontal scroll of 1 to 75 px: nav pill and menu (17 px), footer email (6 px), app header (1 px), member email (5 px), delivery table (50 px), suggestion button (60 px), first-run steps (75 px), onboarding email (54 px), "Paste the right link yourself" (8 px) | One flexible column on every grid (`grid-template-columns: minmax(0, 1fr)`), `overflow-wrap: anywhere` on emails and addresses, `.table-stack` as blocks under 1200 px, wrapping `.btn-block` and buttons in `.btn-row`, a 22 px wordmark and tighter gaps on phones; sweep shows 0 overflow at 320, 390, 768 and 1280 px | fixed |
| MEDIUM | Accessibility | S-10 header Join, S-1 Pause and Replay, footer and account menu theme switch, Inbox and Delivery filter chips, 390 px | `btn-sm`, `.toggle-item` and `.chip` were 36 px high on phone layouts, under the 44 px rule in EXPERIENCE.md | 44 px under 768 px, 36 px only from 768 px | fixed |
| MEDIUM | Accessibility | S-10 loading, S-11 loading, S-14 loading and error, S-18 loading | No `h1`, so a route change had no heading to move focus to | A visually hidden `h1` with the page name (Home, Account, Meeting, Your agent) | fixed |
| MEDIUM | Accessibility | S-1 default, How it works frame | The sample "Stop recording" button inside the illustration was focusable and announced as a live control | `inert` on `.frame-inner`; the figure keeps its `aria-label` | fixed |
| MEDIUM | Typography | S-1 journey card titles, S-10 empty title, S-20 month heading, S-10 first-run agent address | Browser default bold on `h2`/`h3` synthesized a bold Instrument Serif (not loaded) and a 700 Geist Mono (not loaded) | `font-weight: var(--weight-regular)` on serif titles, `var(--weight-medium)` on the mono address; computed-weight scan is clean | fixed |
| MEDIUM | Layout | S-1 default and S-10 default, 1280 px | The wide journey card stretched across two rows with a 300 px gap under its cover; the Home grid left a 280 px hole under the continue card | `align-content: start` on cards and a 1fr cover row; Home as two column stacks (continue and recent minutes, then agent, approvals and actions) | fixed |
| MEDIUM | UI | S-20 default, conflict and long-list, 390 px: week strip | The day buttons set `aria-pressed` but the CSS styled `[aria-selected]`, so the selected day (Thursday 10) had no visible state and the day names had no full date | `.wday[aria-pressed="true"]` gets the ink fill; each day button is named with its full date and meeting count ("Thursday 10 December, 2 meetings") | fixed |
| MEDIUM | Writing | S-1 default, final call | "Your agent’s address is ready in under a minute." (a timing nobody measured) | "Sign in with an email code. Your agent gets its own address when you finish setup." | fixed |
| LOW | Typography | S-10 default (dock and rail labels, count badges), S-20 default (day names and chips) | 11 px (`0.6875rem`), under the 12 px floor | `var(--text-caption)` (12 px) | fixed |
| LOW | Accessibility | S-11 default, S-19 default, S-25 default: switches | Switches named only through `aria-labelledby`; design-lint reads them as unnamed | `aria-label` with the visible label text | fixed |
| LOW | Colors | S-4 default, privacy summary table in the viewer's shot mode | The sheet frame's `th` rule (11 px mono, muted) leaked into the product table | `.summary-table th` sets its own family, size, weight and color; table cells reset the frame's row tint | fixed |
| LOW | UI | S-20 default and conflict, day agenda | "Cancel this one", "Cancel it" were borderless ghost text inside cards and read as static text | Outline `btn btn-sm` | fixed |
| LOW | Layout | S-10 default, Recent minutes, 1280 px | "Tue 1 Dec · Not recorded · Private" wraps so "· Private" starts the second line | Keep; a wrapped metadata row stays readable. A later polish can drop the leading dot on a wrapped item | open |
| LOW | UI | S-1 default, wide journey card, 1280 px | The cover is taller than its mini view needs, which leaves calm space above and below it | Keep; the space balances the two narrow cards. Revisit with the real product screenshot | open |

## Verification
Passed:
- `node /home/ubuntu/Tropos/spec-factory/checks/design-lint.mjs .` exits 0.
- `node /home/ubuntu/Tropos/spec-factory/checks/ste-lint.mjs .lavish/design.html` exits 0.
- Playwright sweep of all 109 artboards at 320, 390, 768 and 1280 px: no element past the artboard edge and no artboard scroll width over its width (only the native scroll of long values inside URL inputs remains, which is expected).
- Contrast: 32 pairs computed from `tokens.css` in light and dark, lowest 3.35:1 for `--color-border-control` on `--color-bg` (minimum 3) and 5.08:1 for text pairs (minimum 4.5).
- Computed font scan: no synthesized weight, no text under 12 px on any artboard.
- Structure scan: one `h1`, one `main` and at most one `btn-primary` on every artboard; no focusable element under `aria-hidden`.
- `node /home/ubuntu/Tropos/spec-factory/checks/design-shots.mjs .` rendered the reference shots (390 and 1280 px, every state, default states also in dark); screenshots of S-1, S-6, S-7, S-10, S-12, S-14, S-15, S-16, S-17, S-19 and S-20 were inspected by eye in light, and S-1, S-14 in dark.

Not verified:
- Screen reader output and a live keyboard walk (static mockup; no overlay behavior runs).
- 200% browser zoom as a separate pass (the 320 px reflow sweep covers the same layout width) and right-to-left mirroring.
- The three.js scene, the GSAP reveals and the Lenis-free scroll in motion, and the motion budgets (LCP, INP, CLS, 150 KB): no implementation exists yet; the plan and ticket 015 verify them.
- Forced-colors mode and `prefers-reduced-transparency` rendering.

## Verdict
Approve: no HIGH finding open; two LOW findings stay as polish work. All six domains were inspected.
