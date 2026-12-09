---
type: experience
project: MeetScript
created: 2026-12-09
updated: 2026-12-09
status: draft
---
# Experience - MeetScript

> The interaction spec. The screen table is read by the factory: each row needs one mockup
> artboard per state, and each screen needs at least one ticket that builds it.
>
> Routes, flows and product behavior preserve the existing implementation (`src/components/Notebook.tsx`)
> and the supplied route table (`docs/cloudflare-rebuild/DESIGN.md`), extended with the revised
> personal-agent routes (`docs/agent-infrastructure/PRD.md`, FR-A08). The visual layer is the owner's
> redesign (`/home/ubuntu/Tropos/.inbox/meetscript-redesign/BRIEF.md`, decision `design-handoff-gaps`):
> it changes how every screen looks and moves, not what a screen does. The public sample at
> `/sample` mirrors the app routes with labelled fixtures; it is the Home `sample` state here.
> Live capture stays off (`CAPTURE_ENABLED=false`); every entry path says so honestly.

## Screens
Format of each row: `| S-n | name | /route | states, comma-separated | journeys | purpose |`.

| Screen | Name | Route | States | Journeys | Purpose |
|---|---|---|---|---|---|
| S-1 | Landing | / | default | UJ-1 | The one idea (your meetings, with receipts), a working typewriter that types sample minutes and that the visitor can type on (the live product moment, poster first), proof (they said, you get), the tagline reveal, how it works, what the agent handles, consent, FAQ and the call to get a meeting agent |
| S-2 | About | /about | default | UJ-1 | The portfolio project, its consent model, the Cloudflare architecture, the honest limits and the contact route |
| S-3 | Terms | /terms | default | UJ-1 | Authorized use, recording duties, AI output limits, availability; draft until the owner approves |
| S-4 | Privacy | /privacy | default | UJ-1 | What is stored, where, for how long, who processes it, how deletion works; draft until the owner approves |
| S-5 | Not found | /404 | default | UJ-4 | A neutral page not found with the way back; never confirms that a hidden meeting exists |
| S-6 | Sign in | /sign-in | default, sign-up, error, loading | UJ-1, UJ-4 | Enter an email to get a 6 digit code; the sign-up state is the same page reached from Sign up |
| S-7 | Code | /sign-in/code | default, wrong-code, expired, too-many-attempts, loading | UJ-1, UJ-4 | Enter the 6 digit code that lasts 10 minutes; resend after the cooldown |
| S-8 | Signed in | /app (shell) | default | UJ-8 | The app shell with the account control and its menu open |
| S-9 | Signed out | / (shell) | default | UJ-8 | The public shell after sign out, with the confirmation and the way back in |
| S-10 | Home | /app | default, first-run, empty, loading, error, sample | UJ-1, UJ-2 | Overview: continue with the last meeting or the live capture, recent minutes, open actions, the next scheduled meeting and the usage line |
| S-11 | Account | /account | default, loading, error | UJ-8 | Profile and verified email, your meeting agent, the recap failure email opt-in, theme, signed-in devices, sign out everywhere, account deletion blocker |
| S-12 | Onboarding | /onboarding | default, invitation, error | UJ-1 | Create the first workspace or accept a membership invitation, approve the recording disclosure, meet the agent |
| S-13 | Meetings | /app/meetings | default, empty, no-results, loading, error, long-list, offline | UJ-2, UJ-5 | Search and filter every meeting with its date, duration, status and access |
| S-14 | Meeting detail | /app/meetings/:id | default, recording, waiting, processing, partial, auth-required, transcript, recap, empty, loading, error, guest | UJ-2, UJ-3, UJ-4, UJ-5 | The meeting: status strip and Stop, cited minutes, transcript, audio, actions and recap delivery |
| S-15 | Join meeting | /app (dialog) | default, scheduled, error, quota, duplicate, unavailable, loading, success | UJ-2 | Paste a Meet link, choose Now or Scheduled, access, duration and recipients, confirm consent |
| S-16 | Chat | /app/chat | default, empty, no-evidence, streaming, loading, error | UJ-6 | Ask a question across authorized meetings and follow each claim to its source |
| S-17 | Actions | /app/actions | default, empty, no-results, editing, conflict, loading, error | UJ-7 | Review, edit and complete the actions the minutes found, with their sources |
| S-18 | Agent | /app/agent | default, setup-required, suspended, empty, loading, error | UJ-3 | Your agent's address, name and status, the default workspace and the approved organizers |
| S-19 | Inbox | /app/inbox | default, accepted, invalid, empty, loading, error | UJ-3 | Invitations the agent received: approve, bind to a workspace, or reject |
| S-20 | Scheduled | /app/scheduled | default, conflict, empty, loading, error, long-list | UJ-3 | Upcoming attendance by day in your time zone; cancel, resolve conflicts |
| S-21 | Workspace settings | /app/settings/workspace | default, no-permission, loading, error | UJ-9 | Workspace name and owner controls |
| S-22 | Members | /app/settings/members | default, empty, revoke-confirm, loading, error | UJ-9 | Verified members, roles, invitations and revocation |
| S-23 | Privacy settings | /app/settings/privacy | default, delete-confirm, deletion-pending, loading, error | UJ-9 | Retention, the disclosure version, export and deletion of workspace content |
| S-24 | Usage | /app/settings/usage | default, exhausted, loading, error | UJ-2 | Operational safety limits: captured, reserved and remaining minutes, concurrency and duration caps; no paid plans |
| S-25 | Delivery | /app/settings/delivery | default, empty, failed, loading, error | UJ-4 | Approved recipient policy, sender setup, guest link access, suppressions and delivery history |

