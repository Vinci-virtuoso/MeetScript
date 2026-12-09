---
type: design
project: MeetScript
created: 2026-12-09
updated: 2026-12-09
status: draft
ui: screens
platform_screens: [app-shell, auth]
---
# Design - MeetScript

> The visual spec. `tokens.css` holds every value; this file names them and says where each one
> is used. The mockup (`.lavish/design.html`) is drawn from both, and every UI ticket builds
> against the mockup. Build agents use these token and component names verbatim.
>
> Source of truth: this is an existing web rebuild. The supplied design in
> `docs/cloudflare-rebuild/DESIGN.md`, `theme.css` and `tokens.json` is binding, and the revised
> scope in `docs/agent-infrastructure/` adds the agent, inbox, scheduled and delivery screens.
> Every color, size, radius, spacing step and motion value below comes from the supplied design;
> this file renames them to the factory roles and fills the gaps the factory requires. Each gap
> is listed under "Deviations and gaps" at the end and is part of the open `needs-decision`.
> No payments: the owner ruled out billing, pricing, checkout and subscriptions.

## Direction
- **First user and context:** one person who runs or attends many Google Meet calls each week (a product designer, a researcher, an engineering lead) and owns one MeetScript meeting agent. They review minutes and approve invitations at a desk on a laptop, and check a live recording or stop it from a phone between rooms.
- **Feeling:** quiet, precise, accountable - **signature idea:** minutes with receipts. Every factual line of the minutes carries a small source chip (`03:24 · transcript`) that opens the exact transcript segment it came from.
- **Phone first or desktop first:** desktop first. The supplied layout is a 224 px sidebar desk tool; review and approval happen at a desk. Every screen still holds at 390 px, and the live controls (Stop recording, the status strip) are reachable at the top of the meeting on a phone.

## References
Read whole from `/home/ubuntu/.hermes/skills/creative/popular-web-designs/templates/`.

| Product | Source | Layout pattern | Type treatment | Component |
|---|---|---|---|---|
| Notion | notion.md | Content-first notebook page: one reading column capped near 72ch beside a narrow evidence rail, with section rhythm made by space and warm-white surface alternation instead of rules | Compressed display headings (negative tracking that relaxes as size drops: -0.025em at 48 px, 0 at 16 px) over 1.5 to 1.6 body leading | The whisper-border card: 1 px hairline in the palette tint, no default shadow, layered soft shadow only on overlays |
| Cal.com | cal.md | The product UI is the hero visual: a labelled product screenshot (our sample minutes poster) beside the headline, no illustration or decoration | Semibold 600 headings with tight 1.1 to 1.2 leading against a quiet 400 body; one weight carries every heading | The scheduling list: occurrences grouped under day headings with a mono time column, the pattern of our Scheduled screen |
| Superhuman | superhuman.md | The inbox as a two-pane triage tool: a dense message list on the left and the selected item's detail with one decisive action on the right | Generous 1.5 body leading for long reading, compact 14 px semibold labels and metadata | The restrained primary action: one filled button per view, every peer action neutral |

## Color
Hex values from the supplied front matter. Dark mode is designed, not inverted: raised surfaces use lighter tones (`#21362e`) instead of shadows, and the accent drops to the lower-saturation `#83d6b8`.

