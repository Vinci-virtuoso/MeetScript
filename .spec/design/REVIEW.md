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
| Target | `working` (the uncommitted design change) |
| Base ref | `HEAD` at `01fe461` (factory: research confirmed) |
| Head ref | the working tree |
| Commits | 0 committed, 6 files uncommitted |
| Files in scope | `.lavish/design.html` (108 artboards, 25 screens, product CSS), `.spec/design/tokens.css`, `.spec/design/DESIGN.md`, `.spec/design/EXPERIENCE.md` |
| Excluded | `.lavish/design-viewer.js`, `.lavish/design-viewer.css` (factory viewer, vendored), `.spec/factory-design.status` (log) |
| Surfaces expanded | every artboard of S-1 to S-25 at 390, 768 and 1280 px, light and dark for the default states; `tokens.css` reaches every artboard, so all were expanded |

Stack: the mockup is the app root of an Astro and React app with shadcn components; product CSS uses token variables only and `@container app` breakpoints. Convention documents found: `docs/cloudflare-rebuild/DESIGN.md` (binding supplied design), `docs/agent-infrastructure/PRD.md` FR-A08, the factory's design template. Every finding below is `Introduced` (the whole design is new in this change) and was found by rendering the artboards with Playwright in the viewer's shot mode.

Not verified: a screen reader pass (VoiceOver, NVDA), a manual keyboard walk through each overlay, 200% and 400% zoom, an RTL mirror, rendering with Inter loaded (the checks ran offline with the system fallback font), and the Mermaid diagram.

## Coverage
| Domain | Evidence inspected | Result |
|---|---|---|
| Accessibility | labels and names on every input, button, switch and toggle (design-lint), focus ring token and `:focus-visible` rule, dialog and sheet roles, live regions on status strips and chat, skip links, heading order per artboard, reduced-motion block | 3 findings (2 fixed, 1 open MEDIUM) |
| Layout | overflow sweep of all 108 artboards at 390, 768 and 1280 px and again at 320 px; screenshots of S-1, S-8, S-10, S-11, S-12, S-13, S-14, S-15, S-16, S-17, S-19, S-20, S-22 | 6 findings, all fixed |
| Writing | every artboard string: verb-first buttons, errors with a fix, empty states with a next step, terminology (meeting, minutes, source, agent, recap), punctuation | 1 finding, fixed |
| Typography | type tokens and their use in product CSS, heading levels per artboard, tabular figures on times and counts, 16 px inputs | 2 findings, fixed |
| Colors | 23 contrast pairs computed in light and dark (all pass), semantic use of success, warning, danger, info per badge and alert, dark screenshots of S-1, S-10, S-14 | 2 findings, fixed |
| UI | button press, transitions named by property, hover behind `(hover: hover)`, overlay shadows, radius family, raw sizes in product CSS | 1 finding, open LOW |