## Journeys
### UJ-1: Get my own meeting agent
1. The visitor reads the landing and selects Get your meeting agent (S-1).
2. They enter their work email on the sign-up state and select Send sign-up code (S-6 sign-up).
3. They enter the 6 digit code from the email (S-7).
4. They name the workspace, approve the recording disclosure and see their agent address (S-12).
5. Home opens in its first-run state with the one next step: invite the agent or paste a Meet link (S-10 first-run).
- **Failure path:** a mistyped email shows the field error and keeps the input (S-6 error); a wrong code shows wrong-code with the attempts left (S-7 wrong-code); after 10 minutes the code expires (S-7 expired); the fifth wrong code locks the code and offers a new one (S-7 too-many-attempts). An expired membership invitation shows the onboarding error with a way to ask for a new one (S-12 error).

### UJ-2: Record a meeting now from a pasted link
1. From Home the user selects Join meeting (S-10).
2. They paste the Meet link, keep Now, keep Private, check the consent box and select Join meeting (S-15, S-15 loading).
3. The dialog confirms that the agent is on its way (S-15 success) and opens the meeting.
4. The status strip shows Waiting for admission until the host admits "MeetScript — recording" (S-14 waiting).
5. While it records, the status strip shows Audio recording, the elapsed time and Stop recording (S-14 recording).
6. After Stop, the meeting shows Processing by stage (S-14 processing), then the cited minutes (S-14 default).
- **Failure path:** a link that is not a Google Meet link shows the field error (S-15 error); a meeting that needs a Google sign-in fails as Authentication required with safe return actions and no bypass (S-14 auth-required); a duplicate link links to the meeting in progress (S-15 duplicate); exhausted limits explain the reset date (S-15 quota, S-24 exhausted); while capture is off the dialog says so before any input (S-15 unavailable); lost audio shows the captured interval and the gap (S-14 partial).

### UJ-3: Invite the agent from my calendar and let it attend on time
1. The user adds the agent address to a calendar invitation; the agent receives it (S-19).
2. In Inbox the invitation from a new organizer waits for approval; the user binds it to a workspace, reviews the approved recipients and selects Approve and schedule (S-19 default).
3. The occurrence appears under its day in Scheduled (S-19 accepted, S-20).
4. At the start time the agent joins without an open browser; the meeting opens in waiting (S-14 waiting).
5. The user can approve the organizer for future invitations on the Agent page (S-18).
- **Failure path:** an invitation with two Meet links or an unsupported repeat rule is held as needs review and never joins (S-19 invalid); two occurrences that overlap show a conflict to resolve (S-20 conflict); a cancelled event removes the occurrence and stops a capture in progress; a suspended agent joins nothing and says why (S-18 suspended).