| Token | Light | Dark | Use |
|---|---|---|---|
| --color-bg | `#f6f8f6` | `#101a18` | page canvas |
| --color-surface | `#ffffff` | `#182622` | cards, sidebar, top bar, inputs |
| --color-surface-raised | `#ffffff` | `#21362e` | dialogs, sheets, menus, toasts |
| --color-surface-subtle | `#eaf1ee` | `#21362e` | secondary buttons, notices, citation chips, user chat bubbles |
| --color-surface-selected | `#eaf1ee` | `#284b3c` | current nav item, selected row, highlighted transcript segment |
| --color-text | `#172b29` | `#edf4ef` | body text and headings |
| --color-text-muted | `#526763` | `#b1c5bc` | metadata, secondary text, placeholders |
| --color-border | `#cbd7d1` | `#41564c` | hairlines between cards, rows, sections |
| --color-border-control | `#71847c` | `#819b8c` | input, select, checkbox and outline button boundaries |
| --color-accent | `#176b60` | `#83d6b8` | the one filled primary action, current nav text |
| --color-accent-hover | `#115348` | `#a1e5cb` | primary action hover |
| --color-accent-text | `#ffffff` | `#101a18` | text and icons on the accent fill |
| --color-link | `#176b60` | `#83d6b8` | prose links, citation chip text |
| --color-focus | `#146c94` | `#8ed1f4` | 2 px focus ring |
| --color-success | `#216343` | `#9ddfb4` | ready, delivered, verified |
| --color-success-bg | `#eaf5ed` | `#21362e` | success badge and alert surface |
| --color-warning | `#80520b` | `#f2ce83` | partial, pending, needs approval, sample label |
| --color-warning-bg | `#fff4d6` | `#21362e` | warning badge, alert, sample banner surface |
| --color-danger | `#a12c35` | `#ffa6af` | errors, failed, denied |
| --color-danger-bg | `#fdedef` | `#21362e` | danger badge and alert surface |
| --color-danger-solid | `#a12c35` | `#a12c35` | filled Stop recording and destructive confirm (supplied: destructive filled buttons keep danger and white in dark) |
| --color-danger-solid-text | `#ffffff` | `#ffffff` | text on the filled danger button |
| --color-info | `#235d83` | `#a9d3f3` | live recording, waiting, processing, scheduled, information (the existing code maps `recording` to info; danger stays for failures) |
| --color-info-bg | `#edf5fc` | `#21362e` | info badge and alert surface |
| --color-overlay | `#0a18137a` | `#050c0ab3` | scrim behind dialogs and sheets |

Semantic state is never color alone: every badge and alert carries an icon and a text label.

## Contrast
The factory computes each pair in light and dark and rejects a pair below its minimum. Measured values (light / dark) are in the right column for reference.

| Foreground | Background | Minimum | Measured |
|---|---|---|---|
| --color-text | --color-bg | 4.5 | 13.92 / 15.88 |
| --color-text-muted | --color-bg | 4.5 | 5.66 / 9.79 |
| --color-text | --color-surface | 4.5 | 14.85 / 14.03 |
| --color-text-muted | --color-surface | 4.5 | 6.04 / 8.65 |
| --color-text-muted | --color-surface-subtle | 4.5 | 5.26 / 7.10 |
| --color-text | --color-surface-raised | 4.5 | 14.85 / 11.51 |
| --color-text | --color-surface-selected | 4.5 | 12.95 / 8.69 |
| --color-accent | --color-surface-selected | 4.5 | 5.54 / 5.68 |
| --color-accent-text | --color-accent | 4.5 | 6.35 / 10.38 |
| --color-accent-text | --color-accent-hover | 4.5 | 8.92 / 12.33 |
| --color-link | --color-surface | 4.5 | 6.35 / 9.17 |
| --color-link | --color-surface-subtle | 4.5 | 5.54 / 7.52 |
| --color-danger | --color-bg | 4.5 | 6.72 / 9.57 |
| --color-danger | --color-surface | 4.5 | 7.17 / 8.46 |
| --color-success | --color-success-bg | 4.5 | 6.41 / 8.36 |
| --color-warning | --color-warning-bg | 4.5 | 6.12 / 8.54 |
| --color-danger | --color-danger-bg | 4.5 | 6.33 / 6.94 |
| --color-info | --color-info-bg | 4.5 | 6.43 / 8.15 |
| --color-danger-solid-text | --color-danger-solid | 4.5 | 7.17 / 7.17 |
| --color-border-control | --color-surface | 3 | 3.97 / 5.23 |
| --color-border-control | --color-surface-raised | 3 | 3.97 / 4.29 |
| --color-focus | --color-surface | 3 | 5.83 / 9.39 |
| --color-focus | --color-bg | 3 | 5.46 / 10.63 |

## Typography
One family, Inter, as supplied (the app self-hosts it with `@fontsource/inter` 400, 500 and 600; the mockup loads it from Google Fonts). Timestamps use the system monospace with tabular figures. The factory's taste list names Inter as a family to avoid; the supplied design binds it, so this design keeps it and raises the conflict in the `needs-decision`.

