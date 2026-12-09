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
> Source of truth: this is the owner's redesign of an existing web rebuild (decision
> `design-handoff-gaps`, brief `/home/ubuntu/Tropos/.inbox/meetscript-redesign/BRIEF.md`). The new
> visual system replaces the historical look (`docs/cloudflare-rebuild/theme.css`, Inter, green
> accent). Product behavior, routes, privacy, the six digit server-verified email code, no billing,
> the Cloudflare-only runtime and every approval gate stay as specified in `docs/agent-infrastructure/`.
> No payments: the owner ruled out billing, pricing, checkout and subscriptions.

## Direction
- **First user and context:** one person who runs or attends many Google Meet calls each week (a product designer, a researcher, an engineering lead) and owns one MeetScript meeting agent. They approve invitations and review minutes at a desk on a laptop, and check or stop a live recording from a phone between rooms.
- **Feeling:** editorial, physical, exact - **signature idea:** minutes with receipts. Every factual line of the minutes ends in a dashed receipt stub (`03:24 ↗`) that opens the exact transcript segment it came from; on the landing a working vermilion typewriter types those lines onto a sheet, and the visitor can type on it too.
- **Phone first or desktop first:** desktop first for review and approval (sidebar desk tool from 1200 px), with a designed phone layout, not a shrunk one: a glass dock for the five daily places and Stop recording always at the top of the meeting.