### UJ-4: Send the recap to the approved recipients automatically
1. After processing, the recap goes to each approved recipient as a separate email (S-14 recap).
2. The Recap tab shows each recipient's delivery state: queued, accepted by the provider, delivered only with evidence, failed or suppressed (S-14 recap).
3. A recipient opens a source link, signs in with an email code and reads the meeting read-only (S-6, S-7, S-14 guest).
- **Failure path:** a failed send shows the cause and Retry send in the delivery history; the owner gets the failure email only when they turned it on (S-25 failed, S-11). A recipient without a grant gets the neutral not-found page (S-5).

### UJ-5: Check a decision against what was said
1. On the minutes, the user selects the source chip of a decision (S-14 default).
2. The Transcript tab opens with the exact segment highlighted; playback starts only when they ask (S-14 transcript).
- **Failure path:** a section with no evidence says No evidence found; a source past retention shows that the audio expired while the transcript stays (S-14 partial, S-14 transcript).

### UJ-6: Ask a cited question across meetings
1. The user opens Chat and picks a sample question or writes one (S-16 empty).
2. The answer streams with source chips and a Sources panel (S-16 streaming, S-16 default).
- **Failure path:** no evidence means an explicit abstention, never a guess (S-16 no-evidence); a failed generation keeps the question and offers Retry (S-16 error).

### UJ-7: Review and complete the actions
1. The user opens Actions, filtered to Open (S-17).
2. They edit an action in the drawer, set an owner and a due date and save (S-17 editing).
3. They check an action as complete; it stays complete after a refresh, with Undo in the toast.
- **Failure path:** a newer change by someone else shows both versions and lets the user keep theirs or take the newer one (S-17 conflict); a filter with no match offers Clear filters (S-17 no-results).

### UJ-8: Manage my account and sign out
1. The user opens the account menu and selects Account (S-8, S-11).
2. They review the signed-in devices, sign out one device or select Sign out everywhere (S-11).
3. The public shell confirms the sign out (S-9).
- **Failure path:** an expired session sends the user to Sign in with the page to return to (S-6); a failed revoke keeps the device in the list with Retry (S-11 error).

### UJ-9: Control workspace privacy and deletion
1. An owner sets retention and reviews the disclosure version (S-23).
2. They select Delete all meeting content, type the workspace name and confirm (S-23 delete-confirm).
3. Deletion blocks access at once and shows each cleanup step until it completes (S-23 deletion-pending).
- **Failure path:** a member without the owner role sees the settings read-only with the reason (S-21 no-permission); a failed cleanup step shows Retry and never claims completion (S-23 deletion-pending).

### Landing hero interaction (S-1)
A local demo with labelled sample text; it touches no account, meeting or network.
1. The poster paints first. When the stage is visible and the browser is idle, the typewriter fades in over it and types the sample sheet once. Selecting Type, the paper or any control stops it.
2. The visitor selects Type, clicks the paper or taps it. The hidden sheet field takes focus, the stage shows a focus ring and the chip reads "Typing on the sample sheet · Esc to stop". Keys then reach the sheet; nothing else on the page listens to keys.
3. Enter or the lever returns the carriage. The right platen knob or Line feed feeds a line. The spools or the swatches switch the ink. New sheet clears it; Sound is off until the visitor turns it on.
4. Escape, Tab or a click elsewhere leaves the sheet. The text stays on the sheet until the page closes.
5. Failure paths: under reduced motion the poster stays with "Start the typewriter"; without WebGL, or after a lost WebGL context, the poster stays with a one-line note. The primary action (Get your meeting agent) never depends on the scene.