| Token | Value | Use |
|---|---|---|
| --font-body | "Inter", system-ui, -apple-system, "Segoe UI", sans-serif | all UI and body text |
| --font-mono | ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace | timestamps, agent address, request IDs |
| --text-caption | 0.75rem (12 px) | badges, captions; the floor |
| --text-timestamp | 0.8125rem (13 px) | mono timestamps, `tabular-nums` |
| --text-sm | 0.875rem (14 px) | labels (600), metadata, table text, buttons (600) |
| --text-base | 1rem (16 px) | body, inputs (16 px stops iOS zoom) |
| --text-lead | 1.125rem (18 px) | hero and section leads |
| --text-h3 | 1.125rem (18 px) | subsections, card titles (600) |
| --text-h2 | 1.5rem (24 px) | sections (600, -0.015em) |
| --text-h1-sm | 1.75rem (28 px) | page title under 768 px |
| --text-h1 | 2rem (32 px) | page title (600, -0.025em) |
| --text-display-sm | 2.25rem (36 px) | landing hero and tagline under 768 px |
| --text-display | 3rem (48 px) | landing hero and tagline from 768 px |
| --leading-display | 1.1 | display |
| --leading-heading | 1.2 | h1 |
| --leading-snug | 1.35 | h2, h3, card titles |
| --leading-normal | 1.5 | UI text |
| --leading-relaxed | 1.6 | body, minutes and transcript prose |
| --tracking-display / --tracking-h1 | -0.025em | display and h1 |
| --tracking-h2 | -0.015em | h2 |
| --tracking-eyebrow | 0.04em | the small uppercase eyebrow labels (set with text-transform) |
| --weight-regular / --weight-medium / --weight-semibold | 400 / 500 / 600 | body / mono timestamps / labels, buttons, headings |