### Owner references (binding inputs, inspected)
| Reference | Evidence inspected | What this design takes | What it does not take |
|---|---|---|---|
| Platen hero and navbar (owner's first choice) | `video/platen.mp4`, eight frames in `video/frames/`, `video/INSPECTION.md` | Unboxed nav (mark, serif wordmark, centered links, Sign in text and a pill); spaced mono eyebrow with a red dot and a fine rule; oversized narrow serif headline with an italic second line and a red full stop; ink pill with an inset round key; one physical object with a grounded shadow; a mono counter row under the object; translucent rounded controls bottom right | Its model files, logo, copy, theme swatches, pricing link and "machine is live" claim. The typewriter is original three.js geometry in the same spirit (owner correction, 2026-12-09): split hero, coral body, grounded shadow, paper, keys, carriage, a lever with a hover label, a mono sheet counter and a glass control bar |
| Linea landing | `linea-*.png`, `linea.html`, `linea-text.txt` | Pacing by section color (cream to ink bands), the split "they say / you read" demonstration (our proof), a sticky product frame beside numbered steps, mobile reflow with copy above the object | Its capsule nav, photos, review counts, testimonials and statistics |
| Quarto OTP (Code and Chill) | pasted demo notes in `BRIEF.md` | Per-slot charge and settle while the server checks, adapted to six slots | The four digits, the fixed demo code, the pretend delay, success before the server answers |
| Dart send button (Code and Chill) | pasted demo notes in `BRIEF.md` | The key folding into a plane as focused feedback after the server accepts the question | The fixed "Sent" timeline |
| AI thinking and tool calls (21st.dev, jahed) | `ai-thinking-tool-calls.png`, `chat-reference.md` | A collapsible activity trace above the answer (shadcn `Trace`) | Private reasoning text, shell, file or deploy tools |
| Rotating flavor slider (21st.dev, kedhareswer, MIT) | `rfs.mp4` frames, `rfs.webp` | A pinned stage where scroll turns one large round photo into the next, the background blends between stage colours, a dot glides along a ring of labels and small notes swap in the corners; Previous and Next at the lower corners | Food photos and copy, its code, saturated candy colours outside the stage tokens |
| Event calendar (21st.dev, murad-sinatra) | `calendar-demo-*.png`, `calendar-reference.png` | Month grid with previous, next and Today, a selected-day agenda beside it, event chips with a time | The add-event form and colour picker (no calendar sync, no event creation) |
| Adjustable glass dashboard (21st.dev, Automate Flows) | `dashboard-demo-*.png`, `dashboard-reference.png` | A slim rail beside a layered content sheet, a bottom dock on phones, restrained translucency with a solid fallback | Finance charts, balances, photo backdrop, glass behind reading surfaces |

## References
Read whole from `/home/ubuntu/.hermes/skills/creative/popular-web-designs/templates/`.

| Product | Source | Layout pattern | Type treatment | Component |
|---|---|---|---|---|
| Claude | claude.md | Chapter rhythm by light and dark section alternation: the landing moves from paper to an ink band (proof), back to paper, and ends on an ink band (final call) | A serif display at one regular weight over a sans UI, with 1.6 body leading for long reading (minutes, transcript, legal pages) | The warm whisper card: a hairline in the paper tint and a soft, warm-tinted layered shadow, never a gray drop shadow (`--shadow-xs` to `--shadow-md`) |
| Superhuman | superhuman.md | The inbox as a two-pane triage tool: a dense invitation list beside the selected invitation with one decisive action (Inbox) | Compressed display leading (0.98) with tighter tracking as size grows, against generous 1.5 body leading | The restrained primary: one filled ink button per view, every peer action an outline pill or a link |
| Cal.com | cal.md | The product UI as the visual: real app frames (the live recording frame in How it works, the mini views in the notched cards) instead of illustrations | Mono time column with tabular figures for every time and duration (agenda, transcript, receipt stubs) | The layered card stack: ring edge, soft diffuse shadow and an inset top highlight on raised surfaces (`--shadow-sheet`, `--shadow-key`) |

## Color
One warm neutral ramp (OKLCH hue about 75 to 85, no cool grays), one accent and the four status colors. Vermilion (`--color-accent`) means "the agent is here or recording" and nothing else; the filled action is ink, so the accent never competes with Stop recording (danger crimson sits more than 15 degrees of hue away). Dark mode is designed: raised surfaces get lighter (`#1e1a16` to `#28231e`), shadows give way to tone, and the accent loses chroma (`#e98c66`).

| Token | Light | Dark | Use |
|---|---|---|---|
| --color-bg | `#f4efe6` | `#15120f` | page canvas (warm paper) |
| --color-surface | `#fbf8f2` | `#1e1a16` | cards, inputs on the page, the footer |
| --color-surface-raised | `#fffdf9` | `#28231e` | dialogs, sheets, menus, the continue card, OTP slots |
| --color-surface-subtle | `#ebe4d8` | `#2f2923` | secondary fills, toggle track, tags, notched card covers |
| --color-surface-sunken | `#efe9de` | `#191612` | the app content sheet, the transcript pane, code blocks |
| --color-surface-selected | `#e4dacb` | `#3a322a` | current nav item, selected row, avatars |
| --color-border | `#dcd3c4` | `#3a332b` | hairlines between rows, cards and sections |
| --color-border-control | `#8b8172` | `#8d8374` | input, select, checkbox, outline button and source stub edges |
| --color-text | `#1d1a16` | `#f2ece2` | body text and headings |
| --color-text-muted | `#5f584e` | `#bdb3a5` | metadata, secondary text, placeholders |
| --color-action | `#1d1a16` | `#f2ece2` | the one filled action per view (ink pill), toasts, count badges |
| --color-action-hover | `#38322a` | `#ddd4c6` | ink pill hover, the inset key |
| --color-action-text | `#fbf8f2` | `#15120f` | text and icons on the ink fill |
| --color-accent | `#b4431d` | `#e98c66` | vermilion: the agent, live recording and the brand mark only |
| --color-accent-text | `#fffaf3` | `#15120f` | text on a vermilion fill (reserved; no vermilion button) |
| --color-accent-subtle | `#f6e3d7` | `#3a261d` | recording strip, cited segment, active claim, agent row |
| --color-link | `#9a3a18` | `#f0a181` | prose links and transcript time links |
| --color-focus | `#2b5fc4` | `#8fb4f5` | 2 px focus ring |
| --color-success | `#2f6a3a` | `#9dd3a2` | ready, delivered, verified |
| --color-success-bg | `#e3eedb` | `#1f2a1d` | success badge and alert surface |
| --color-warning | `#7f560b` | `#e8c27a` | partial, needs approval, sample label, conflict |
| --color-warning-bg | `#f5e8c6` | `#2f2614` | warning badge, alert and sample banner surface |
| --color-danger | `#a3243f` | `#f39aab` | errors, failed, denied, field errors |
| --color-danger-bg | `#f8e2e5` | `#341c21` | danger badge and alert surface |
| --color-danger-solid | `#a3243f` | `#b8304f` | Stop recording and destructive confirm fill |
| --color-danger-solid-text | `#fffaf3` | `#fffaf3` | text on the danger fill |
| --color-info | `#2b5a88` | `#9cc3ea` | waiting, processing, scheduled, provider accepted |
| --color-info-bg | `#e1eaf3` | `#1a2632` | info badge and alert surface |
| --color-band | `#1d1a16` | `#0d0b09` | dark pacing bands on the landing (proof, final call), the agent card |
| --color-band-text | `#f4efe6` | `#f2ece2` | text on a band |
| --color-band-muted | `#b9afa1` | `#b3a99b` | secondary text on a band |
| --color-glass | `#fbf8f2c7` | `#1e1a16cc` | translucent dock, top bar and hero controls (solid fallback: surface-raised) |
| --color-glass-edge | `#fffdf9b3` | `#f2ece21f` | 1 px edge on glass |
| --color-scrim | `#1d1a1666` | `#0a0806b8` | scrim behind dialogs and sheets |
| --color-skeleton | `#e7dfd2` | `#2c2620` | skeleton blocks |
| --color-stage-1 | `#2c374a` | `#1f2735` | journey carousel stage 1 (invite): ink blue |
| --color-stage-2 | `#7e331a` | `#5e2513` | journey carousel stage 2 (attend): burnt vermilion, the accent's dark shade |
| --color-stage-3 | `#34483b` | `#25332a` | journey carousel stage 3 (minutes): ledger green |
| --color-stage-4 | `#4e3d2c` | `#3a2d20` | journey carousel stage 4 (ask): walnut |
| --color-stage-text | `#fbf5ec` | `#f6efe4` | titles, labels, the ring dot and corner notes on every stage |
| --color-stage-muted | `#d9cfc1` | `#cfc4b5` | descriptions, the eyebrow, the ring and the counter on a stage |
| --color-scene-body | `#c9452f` | `#b4472f` | hero typewriter body (read by the scene at runtime) |
| --color-scene-metal | `#cfc9bf` | `#a8a298` | typewriter chrome: rail, lever, key rims, space bar, spool caps |
| --color-scene-key | `#1d1a16` | `#1a1714` | key tops, platen roller, keyboard bed, feet |
| --color-scene-legend | `#f4efe6` | `#e9e2d6` | key legends |
| --color-scene-paper | `#fbf7ef` | `#ece5d8` | the sheet |
| --color-scene-type | `#2a2520` | `#2a2520` | typed text in black ink; the black ink swatch |
| --color-scene-cite | `#b4431d` | `#a8401d` | typed labels and time codes in vermilion ink; the vermilion swatch |
| --color-scene-shadow | `#3a2412` | `#050403` | the grounded shadow under the machine |

Semantic state is never color alone: every badge, strip and alert carries an icon and a text label. Glass is a treatment on chrome and on one illustration, the How it works Meet call (frosted panels over the blurred CC0 meeting photo, solid ink band fallback) (dock, top bar, hero controls); text on glass is measured against the solid fallback `--color-surface-raised`, which is what `prefers-reduced-transparency` and browsers without `backdrop-filter` render.

## Contrast
The factory computes each pair in light and dark and rejects a pair below its minimum. The measured column (light / dark) is for reference.

| Foreground | Background | Minimum | Measured |
|---|---|---|---|
| --color-text | --color-bg | 4.5 | 15.13 / 15.88 |
| --color-text-muted | --color-bg | 4.5 | 6.13 / 9.02 |
| --color-text | --color-surface | 4.5 | 16.35 / 14.71 |
| --color-text-muted | --color-surface | 4.5 | 6.62 / 8.36 |
| --color-text | --color-surface-raised | 4.5 | 17.06 / 13.24 |
| --color-text-muted | --color-surface-raised | 4.5 | 6.91 / 7.53 |
| --color-text-muted | --color-surface-subtle | 4.5 | 5.55 / 6.94 |
| --color-text-muted | --color-surface-sunken | 4.5 | 5.81 / 8.72 |
| --color-text | --color-surface-selected | 4.5 | 12.54 / 10.70 |
| --color-text-muted | --color-surface-selected | 4.5 | 5.08 / 6.08 |
| --color-text | --color-accent-subtle | 4.5 | 13.94 / 12.12 |
| --color-action-text | --color-action | 4.5 | 16.35 / 15.88 |
| --color-action-text | --color-action-hover | 4.5 | 11.95 / 12.71 |
| --color-accent-text | --color-accent | 4.5 | 5.38 / 7.47 |
| --color-accent | --color-bg | 3 | 4.87 / 7.47 |
| --color-link | --color-surface | 4.5 | 6.62 / 8.33 |
| --color-link | --color-bg | 4.5 | 6.13 / 8.99 |
| --color-danger | --color-bg | 4.5 | 6.36 / 8.91 |
| --color-danger | --color-surface | 4.5 | 6.88 / 8.25 |
| --color-danger-solid-text | --color-danger-solid | 4.5 | 7.02 / 5.66 |
| --color-success | --color-success-bg | 4.5 | 5.40 / 8.72 |
| --color-warning | --color-warning-bg | 4.5 | 5.32 / 8.83 |
| --color-danger | --color-danger-bg | 4.5 | 5.90 / 7.51 |
| --color-info | --color-info-bg | 4.5 | 5.91 / 8.34 |
| --color-band-text | --color-band | 4.5 | 15.13 / 16.72 |
| --color-band-muted | --color-band | 4.5 | 8.01 / 8.48 |
| --color-border-control | --color-surface | 3 | 3.61 / 4.64 |
| --color-border-control | --color-surface-raised | 3 | 3.77 / 4.17 |
| --color-border-control | --color-bg | 3 | 3.35 / 5.00 |
| --color-focus | --color-surface | 3 | 5.60 / 8.25 |
| --color-focus | --color-bg | 3 | 5.18 / 8.90 |
| --color-focus | --color-surface-raised | 3 | 5.84 / 7.42 |
| --color-stage-text | --color-stage-1 | 4.5 | 11.06 / 13.13 |
| --color-stage-text | --color-stage-2 | 4.5 | 8.16 / 10.51 |
| --color-stage-text | --color-stage-3 | 4.5 | 9.07 / 11.60 |
| --color-stage-text | --color-stage-4 | 4.5 | 9.55 / 11.67 |
| --color-stage-muted | --color-stage-1 | 4.5 | 7.79 / 8.73 |
| --color-stage-muted | --color-stage-2 | 4.5 | 5.74 / 6.98 |
| --color-stage-muted | --color-stage-3 | 4.5 | 6.39 / 7.70 |
| --color-stage-muted | --color-stage-4 | 4.5 | 6.73 / 7.75 |
| --color-band | --color-stage-text | 4.5 | 15.99 / 17.36 |
| --color-scene-type | --color-scene-paper | 4.5 | 14.20 / 12.11 |
| --color-scene-cite | --color-scene-paper | 4.5 | 5.22 / 4.91 |
| --color-scene-legend | --color-scene-key | 4.5 | 15.13 / 13.87 |

## Typography
Three cuts in two families: Instrument Serif for display (one regular weight, with its italic for the second line of a headline), Geist for every UI and body string, and Geist Mono (the same superfamily) for time codes, addresses and spaced eyebrows, always with tabular figures. The review mockup inlines the font files; the app self-hosts the same fonts (Geist 400, 500, 600; Geist Mono 400, 500; Instrument Serif 400 and 400 italic) with `font-display: swap`. Inter is gone.

| Token | Value | Use |
|---|---|---|
| --font-display | "Instrument Serif", "Iowan Old Style", Georgia, serif | headlines, page titles, card titles in the serif variant, the wordmark |
| --font-body | "Geist", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif | all UI and body text |
| --font-mono | "Geist Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace | time codes, receipt stubs, agent address, eyebrows, request IDs |
| --text-caption | 0.75rem (12 px) | badges, eyebrows, captions; the floor |
| --text-meta | 0.8125rem (13 px) | mono metadata and receipt stubs |
| --text-sm | 0.875rem (14 px) | labels, table text, buttons, nav |
| --text-base | 1rem (16 px) | body and every input (16 px stops iOS zoom) |
| --text-lead | 1.125rem (18 px) | leads, FAQ questions, h3 |
| --text-h3 | 1.25rem (20 px) | OTP digits, small headings |
| --text-h2 | 1.75rem (28 px) | serif section and card titles, dialog titles, minutes summary |
| --text-title-sm | 2.25rem (36 px) | page titles and landing section titles on phones |
| --text-title | 2.75rem (44 px) | page titles from 768 px |
| --text-display-sm | 3.25rem (52 px) | hero on phones, section titles from 1200 px |
| --text-display | 4.25rem (68 px) | hero from 768 px, tagline from 1200 px |
| --text-display-xl | 5.5rem (88 px) | hero from 1200 px |
| --leading-display / --leading-title | 0.98 / 1.05 | serif display and titles (short lines only) |
| --leading-heading / --leading-snug | 1.25 / 1.35 | h2, h3, labels, rows |
| --leading-normal / --leading-relaxed | 1.5 / 1.6 | UI text / minutes, transcript, legal prose |
| --tracking-display / --tracking-title / --tracking-heading | -0.015em / -0.01em / -0.005em | display, titles, sans headings |
| --tracking-eyebrow / --tracking-label | 0.12em / 0.04em | uppercase mono eyebrows / mono labels and tags |
| --weight-regular / --weight-medium / --weight-semibold | 400 / 500 / 600 | body and serif / labels, nav / buttons, card titles |

Rules: prose stays within `--layout-prose` (68ch). Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`. Case is set with `text-transform`, copy is stored in sentence case. Long names and addresses wrap (`overflow-wrap: anywhere`); where a row truncates (inbox subject, calendar chip), the full value is in the detail view and the accessible name. Dates show the user's time zone; source offsets stay elapsed `mm:ss` or `h:mm:ss`. Antialiasing is set once on the app root.

## Space, shape and elevation
| Token | Value | Use |
|---|---|---|
| --space-1 / --space-2 / --space-3 | 4 / 8 / 12px | inside a group: icon to label, control gaps, compact padding |
| --space-4 / --space-5 / --space-6 | 16 / 20 / 24px | phone gutter, row and card padding, gap between groups |
| --space-8 / --space-10 / --space-12 | 32 / 40 / 48px | tablet gutter, page header margin, desktop gutter |
| --space-16 / --space-20 / --space-24 / --space-32 | 64 / 80 / 96 / 128px | landing section rhythm (80 on phones, 128 from 1200 px) |
| --size-control / --size-control-sm / --size-control-lg | 44 / 36 / 52px | every control on phones / dense desktop rows / hero action |
| --size-key | 32px | the inset round key in the ink pill |
| --size-icon / --size-icon-sm | 20 / 16px | icons in controls / in metadata and badges |
| --size-avatar | 36px | initials avatars |
| --size-header / --size-dock | 64 / 64px | desktop top bar / phone dock |
| --size-day | 112px | month grid day cell |
| --layout-site / --layout-content | 1280 / 1200px | marketing width / app content width |
| --layout-sidebar / --layout-rail | 248 / 88px | sidebar from 1200 px / icon rail from 768 px |
| --layout-evidence | 360px | the source rail beside the minutes |
| --layout-form / --layout-auth / --layout-dialog / --layout-dialog-confirm / --layout-hero-copy | 560 / 440 / 600 / 480 / 560px | settings forms, auth column, join dialog, destructive confirm, hero copy |
| --layout-prose | 68ch | reading measure |
| --radius-xs / --radius-sm / --radius-md | 6 / 10 / 14px | receipt stubs and tags / options and nav items / inputs, alerts, OTP slots |
| --radius-lg / --radius-xl / --radius-pill | 20 / 28 / 999px | cards / dialogs, content sheet, notched covers / buttons, badges, toggles |
| --border-hairline / --border-focus | 1 / 2px | every border / the focus ring |
| --shadow-xs / --shadow-sm / --shadow-md / --shadow-lg | warm layered, see tokens.css | cards / continue card / menus, mini frames / dialogs, sheets, dock |
| --shadow-sheet | inset top highlight plus a long soft drop | the app content sheet |
| --shadow-key | inset highlight plus a tight contact shadow | the ink pill and the hero key |
| --z-sticky / --z-dock / --z-dropdown / --z-overlay / --z-dialog / --z-toast | 10 / 20 / 30 / 40 / 50 / 60 | stacking order |

One radius family (6 to 28 px, pills for controls). Nested surfaces follow outer = inner + padding where the inset is even (content sheet 28 px around 20 px cards). Shadows are tinted to the paper (`#2a1d10` alpha) in light and to near-black in dark, never gray.

## Motion
| Token | Value | Use |
|---|---|---|
| --duration-fast | 150ms | press, hover, toggles, tab switch, receipt stub hover |
| --duration-normal | 200ms | menus, listboxes, toasts in, accordion, OTP slot rise |
| --duration-slow | 300ms | dialogs, sheets, the hero canvas fade-in |
| --duration-reveal | 800ms | landing headline and section reveals |
| --duration-keystroke | 120ms | one key travel on the hero typewriter (down in 35 %, back in 65 %) |
| --duration-carriage | 360ms | carriage return slide; the paper feed takes 70 % of it |
| --duration-type-interval | 55ms | mean time per character of the sample typing (spaces 1.6x, line ends 7x) |
| --ease-standard | cubic-bezier(0.2, 0, 0, 1) | all interface motion |
| --ease-out | cubic-bezier(0.16, 1, 0.3, 1) | landing reveals, the send key, OTP settle |
| --ease-in-out | cubic-bezier(0.65, 0, 0.35, 1) | the hero paper feed |
| --motion-press-scale | 0.96 | pressed button scale (never on disabled) |
| --motion-rise / --motion-rise-lg | 12 / 20px | rise of a revealed element / of a headline word |
| --motion-stagger | 70ms | word and item stagger |
| --motion-blur | 4px | enter blur on small text only |

Transform and opacity only (plus a short blur on small text). Interactive state uses transitions, not keyframes. A theme switch suppresses every transition for one frame. No pulsing recording dot unless a real audio signal exists, no waveform unless derived from real audio, no endless decorative loop: the hero scene plays once and holds, with Pause and Replay.

Interaction moments in the app (CSS or a small island, never a library):
- **Code slots (Quarto idea, six digits):** while the server checks, the six slots rise 2 px in turn (`--duration-normal`, `--ease-out`, 70 ms apart) and settle; the success check appears only after the server verifies the code. Focus never moves, paste and `one-time-code` autofill work, and the slots never reorder.
- **Send key (Dart idea):** after the server accepts the question, the send key folds into a paper plane that leaves 24 px up and right and fades (`--duration-slow`, `--ease-out`); the key comes back for the next question. A failed request keeps the question and shows Retry; nothing says "Sent" before the server does.

Reduced motion: under `prefers-reduced-motion: reduce` every transition and animation drops to 0 ms; state changes show at once with their static cue (color, icon, label); landing reveals show their final state; the hero shows its poster with "Start the typewriter" (an opt-in, no autoplay, no tilt, moves happen at once); nothing is pinned or scrubbed and native scroll stays.

## Motion storyboard
The landing's moving elements (motion platform skill). Element is the `data-motion` name on the artboards. Every row has a reduced-motion fallback. The hero lane is an object-centric product moment (one hero object, poster first), not decoration: the object types the product's output, and the visitor can type on it. The hero and landing scroll rows below run in the review prototype (see Landing preview). The prototype uses GSAP ScrollTrigger for the How it works scenes, a Remotion Player for the journey carousel, IntersectionObserver and the Web Animations API. The production build can port the reveals to GSAP with ScrollTrigger inside `gsap.context()` and import three.js dynamically after the first paint. Both keep native scroll.

| Element | Trigger | Motion | Duration and easing | Reduced-motion fallback |
|---|---|---|---|---|
| Hero scene | page load, after the poster paints, when the stage is visible and the browser is idle | the three.js typewriter fades in over its poster (canvas opacity 0 to 1 after its first rendered frame, then the poster goes to opacity 0); on a fine pointer the machine turns toward the pointer, at most 4 degrees of yaw and 2 of pitch, eased frame-rate independently; hover or focus on a physical control (lever, platen knob, ribbon spool, paper) shows its name in an ink label at the part and a focus-colour halo; the loop renders only on change and stops off-screen and in a hidden tab | fade-in 300ms (--duration-slow), --ease-out; tilt time constant 160ms | the poster (the sample sheet, 13 lines) with "Start the typewriter"; no canvas, no tilt |
| Sample typing | when the scene is live, once | the sample minutes type themselves: each character presses its key, prints on the sheet and moves the carriage one column; each line end returns the carriage and feeds the paper; the sheet counter updates; selecting Type, the paper or any control stops it at once (the stop mechanism for motion that runs longer than 5 seconds; Type's name says so: "Stop the sample and type"); it also stops off-screen and in a hidden tab. No Pause, Play or Replay control (owner feedback) | --duration-type-interval per character (jittered 0.55x to 1.45x), keys --duration-keystroke | no autoplay; the poster shows the finished sheet and the counter at line 13 |
| Typing | the visitor selects the paper or Type (or taps the paper on a phone) and types; Escape leaves | each character presses its key (down 0.07 units and back), prints at the carriage in the chosen ink and moves the carriage one column; Backspace removes the last character; a full line wraps with a carriage return; a full sheet starts a new one | --duration-keystroke, --ease-out | after "Start the typewriter": the same characters print, with the key, the carriage and the paper set at once (no travel) |
| Carriage return | Enter, the lever on the machine, or the Carriage return control | the carriage slides back to column 1, the lever swings 16 degrees and back, the paper feeds up one line and the platen turns one line | --duration-carriage, --ease-out; feed 70% of it, --ease-in-out | the carriage, the lever and the paper are set at once |
| Line feed | the right platen knob or the Line feed control | the paper feeds up one line and the platen turns; the carriage stays at its column | --duration-carriage x 0.7, --ease-in-out | the paper is set at once |
| Hero headline | page load | the two lines of the h1 rise 20px and fade in, line by line, 70ms apart; the eyebrow, lead and actions follow at 70ms steps; the h1 keeps its full accessible name and is readable before the reveal | 800ms, --ease-out | the headline and copy in place, no movement |
| Proof reveal | the proof band enters the viewport (top at 82%), once | "They said" then "You get" fade in and rise 12px, 70ms apart; the cited 03:24 row and its stub highlight together | 800ms, --ease-out | both panes and the highlight in place |
| Tagline reveal | scroll the tagline into view | words brighten in reading order, tied to scroll position; scrolling back reverses the effect. The sentence has one `aria-label` and the words are `aria-hidden` | between 82% and 40% of the viewport | the tagline at full opacity |
| Steps scene | the section reaches the top of the viewport (768 px and wider, 600 px tall and taller); below that, each step scrolls into view | GSAP ScrollTrigger pins the section and scrubs a horizontal track through three scenes, with a progress rail and a velocity skew of at most 7 degrees. The invite card flies in, the agent address pops and an Approved stamp lands; Meet tiles assemble, the agent tile rises with its ring, and the Stop bar drops; transcript lines enter, connector paths draw to the receipt stubs and recap emails fan out. Snaps to each scene. Smaller screens scrub each scene vertically without a pin | scrubbed by scroll, 0.8 s smoothing; snap 0.3 to 0.8 s | three stacked scenes in their finished state; no pin, skew or scrub |
| Journey carousel | the section reaches the top of the viewport | a Remotion Player is pinned and seeked frame by frame by scroll: a large circular CC0 photo turns and swaps into the next journey (planner, meeting table, handwritten notes, laptop), the stage colour blends, a dot glides along a ring of four labels and paper notes slide in at the corners; the title and description cross-fade above; Previous and Next scroll to a journey; snaps to each journey | 90 frames per journey, eased 0.65/0/0.35/1; scrub 0.5 s | the four journeys as a static list with round photos |
| FAQ item | a visitor opens or closes a question (click, Enter, Space) | the answer fades in and the chevron turns 180 degrees | 200ms, --ease-standard | the answer opens at once, the chevron flips without a turn |
| Final call | the final band enters the viewport, once | the heading and the ink pill fade in and rise 12px, 70ms apart | 800ms, --ease-out | the heading and the action in place |

Budgets (motion skill): LCP under 2.5 s with the poster `<img>` (AVIF with a WebP fallback, 1120 by 960, `fetchpriority="high"`) as the LCP element, INP under 200 ms, CLS under 0.1 (the poster carries width and height and the canvas sits on top of it), at most 150 KB gzip of JavaScript before the lazy three.js chunk (the prototype's scene and three.js together are 136 KB gzip), device pixel ratio capped at 2, the shadow map renders only while the machine moves, the render loop renders only on change and stops off-screen and on `visibilitychange`, every geometry, material, texture, the shadow map and the renderer are disposed on unmount, and a lost WebGL context falls back to the poster. The scene is original geometry (an extruded body profile with two cheeks, 39 round keys with canvas legends, a space bar, a rubber platen with two knobs, a bent chrome lever, two ribbon spools, a name plate and a sheet with the typed text as a canvas texture); no third-party model, no copied asset.

## Landing preview
- `.lavish/landing-prototype.html` is the full-width landing review and also opens from disk. It inlines three.js, the scene, the fonts and the poster. No server, login or network is required to open the file from disk.
- `.lavish/design.html` is the full design board. S-1 runs the landing motion in Prototype view; Board and reference shots (`?ds-shot=`) keep the poster. For full-width scroll review, use the dedicated landing file instead of the fixed-width artboard.
- The preview plays the hero copy entrance plus proof, consent and closing reveals. The words of the tagline respond to scroll position. How it works is a pinned GSAP horizontal ride through three animated scenes (stacked and scrubbed on phones). What your agent handles is a pinned Remotion carousel of four CC0 meeting photos with Previous and Next controls. The calendar lets you select days, the chat lets you expand sample source activity, and the meeting view demonstrates the glass workspace treatment. The FAQ opens in place. These are local sample interactions, not live scheduling, chat or recording.
- The original Lavish link loaded all 109 artboards at once inside the editor; the editor's layout gate was still waiting after the board HTML had rendered. It also loaded remote fonts and a Mermaid script. The dedicated landing avoids the board, and the full board no longer depends on those remote assets.
- `.lavish/prototype-src/` contains the editable source, bundler and verification scripts. `.lavish/THIRD-PARTY.md` lists the licenses.

### Hero prototype

**What works in the prototype now:** the sample sheet types itself once and stops when the visitor selects Type, the paper or any control; Type, a click on the paper or a tap moves focus into the sheet field, and keys then press, print and move the carriage; Enter, the lever or the Carriage return control returns the carriage and feeds the paper; the right platen knob or Line feed feeds a line; the paper rises as lines build up and a full sheet starts a new one; the ribbon spools or the ink swatches switch black and vermilion ink; New sheet and Sound (off by default, a synthesized click and bell only after the visitor turns it on); hover or focus on a physical control names it at the part; the machine turns a little toward a fine pointer; the loop stops off-screen and in a hidden tab; destroy disposes every GPU resource; reduced motion and no WebGL keep the poster.

**What it is not:** a local demo with labelled sample text. No microphone, no meeting, no audio, no AI and no network call. It does not prove any MeetScript capture claim.

**What the build adds (ticket 015):** the same scene as a React island (`HeroScene`) with `import("three")` after the poster paints, `three@0.186.1` pinned (the prototype bundles the local three.js 0.180.0 from the design box; the API used is the same), the poster as AVIF with a WebP fallback through `<picture>`, `window.__heroFrames` in dev and test builds, production wiring for the previewed reveals and component states, and the Playwright checks of the motion skill. The scene source in `prototype-src/` is the reference; the build ports it, it does not invent a new one.

**Verification status (exact, 2026-12-09):** headless Chromium with software WebGL (SwiftShader), script `.lavish/prototype-src/tw-verify.mjs`, evidence in `.spec/design/evidence/typewriter/`.
- Full run on the build before the last four fixes: 53 of 53 checks passed (live scene over the poster, non-empty canvas, autoplay and Pause, sound off by default, no key hijack before opt-in, focus and hover labels on the lever and the knob, key travel, text on the paper, carriage per column, Enter return and paper feed with frames that differ at 40 and 120 ms, paper rise, lever, knob and spool clicks, tilt within 4 degrees, ink, New sheet, Download, Sound, status region, loop off off-screen and in a hidden tab, dispose to 0 geometries and 0 textures, mobile 390 light and dark with 44 px targets and tap to type, desktop dark tokens, no-WebGL and reduced-motion fallbacks, the scene inside `design.html`, no page or console errors). Its `report.json` was overwritten by the interrupted rerun, so the 53-check log is not on disk; the screenshots from the final partial run are.
- Last fixes after that run: Escape returns focus to Type, the ink swatches are a roving ToggleGroup with arrow keys, the stage chip has a solid background, test hooks removed.
- Rerun on the final build: interrupted by the owner's timebox. Every desktop check up to the mobile section passed, including the two new ones (Escape focus to Type, ink arrow keys). It stopped at a mobile element screenshot that timed out waiting for the element to be stable. This is a test-harness limitation of software WebGL (requestAnimationFrame runs at about 1 to 3 frames per second under SwiftShader with vsync), not a shown product bug; the same mobile checks passed in the previous full run.
- Not rerun on the final build: mobile dark, tablet 768 (new check, never run), desktop dark, no-WebGL, reduced motion, the viewer checks and the console-error sweep.
- Not verified at all: a real GPU, real phones, frame rate, INP, sound output, screen readers, 200% zoom.
- Known harness limits (not product bugs): rAF starvation under SwiftShader without `--disable-gpu-vsync`; page screenshots hang with `--disable-frame-rate-limit`; tilt and IntersectionObserver timings need long waits there.

## Return loops
Honest only (motion skill FR-MOTION-4), mapped onto the product:
- **Saved object on home:** Home opens on the meeting the user worked on last (the "Continue where you left off" card) or on the live capture when one runs.
- **Opt-in email:** on Account, "Email me when a recap cannot be sent" (the operational notification of PRD FR-A06), a switch that is off by default for new users, sent through the approved mail transport only after the owner approves outbound mail.
- **Share loop:** the recap email's source links open the meeting read-only for that verified recipient (Meeting detail `guest`, after an email code). No public link, no audio URL.
None of: exit-intent popups, history traps, `beforeunload` outside a form with unsaved input, confirm-shaming, fake scarcity, fake live counters.

## Breakpoints
| Name | Min width | Layout change |
|---|---|---|
| phone | 0 | one column; 16 px gutter; public nav: mark, wordmark, Sign up and a menu button; app: 60 px header (menu, wordmark, Join, account) and the glass dock (Home, Meetings, Inbox, Scheduled, Chat); dialogs rise from the bottom; tables become labelled rows; every control 44 px |
| tablet | 768px | 32 px gutter; Sign in shows in the public nav; the app sidebar becomes an 88 px icon rail and the content sits on a raised paper sheet with a 64 px top bar; dense controls drop to 36 px; dialogs center; the month grid replaces the week strip |
| desktop | 1200px | 48 px gutter; public page links in the nav; hero in two columns (5 to 7); the 248 px sidebar with labels, the workspace Select and the agent chip; meeting detail beside the 360 px source rail; Inbox list beside the detail; chat sources beside the thread; tables return to rows |

The mockup writes these as `@container app (min-width: ...)`; the app writes them as `@media (min-width: ...)`. The historical 1024 and 1100 px breakpoints are replaced by 768 and 1200 px.

## Components
One row per reusable component. Each maps onto exactly one shadcn component (the build's vocabulary); the mockup draws it in that shape and class name.

| Component | shadcn | Variants and sizes | States | Keyboard and screen reader |
|---|---|---|---|---|
| Button | Button | `btn-primary` (ink pill, one per view), `btn` (outline pill), `btn-ghost`, `btn-subtle`, `btn-danger` (Stop recording, destructive confirm), `btn-inverse` (on an ink band), `btn-key` (hero pill with the inset round key); `btn-sm` (36 px from 768 px, 44 px on phones), default 44 px, `btn-lg` 52 px, `btn-icon` 44 by 44 | default, hover, focus-visible, active (scale 0.96), disabled (subtle fill, readable label, the reason in text beside it), loading (spinner plus a verb label, width kept, `aria-busy`), error (the form shows the error, the button stays enabled) | Enter and Space; icon-only buttons have an `aria-label` that names the action |
| Input | Input | text, email, url, search (with a leading icon in an InputGroup); 44 px, 16 px text; `input-mono` for links | default, hover, focus-visible, disabled, error (`aria-invalid`, danger edge) | label `for`; error linked by `aria-describedby` |
| Field | Field | vertical; horizontal rows on settings | default, error (`has-error`, one `field-error` with `role="alert"` under the control), disabled | the label names the control; nothing sits under a field outside its error state |
| Textarea | Textarea | action notes, chat composer | default, focus-visible, error | in the composer Enter sends, Shift+Enter adds a line, IME composition never sends |
| Select | Select | single; the trigger is a button with `aria-haspopup="listbox"` (workspace, stop after, recap recipients, chat scope) | default, open, focus-visible, disabled, error | arrows move, Enter picks, Escape closes and returns focus to the trigger |
| Checkbox | Checkbox | consent, action complete | default, checked, focus-visible, disabled, error | Space toggles; the label is the whole hit area |
| Switch | Switch | recap failure email, standing organizer approval, guest link access | off, on, focus-visible, disabled | Space toggles; the name describes the on state |
| Toggle group | ToggleGroup | theme (Light, Dark, System), join timing (Now, Scheduled), access (Private, Workspace), calendar view (Month, Agenda), filter chips | default, pressed, focus-visible, disabled | arrows move, Space presses; `aria-pressed` |
| Input OTP | InputOTP | six slots over one input | empty, typing, checking (slots rise in turn), wrong code, expired, locked, verified | one input with `autocomplete="one-time-code"` and `inputmode="numeric"`; paste allowed; the slots are visual only |
| Card | Card | default, `card-flush` (lists), `card-sunken`, the continue card, the agent card on an ink band | default, selected, focus-within | a region with a heading; never one giant link |
| Journey carousel | Carousel | landing only: a pinned stage (`--color-stage-1..4`) with a Remotion composition (round photo, label ring, corner notes) and HTML title, lead, counter and Previous and Next (`btn-icon btn-inverse`) | per journey 1 to 4; first and last disable Previous or Next; reduced motion and the board show the static list of four journeys with round photos | the four journeys are a real list for screen readers; the drawn stage is `aria-hidden`; Previous and Next are buttons with names; a status region announces "2 of 4: title"; the focus ring is `--color-stage-text` on a stage |
| Scene ride | none | landing How it works: three scenes (scene 2, the Meet call, is frosted glass over the blurred CC0 team-meeting photo: a glass top bar with Stop recording, four glass tiles with the agent tile ringed and glowing in vermilion, and a Meet-style control dock; solid `--color-band` under reduced transparency or without `backdrop-filter`), each a numeral (`--text-display-xl`, accent), a title (`--text-title-sm`, `--text-title` when pinned), a lead and an illustration built from existing components (Badge, Tag, Source stub, Button `btn-danger btn-sm`, Toast, Avatar) on a raised card, the ink band or the sunken surface | static finished (default, reduced motion, board); pinned and scrubbed from 768 px wide and 600 px tall; stacked and scrubbed below | the illustrations are `aria-hidden`; the copy is an ordered list of three steps with real headings |
| Approval stamp | none | inside the Scene ride only: mono, `--text-lead`, semibold, eyebrow tracking, a `--border-focus` vermilion edge on the raised surface, turned 9 degrees | static | decorative (`aria-hidden` with its scene) |
| List row | Item | meeting, action, invitation, occurrence, member, session | default, hover, selected, focus-visible, disabled | the row title is the link; secondary actions follow it in tab order |
| Receipt stub | Badge | a source link: time plus an arrow, dashed edge | default, hover (solid edge), focus-visible, current (solid, accent fill), gone (dotted, after retention) | accessible name "Source: 03:24 in the transcript"; 44 px hit area through a pseudo-element |
| Badge | Badge | neutral, success, warning, danger, info, accent (recording dot), outline, count | default | icon plus label; never color alone |
| Table | Table | delivery history, sessions | default, empty, loading (skeleton rows) | `<th scope>`; under 1200 px each row becomes a labelled block |
| Tabs | Tabs | meeting detail: Minutes, Transcript, Audio, Actions, Recap | default, selected (2 px ink rule), focus-visible | roving tabindex, arrows, Home and End; panels labelled by their tab; the list scrolls on phones with the next tab peeking |
| Dialog | Dialog | join meeting (600 px; a bottom sheet on phones) | open, submitting, error, success | focus moves to the title, Escape closes, focus returns to the trigger, background inert |
| Alert dialog | AlertDialog | destructive confirm (480 px): remove member, delete workspace content | open, confirming | the title names the action and the object; buttons are verb plus object; typed confirmation for deletion |
| Sheet | Sheet | phone navigation drawer, action edit drawer, chat sources under 1200 px | open, closed | focus trapped, Escape closes, focus returns to the trigger |
| Dropdown menu | DropdownMenu | account menu (Account, Your agent, Workspace settings, Theme, Sign out) | closed, open | arrows move, Enter picks, Escape closes |
| Toast | Toast | sonner: success with Undo, error with Retry; ink surface | in, out; an action or error toast stays until dismissed | `role="status"`; never over Stop recording or the dock |
| Alert | Alert | info, warning, danger, success; the sample banner; the offline bar | default | an error alert uses `role="alert"`, others are static text |
| Status strip | Alert | capture lifecycle: scheduled, joining, waiting, recording (accent subtle), stopping, processing (stages from the server), ready, partial, auth-required, failed | one per lifecycle state | text first, icon second; a polite live region announces a stage change; Stop is a real button in the strip |
| Trace | Trace | chat activity: question sent, meetings found, passages read, composing | running, done, error, collapsed | lines bind to real retrieval events only; the trigger is a button with `aria-expanded` |
| Chat message | Message | user bubble (ink), assistant answer with receipt stubs | default, streaming, stopped, error | the thread is a log; announcements at sentence ends only |
| Calendar | Calendar | month grid from 768 px, week strip on phones, day agenda | today, selected, conflict, cancelled, on hold, out of month | arrows move between days, Enter selects; each day has its full date as its name; state is text plus color |
| Empty state | Empty | page, card | default, filtered (names the filter and offers Clear filters) | one next action |
| Skeleton | Skeleton | rows, cards, minutes paragraphs | loading (static) | `aria-hidden`; a visible `role="status"` label says what loads |
| Avatar | Avatar | 36 px initials (AvatarFallback), 56 px on Account, the agent avatar (ink with a vermilion dot) | default | decorative when the name is next to it |
| Accordion | Accordion | landing FAQ | closed, open, focus-visible | Enter and Space toggle; `aria-expanded` and `aria-controls` |
| Pagination | Pagination | meetings, scheduled long lists | default, current, disabled | links named "Page 2"; current has `aria-current` |
| Breadcrumb | Breadcrumb | app top bar | default | `<nav aria-label="Breadcrumb">`, current page has `aria-current` |
| Nav (public) | NavigationMenu | unboxed top nav | signed out (Sign in, Sign up), signed in (Open your notebook) | `<nav aria-label="Main">`, skip link first, `aria-current` on the page |
| Nav (app) | Sidebar | 248 px sidebar, 88 px rail, phone dock, phone drawer | item default, hover, current (`aria-current="page"`), count badge | `<nav aria-label="Notebook">`; the dock is `<nav aria-label="Notebook shortcuts">` |
| Footer | none | public footer: brand, Product, Company and Legal columns, the base line and the theme switch | default | plain links |
| Theme switch | ToggleGroup | Light, Dark, System with icons | default, pressed, focus-visible | arrows move, Space presses; the choice persists in `localStorage` under `theme` |
| Separator | Separator | section rules inside cards and menus | default | decorative |
| Hero typewriter controls | ToggleGroup (ink), Button (Type, Carriage return, Line feed, New sheet, Sound; no Pause, Play, Replay or Download, owner feedback), Tooltip (icon names) | glass bar under the stage; 44 px targets on phones, 36 px from 768 px; ink swatches 44 by 44 | default, hover (icon name above, the matching part glows on the machine), focus-visible (ring plus the same name and glow), pressed (`aria-pressed` on Sound and the ink) | Tab reaches every control; Enter and Space press; each icon button names its action; changes are said in a polite status region |
| Hero typewriter stage | none (a decorative `<canvas aria-hidden="true">` over the poster `<img>`, plus a labelled `<textarea>`) | one size: the poster box, 1120 by 960 ratio | poster (loading), live, typing (focus ring on the stage, the chip reads "Typing on the sample sheet · Esc to stop"), reduced (poster and "Start the typewriter"), no WebGL (poster and a one-line note) | typing reaches the sheet only while its field has focus (Type, a click or tap on the paper); Escape leaves; the field holds the typed text for screen readers; nothing listens on the document |

## Iconography and imagery
- One icon set: inline SVG on a 24 px grid, 1.75 px stroke, round caps and joins, `currentColor`, drawn in the geometry of the existing `src/components/Notebook.tsx` set and extended (inbox, calendar, at-sign, mail, stop, return key, plane, clock, camera off, microphone off, sun, moon, monitor, chevrons, arrows, copy, refresh, trash). 20 px in controls, 16 px in metadata and badges, 28 px in empty states. Icons in buttons use `data-icon` placement.
- Brand mark: a ring in ink with a vermilion dot (a typewriter platen seen end on) beside the Instrument Serif wordmark.
- Imagery: four CC0 photographs in the journey carousel only (an open planner, a team at a meeting table, hands writing notes, hands on a laptop), cropped square and shown in a circle, warm-toned to sit on the stage colours; sources in `.lavish/THIRD-PARTY.md`. No other stock photos, no illustrations. The only image is the hero poster: a frame of the original three.js typewriter with the finished sample sheet, rendered from the scene itself on a transparent background so it sits on paper in light and on ink in dark, labelled "Sample sheet · local demo, not a live recording". The notched cards and the steps frame use live product UI, marked as samples.
- Rive: none. The research, the brief and the owner name no character, onboarding character or reward animation.

## Accessibility rules
- WCAG 2.2 AA. Focus ring: `--border-focus` (2 px) solid `--color-focus` with a 2 px offset, on `:focus-visible`, never removed, at least 3:1 against every surface in both themes.
- Touch targets at least 44 by 44 px on phone layouts (`--size-control`); dense 36 px controls only from 768 px; receipt stubs get a 44 px hit area through a pseudo-element; dock items are 52 px high.
- A skip link is the first focusable element; every route moves focus to its `<h1>` after navigation and updates the document title.
- Dialogs, sheets and the drawer trap focus, close on Escape and return focus to the trigger; scrollable overlays use `overscroll-behavior: contain`.
- Errors sit under the field (`has-error`, `aria-invalid`, `aria-describedby` to one `role="alert"` span with the cause and the way out); the form keeps the input; submit buttons stay enabled and validation runs on blur and on submit.
- Status is icon plus text, never color alone. Recording state is announced in a polite live region; nothing pulses without a real signal.
- Anything that moves on its own for more than 5 seconds can be stopped: the hero sample stops when the visitor selects Type (named "Stop the sample and type"), the paper or any typewriter control, and it stops off-screen.
- Reflow at 320 px and 200% zoom without horizontal scroll (checked at 320, 390, 768 and 1280 px on all 109 artboards); no `maximum-scale`.
- Glass has a solid fallback under `prefers-reduced-transparency` and without `backdrop-filter`; no glass behind minutes, transcripts or forms.
- Under `prefers-reduced-motion: reduce` all motion stops (see Motion).
- Samples are labelled "Sample meeting — not a live recording" in text, in every theme.

## Deviations and gaps
Factory rules applied to the existing product, all recorded for the reviewer; none changes product behavior.
1. **Typeface and palette:** replaced by the redesign (owner decision `design-handoff-gaps`): Instrument Serif, Geist and Geist Mono on warm paper with ink and vermilion, instead of the historical Inter on green.
2. **Theme control:** the existing native `<select>` becomes a ToggleGroup (factory hard rule).
3. **Helper text:** the join dialog's admission sentence moves into the agent preview row and an Alert; nothing sits under a field outside its error state (factory hard rule).
4. **Landing:** the existing hero, steps and consent note become the conversion page the motion skill requires: the hero with its live product moment, proof (a before and after from the existing sample fixture, no invented numbers), the tagline reveal, how it works, what the agent handles, consent, the FAQ (answers from the PRD) and the final call.
5. **New screens:** Agent, Inbox, Scheduled, Delivery settings, the Now or Scheduled join and the Recap tab are drawn from PRD FR-A08 purposes and states; their layouts follow the owner's references (triage list and detail, event calendar, glass shell).
6. **Auth routes:** Sign up is the Sign in page in its `sign-up` state (`/sign-in?intent=signup`); the code step is the same page's second step, whose address the existing code sets to `/sign-in/code`. No Google or GitHub buttons, because no provider is configured.
7. **Breakpoints:** 768 and 1200 px replace the historical 1024 and 1100 px.
8. **Join button:** it stays enabled and validates on submit (better-accessibility), instead of the historical disabled-until-valid button.

## Owner decisions after approval
- 2026-12-09: Remotion licensing. The owner is a solopreneur (an individual, under the 3-employee limit), so the Remotion Free License applies. The build keeps the journey carousel in Remotion (`remotion@4.0.549`, `@remotion/player@4.0.549`, exact versions); do not replace it with another library. Load the carousel island's Player with a dynamic `import()` when the section nears the viewport, so the landing stays inside the motion budget (150 KB gzip before three.js). Port `AgentCarousel.jsx`, `carousel-mount.jsx`, `steps-scroll.mjs` and the CC0 photos from `.lavish/prototype-src/`, keeping the static and reduced-motion fallbacks.