## Findings
| Severity | Domain | Location | Before | After | Status |
|---|---|---|---|---|---|
| HIGH | Layout | S-8 to S-25 all states (app header) and S-1 to S-7, S-9 (public nav), 320 px | The phone header's "Join meeting" and the public nav's "Sign up" ran past the right edge at 320 px | The phone header shows "Join" with the accessible name "Join meeting"; the public nav wraps its links under the wordmark | fixed |
| HIGH | Layout | S-21 to S-25 all states (settings sub-nav), S-14 all tabbed states at 320 px | Sub-nav and meeting tabs scrolled sideways with no visible cue, so Delivery and Recap sat off-screen | Both lists wrap onto a second row; nothing hides past an edge | fixed |
| HIGH | Layout | S-15 all states, S-17 editing and conflict, S-22 revoke-confirm, S-23 delete-confirm, S-8 default | The overlay stage shared the class `stage` with the processing list, so the page and its dialog collapsed into a 3-column grid and the dialog sat over a squeezed page | The processing rows use `stage-item`; the overlay stage is one full-width grid cell | fixed |
| HIGH | Colors | S-10 default, S-13 rows, S-14 recording, S-8 default | Live recording used the danger hue (red badge, dot and border) for a normal state; the existing code maps `recording` to info | Recording uses info; danger stays for failures; Stop keeps the solid danger fill as the consequential action | fixed |
| MEDIUM | Typography | every artboard with a button, tab or toggle | `.app button { font: inherit }` outranked component classes, so buttons, tabs and toggles rendered at 16 px regular | `:where(.app) button { font: inherit }`, so `btn`, `tabs-trigger` and `toggle-item` set 14 px semibold | fixed |
| MEDIUM | Typography | every card (`h2.card-title`) | Card titles rendered at the 24 px h2 size, as large as section headings | `.app .card-title` uses `--text-h3` (18 px) | fixed |
| MEDIUM | Layout | S-8, S-10 to S-25 at 1024 px and up | Agent, Settings and Account were pushed to the bottom of long pages by `margin-top: auto` | A hairline and a fixed gap place them under the main nav | fixed |
| MEDIUM | Layout | S-1 to S-7, S-9 at 390 px | The About link showed on phones (specificity), so "Sign in" wrapped to two lines | About hides under 768 px; nav labels do not wrap | fixed |
| MEDIUM | Layout | S-13 long-list, S-20 long-list | The page-link rule turned "Next page" into a stacked grid; no gap marker between page 3 and page 98 | The rule targets page links only; an ellipsis marks the gap | fixed |
| MEDIUM | Accessibility | S-15 default, error, quota, duplicate, unavailable | Join meeting stays disabled until the link and consent are valid, against validate-on-submit | Kept, because the supplied design binds it; the reason text beside the button names the fix in each state | open |
| LOW | Accessibility | S-10 default, S-14 recording, waiting, processing | `role="status"` wrapped the whole strip, including the Stop button | The role sits on the status label only | fixed |
| LOW | Accessibility | every citation chip | The chip's hit area was 40 px high on phones | The `::before` inset gives 44 px | fixed |
| LOW | Writing | S-22 revoke-confirm, S-14 recap, S-23 delete-confirm, S-15 success | Straight apostrophes in rendered copy | Typographic apostrophes (’) | fixed |
| LOW | Colors | S-18 default | "Ask every time" used the warning badge for a normal policy choice | Outline badge | fixed |
| LOW | UI | product CSS (`.check input`, `.switch`, `.otp-slot`, `.brand`) | Checkbox 20 px, switch 44 by 24 px, OTP slot 52 px and wordmark 1.25rem are raw values, not tokens | Add `--size-*` tokens when the build maps the CSS into components | open |

## Verification
Passed:
- `node /home/ubuntu/Tropos/spec-factory/checks/design-lint.mjs .` reports no flag except this file before it existed.
- `node /home/ubuntu/Tropos/spec-factory/checks/ste-lint.mjs .lavish/design.html` reports no flag.
- Overflow sweep (Playwright in the viewer's `ds-shot` mode, every artboard at 390, 768 and 1280 px): no element past the artboard edge, no clipped text except the intended `sr-only` labels.
- The same sweep with the artboard at 320 px: clean after the fixes above.
- Screenshots inspected after the fixes: S-1 default (390, 1280, dark 1280), S-8 default (390, 1280), S-10 default (390, 1280, dark 1280), S-11 default (1280), S-12 default (1280), S-13 long-list (768), S-14 default and recording (1280, dark 390), S-15 default and scheduled (390, 1280), S-16 default (1280), S-17 editing (390), S-19 default (1280), S-20 conflict (390), S-22 revoke-confirm (390).
- Contrast: 23 token pairs computed in light and dark, lowest 3.97:1 for the control border (minimum 3) and 5.26:1 for muted text (minimum 4.5).
- One `btn-primary` per artboard, every `data-goto` resolves, every input has a label (design-lint).

Not verified: screen reader output, a manual keyboard walk with focus return on each overlay, 200% and 400% zoom, an RTL mirror, the Inter font in place of the fallback, and the Mermaid diagram.

## Verdict
Approve: no HIGH finding remains open; one MEDIUM (the supplied disabled Join button) and one LOW (raw control sizes) stay as work to do; screen reader, zoom and RTL checks are not verified.