Rules: minutes and transcript prose stay within `--layout-prose` (72ch). Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`. Long titles wrap; where a row truncates, the full title is in the detail view and the row's accessible name. Dates show the user's local time zone; source offsets stay elapsed `mm:ss` or `hh:mm:ss`.

## Space, shape and elevation
| Token | Value | Use |
|---|---|---|
| --space-1 | 4px | icon to label inside chips |
| --space-2 | 8px | gaps inside a group |
| --space-3 | 12px | control gaps, compact padding |
| --space-4 | 16px | phone gutter, row padding, gap between groups |
| --space-6 | 24px | card padding, grid gap, tablet gutter |
| --space-8 | 32px | desktop gutter, page header margin |
| --space-12 | 48px | section gap, empty state padding |
| --space-16 | 64px | landing section rhythm |
| --size-control | 44px | every button, input and nav link height (touch target) |
| --size-control-sm | 32px | citation chips, compact badges-as-links (desktop only; 44 px hit area through padding on phones) |
| --size-header / --size-topbar | 56px / 64px | phone header / desktop top bar |
| --layout-sidebar | 224px | desktop sidebar |
| --layout-content-max | 1240px | app content width |
| --layout-form / --layout-auth / --layout-dialog / --layout-dialog-confirm | 560 / 420 / 560 / 480px | settings forms, auth card, join dialog, destructive confirm |
| --radius-sm | 6px | badges, chips, code, small controls |
| --radius-md | 10px | inputs, buttons, alerts |
| --radius-lg | 16px | cards, dialogs, sheets |
| --radius-pill | 999px | avatars, switch thumbs, status dots |
| --border-hairline | 1px | every border, tinted `--color-border` or `--color-border-control` |
| --shadow-overlay | 0 12px 40px #10231b29 (dark #050c0a5c) | dialogs and sheets only |
| --shadow-popover | layered 8px and 1px, green-black tint | menus, listboxes, toasts |

Cards have a hairline border and no shadow (supplied). A selected or interactive card changes border and surface, never floats.

## Motion
| Token | Value | Use |
|---|---|---|
| --duration-fast | 120ms | press, hover, toggle, tab switch |
| --duration-normal | 180ms | menus, listboxes, toasts in |
| --duration-slow | 240ms | dialogs, sheets |
| --duration-reveal | 600ms | landing section and headline reveals |
| --duration-scene | 2400ms | the hero product moment, once |
| --ease-standard | cubic-bezier(0.2, 0, 0, 1) | all interface motion (supplied) |
| --ease-emphasized | cubic-bezier(0.16, 1, 0.3, 1) | landing reveals only |
| --motion-press-scale | 0.96 | pressed button scale |
| --motion-reveal-distance | 12px | rise of a revealed element |
| --motion-stagger | 70ms | word and item stagger |

Transform and opacity only. A theme switch suppresses every transition for one frame, so colors change at once instead of smearing. No pulsing recording dot unless a real audio signal exists, no waveform unless derived from real audio, no endless decorative loop.

Reduced motion: under `prefers-reduced-motion: reduce` every transition and animation is removed; state changes show at once with their static cue (color, icon, label); landing reveals show their final state; the hero shows its poster; no smooth scrolling.

## Motion storyboard
The landing's moving elements (motion platform skill). Element is the `data-motion` name on the artboards. Every row has a reduced-motion fallback. No three.js scene: the hero's live moment is the product itself (a DOM island over the poster), because the supplied design rejects decorative motion and a WebGL scene would not show product truth. Lenis smooth scroll is not used for the same reason; native scroll everywhere.

| Element | Trigger | Motion | Duration and easing | Reduced-motion fallback |
|---|---|---|---|---|
| Hero scene | page load, after the poster paints and the island is visible | the sample minutes card plays one pass: the decision line gets its highlight, the `03:24 · transcript` chip fills, and the cited transcript segment rises 12px and fades in under it; then it holds still (no loop) | 2400ms total, steps of 600ms, --ease-emphasized | the poster image: the final frame with the segment already shown, no movement |
| Hero headline | page load | the two lines of the h1 rise 12px and fade in, 70ms apart; the text is readable before and after (the h1 keeps its full accessible name) | 600ms, --ease-emphasized | the headline in place, no movement |
| Proof reveal | the proof section enters the viewport (20% visible), once | the before panel, the arrow and the after panel fade in and rise 12px, 70ms apart | 600ms, --ease-emphasized | the three panels in place |
| Tagline reveal | the tagline section crosses the trigger line, once per word | each word moves from 30% to full opacity in reading order, one word per 70ms | 600ms per word, --ease-emphasized | the tagline at full opacity, no change |
| Steps reveal | the how-it-works list enters the viewport, once | the three steps fade in and rise 12px, 70ms apart | 600ms, --ease-emphasized | the steps in place |
| FAQ item | a visitor opens or closes a question (click, Enter, Space) | the answer fades in and the chevron turns 180 degrees | 180ms, --ease-standard | the answer opens at once, the chevron flips without a turn |

Budgets (motion skill): LCP under 2.5 s with the poster as the LCP element, INP under 200 ms, CLS under 0.1 (the poster reserves its 560 by 440 box), JavaScript before any lazy chunk at most 150 KB gzip. GSAP with ScrollTrigger drives the reveals inside `gsap.context()`; no three.js import.

## Return loops
Honest only (motion skill FR-MOTION-4), mapped onto the revised product:
- **Saved object on home:** Overview opens on the meeting the user worked on last (the "Continue" card) or the live capture when one runs.
- **Opt-in email:** on Account, "Email me when a recap cannot be sent" (the operational notification of PRD FR-A06), off by default, sent through the approved mail transport only after the owner approves it.
- **Share loop:** the recap email's source links open the meeting read-only for that verified recipient (Meeting detail, `guest` state), after an email code. No public link, no audio URL.
None of: exit-intent popups, history traps, `beforeunload` outside a form with unsaved input, confirm-shaming, fake scarcity, fake live counters.

## Breakpoints
| Name | Min width | Layout change |
|---|---|---|
| phone | 0 | one column; 56 px header with menu, wordmark and Join; sidebar as a drawer (Sheet); 16 px gutter; tables become labelled rows; dialogs fill the width minus 16 px |
| tablet | 768px | 24 px gutter; two-column cards where each column has 280 px; theme switch in the header; landing hero still stacked |
| desktop | 1024px | 224 px fixed sidebar and 64 px top bar with the breadcrumb (supplied value); landing hero in two columns |
| wide | 1100px | meeting detail 8/4 content and evidence split; chat source panel beside the thread (supplied value) |

The mockup writes these as `@container app (min-width: ...)`; the app writes them as `@media (min-width: ...)`. The supplied 1024 and 1100 px values stand in for the factory's default 1200 px.

## Components
One row per reusable component. Each maps onto exactly one shadcn component (the build's vocabulary); the mockup draws it in that shape and class name.

| Component | shadcn | Variants and sizes | States | Keyboard and screen reader |
|---|---|---|---|---|
| Button | Button | `btn-primary` (one per view, accent fill), `btn` (outline, subtle fill), `btn-ghost`, `btn-link`, `btn-danger` (Stop, destructive confirm); `btn-sm` (32 px, desktop dense rows), default 44 px, `btn-icon` 44 by 44 | default, hover, focus-visible, active (scale 0.96), disabled (subtle surface, readable label, reason in text beside it), loading (Spinner plus a verb label, width kept, `aria-busy`) | Enter and Space; icon-only buttons carry an `aria-label` that names the action |
| Input | Input | text, email, url, search; one size 44 px, 16 px text | default, hover, focus-visible, disabled, error (`aria-invalid`, danger border) | label `for`; error linked by `aria-describedby` |
| Field | Field | vertical; horizontal on settings | default, error (`has-error`, one `field-error` with `role="alert"` under the control), disabled | the label names the control; nothing else under a field outside the error state |
| Textarea | Textarea | action edit, chat composer | default, focus-visible, error | in the composer Enter sends, Shift+Enter adds a line, IME composition never sends |
| Select | Select | single; trigger is a button with `aria-haspopup="listbox"` | default, open, focus-visible, disabled, error | arrows move, Enter picks, Escape closes and returns focus to the trigger |
| Checkbox | Checkbox | consent, action complete | default, checked, focus-visible, disabled, error | Space toggles; the label is the whole hit area |
| Switch | Switch | account notification opt-in, standing organizer approval | off, on, focus-visible, disabled | Space toggles; label describes the on state |
| Toggle group | ToggleGroup | theme (Light, Dark, System, icon plus label), join timing (Now, Scheduled), access (Private, Workspace) | default, pressed, focus-visible, disabled | arrows move between items, Space presses; `aria-pressed` |
| Card | Card | default; `card-flush` for lists | default, selected (border-control and selected surface) | a card is a region with a heading; never a single giant link |
| List row | Item | meeting, action, invitation, occurrence, member, session | default, hover, selected, focus-visible, disabled | the row title is the link; secondary actions follow it in tab order |
| Table | Table | delivery history, retention | default, empty, loading (skeleton rows) | `<th scope>`; under 768 px each row becomes a labelled block |
| Tabs | Tabs | meeting detail: Minutes, Transcript, Audio, Actions, Recap | default, selected (2 px accent underline), focus-visible | roving tabindex, arrows and Home and End, panels labelled by their tab |
| Dialog | Dialog | join meeting (560 px) | open, submitting, error | focus moves to the title, Escape closes, focus returns to the trigger, background inert |
| Alert dialog | AlertDialog | destructive confirm (480 px): revoke member, delete workspace content | open, confirming | the title names the action and the object; buttons are verb plus object |
| Sheet | Sheet | phone navigation drawer, action edit drawer, chat sources under 1100 px | open, closed | focus trapped, Escape closes, focus returns to the trigger |
| Dropdown menu | DropdownMenu | account menu (Account, Sign out) | closed, open | arrows move, Enter picks, Escape closes |
| Toast | Toast | sonner: success with Undo, error with Retry | in, out; an error toast stays until dismissed | `role="status"`; never over the Stop button |
| Alert | Alert | info, warning, danger, success; the sample banner | default | an error alert uses `role="alert"`, others are static text |
| Status strip | Alert | capture lifecycle: scheduled, joining, waiting, recording, stopping, processing, ready, partial, denied, failed | one per lifecycle state | text first, icon second; polite live region announces a stage change |
| Citation chip | Badge | `citation`: time plus source, as a link | default, hover, focus-visible, visited, unavailable (source deleted, no title shown) | accessible name "Source: 03:24 in the transcript" |
| Empty state | Empty | page, card | default, filtered (names the filter and offers Clear filters) | one next action |
| Skeleton | Skeleton | rows, cards, minutes paragraphs | loading (static; no shimmer under reduced motion) | `aria-hidden`; a visible `role="status"` label says what loads |
| Avatar | Avatar | 40 px initials (AvatarFallback), no photos of users | default | decorative when the name is next to it |
| Badge | Badge | neutral, success, warning, danger, info, outline | default | icon plus label; never color alone |
| Accordion | Accordion | landing FAQ | closed, open, focus-visible | Enter and Space toggle; `aria-expanded` |
| Input OTP | InputOTP | 6 digit code | default, filled, error, disabled | one input with `autocomplete="one-time-code"`, paste allowed |
| Pagination | Pagination | meetings, scheduled long lists | default, current, disabled | links with "Page 2" names; current has `aria-current` |
| Chat message | Message | user, assistant, with sources | default, streaming, stopped, error | the thread is a log; announcements at sentence ends only |
| Nav (public) | NavigationMenu | public top nav | signed out (About, Sign in, Sign up), signed in (Open notebook) | `<nav aria-label="Main">`, skip link first |
| Nav (app) | Sidebar | desktop sidebar, phone drawer | item default, hover, current (`aria-current="page"`) | `<nav aria-label="Notebook">` |
| Footer | none | public footer | default | links to About, Privacy, Terms; holds the theme switch |
| Theme switch | ToggleGroup | Light, Dark, System | default, pressed, focus-visible | arrows move, Space presses; the choice persists in this browser |
| Breadcrumb | Breadcrumb | desktop top bar | default | `<nav aria-label="Breadcrumb">`, current page has `aria-current` |
| Separator | Separator | section dividers inside cards | default | decorative |

## Iconography and imagery
- One icon set: the existing inline set in `src/components/Notebook.tsx` (24 px grid, round caps and joins, 1.75 px stroke, `currentColor`), extended in the same geometry for inbox, calendar, at-sign, mail, stop, clock, check, alert, sun, moon, monitor, chevron, copy, refresh and trash. 20 px in controls, 16 px in metadata and chips, 36 px in empty states.
- Wordmark: the transcript-line notebook icon plus "MeetScript", 20 px semibold, -0.03em.
- Imagery: no stock photos, no illustrations, no user photos. The only image is the landing poster: the sample minutes card as the product shows it, 560 by 440, one for light and one for dark, labelled "Sample meeting — not a live recording". No waveform unless derived from real audio.
- Rive: none. The research and the owner name no character, onboarding or reward animation.

## Accessibility rules
- WCAG 2.2 AA. Focus ring: `--border-focus` (2 px) solid `--color-focus` with a 2 px offset in the surface color, never removed, visible on every control in both themes.
- Touch targets at least 44 by 44 px on phone layouts (`--size-control`); citation chips get a 44 px hit area through padding on phones.
- A skip link is the first focusable element; every route moves focus to its `<h1>` after navigation and updates the document title.
- Dialogs and sheets trap focus, close on Escape and return focus to the trigger. The phone drawer does the same.
- Errors sit beside the field (`aria-invalid`, `aria-describedby` to one `role="alert"` span); the form keeps the input after a failure; the submit button stays enabled and validation runs on blur and on submit, except the Join button, which the supplied design keeps disabled until the link and consent are valid and then shows the reason as text beside it.
- Status is icon plus text, never color alone. Recording state is announced in a polite live region; nothing pulses without a real signal.
- Stream and status announcements are throttled to sentence ends or stage changes.
- Reflow at 320 px and 400% zoom without horizontal scroll; tables become labelled rows; no `maximum-scale`.
- Under `prefers-reduced-motion: reduce` all motion stops (see Motion).
- Samples are labelled "Sample meeting — not a live recording" in text, in every theme.

## Deviations and gaps
These follow the factory hard rules or fill screens the supplied design does not draw. They are listed in the `needs-decision` raised with this design.
1. **Typeface:** Inter kept (supplied, binding) although the factory taste rule avoids Inter.
2. **Theme control:** the existing native `<select>` becomes a ToggleGroup (factory hard rule; the supplied design only asks for a light, dark and system selector).
3. **Helper text:** the supplied "persistent label/helper" and the join dialog's admission sentence move into an Alert above the form; nothing sits under a field outside its error state (factory hard rule).
4. **Landing:** the supplied landing has the hero, the sample preview, three steps, a consent note and the footer. The factory adds proof (drawn as a before and after from the existing sample fixture, no invented numbers), a tagline reveal, a FAQ (answers taken from the PRD) and a final call to action, plus the one-pass hero product moment in the storyboard.
5. **New screens:** Agent, Inbox, Scheduled and Delivery settings, the Now or Scheduled join, and the Recap tab are drawn from PRD FR-A08 purposes and states with the existing patterns (list plus detail, cards, badges); the supplied design has no layout for them.
6. **Sign up and auth routes:** Sign up is the Sign in page in its `sign-up` state (`/sign-in?intent=signup`); the code step keeps the existing `/sign-in/code` route. No Google or GitHub buttons, because no provider is configured.
7. **Breakpoints:** the supplied 1024 and 1100 px values replace the factory's default 1200 px.
8. **H1 weight:** 600, not the supplied 650, because the app loads Inter 400, 500 and 600 only and a 650 would be synthesized.