## Navigation
- **Public shell (S-1 to S-7, S-9):** an unboxed top nav on the page background (Platen): the round platen mark and the serif wordmark at the start, the page links in the middle (How it works, Privacy, About, Sample meeting) from 1200 px, Sign in as a text link and Sign up as an outline pill at the end. Under 1200 px the page links move into a menu button; under 768 px Sign in moves into that menu too. Signed in, the end of the nav shows Open your notebook instead. The footer holds Product, Company and Legal links and the theme switch. A skip link comes first.
- **App shell (S-8, S-10 to S-25):** from 1200 px a 248 px sidebar (wordmark, workspace Select, Home, Meetings, Inbox, Scheduled, Chat, Actions; then Your agent: Agent, Settings; the agent chip with its address and state at the bottom) beside the content sheet, a raised paper surface with a 64 px top bar (breadcrumb, Join meeting, account menu). From 768 px to 1199 px the sidebar becomes an 88 px icon rail with labels under the icons. Under 768 px a 60 px header (menu, wordmark, Join, account menu) and a glass dock at the bottom with Home, Meetings, Inbox, Scheduled and Chat; Actions, Agent and Settings sit in the menu drawer, which traps focus and closes on Escape.
- **Settings:** a secondary pill nav (Workspace, Members, Privacy, Usage, Delivery) above the settings content.
- **Meeting detail:** the Meetings crumb in the page header; tabs for Minutes, Transcript, Audio, Actions and Recap; the tab is in the URL (`?tab=transcript`), so back and reload keep it.
- **Back:** the browser back button always works; no history traps. Overlays close with Escape and return focus.

## Experience rules
| Rule | Target | Pattern |
|---|---|---|
| Input feedback | under 100 ms | pressed state (scale 0.96, 150 ms) on every button; checkbox, switch and toggle states change at once; optimistic action completion |
| Waits | skeleton after 300 ms | skeletons in the final geometry with a visible status label; no full-page spinner; the status strip shows the real stage, never a percentage |
| Layout shift | CLS under 0.1 | the hero poster carries its width and height (1120 by 960) and the canvas sits on top of it; skeletons match rows; the field error takes the field gap; toasts overlay, never push |
| Writes | never lost | optimistic action edits with Undo in the toast; revision checks show a conflict instead of overwriting; failed writes keep the input and offer Retry; destructive steps that cannot be undone use a typed confirmation |
| Long lists | 100x the data | server pagination of 25 rows with page links and a count (Meetings at 2,431 rows); Scheduled shows 90 days, 100 occurrences at most, then pages; long-list states drawn |
| Forms | errors at the field | validate on blur and on submit; the error under the field names the cause and the fix; the first invalid field takes focus; input kept |
| Keyboard | every action | visible 2 px focus ring; logical order; tabs with arrows; Escape closes dialogs, sheets, menus and listboxes; Enter sends in chat, Shift+Enter adds a line |
| State | kept | meeting filters, the search, the tab and the scroll position live in the URL or session state; chat and action edit drafts survive navigation |
| Offline or slow | clear | an ink offline bar above the content with the time of the last loaded data (S-13 offline); reads stay visible and marked as not current; only action edits queue and send on reconnect; Join and Stop never queue and say they need a connection |
| Touch | 44 by 44 px | every control is 44 px high on phones; dock items are 52 px; source stubs get a 44 px hit area through a pseudo-element; Stop recording is never in an overflow menu |
| Capture honesty | always | no bot presence, transcript, progress or audio activity is shown unless the server observed it; a stale heartbeat says "Connection lost — checking capture" |

## Copy and voice
- Calm, plain and exact. Sentence case. Verb-first buttons ("Join meeting", "Stop recording", "Approve and schedule", "Send sign-in code"). No exclamation marks, no "Oops", no "successfully".
- One word for one thing: **meeting** (not call), **minutes** (not summary or notes), **source** (not citation in UI copy), **agent** (the email-addressed attendee; its participant name is "MeetScript — recording"), **recap** (the email), **recipient**, **organizer**, **workspace**.
- Errors say what happened and what to do next, beside the field: "Use a Google Meet link such as https://meet.google.com/abc-defg-hij."
- Status copy states only what the server observed. Unknown stays unknown: "Unknown speaker", "Unassigned", "No due date found".
- Samples always say "Sample meeting — not a live recording".
- Motion never claims an outcome: the code slots settle only after the server verifies the code, and the send key folds only after the server accepts the question. A recap is "queued", "accepted by the provider" or "delivered" only when the server has that evidence.
