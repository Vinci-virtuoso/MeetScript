---
type: vision
project: MeetScript
created: 2026-12-09
updated: 2026-12-09
---
# Vision - MeetScript

> North Star. Evolves slowly, never thrown away. Every milestone PRD is cut from this.

**North Star:** a person who runs or attends many meetings each week sends one MeetScript agent to a meeting, and later reads minutes where every factual line carries a receipt to the exact moment it was said.

**First user:** one busy person (a product designer, a researcher or an engineering lead) who owns one agent, invites it from a calendar invitation or a pasted Google Meet link, reviews cited minutes at a desk, and checks a live recording from a phone between rooms.

## Product arc

Only milestone 1 is planned. Each later milestone names the scale it must reach.

- **v1 - Honest notebook, local only (planned now):** the complete web application from the approved design — landing, sign-in, onboarding, home, meetings, join, chat, actions, agent, inbox, scheduled, workspace settings, usage, delivery and account — with the data model and the honest "capture unavailable" states. Capture, transcription, minutes and recap are designed but run only against labelled fixtures; `CAPTURE_ENABLED` stays false and real audio feasibility is reported as blocked. Scale: up to 10 users, under 1 API request a second, one capture at a time.
- **v2 - One real pasted-link recap:** Cloudflare Container capture passes G0, one real pasted Meet link records to R2, Workers AI transcribes it, cited minutes and one automatic recap email go to an approved recipient. Scale: 100 users, 10 API requests a second, 2 concurrent captures.
- **v3 - Inbox, scheduling and memory:** the agent receives email/ICS invitations, attends scheduled meetings on time, and answers cited questions across meetings with Vectorize retrieval. Scale: 1,000 users (100x of v1), 50 API requests a second, 20 concurrent captures.

## What it is

MeetScript is a meeting notebook with receipts. A verified user owns one email-addressed agent with a visible recording identity ("MeetScript — recording"). The user invites the agent by email or calendar invitation, or pastes a Google Meet link for now or a scheduled time. With consent established, the agent attends visibly, records audio, and the system turns real audio into a versioned transcript, cited minutes and actions. An organizer-approved recipient list receives one individual recap email per recipient, with source links that open the meeting read-only after a verified-email sign-in. A private notebook and cited chat let the user search and ask questions across meetings they may access.

The signature idea is honesty with receipts: every factual line of the minutes ends in a dashed stub (`03:24 ↗`) that opens the exact transcript segment it came from, and on the landing a vermilion typewriter types sample minutes onto a sheet the visitor can also type on. Nothing is claimed that the server did not observe.

## The core bet

- Minutes with receipts beat a summary no one can check: the receipt is the product.
- Busy people pay for a calm, honest, beautiful assistant that attends the meeting and never invents a fact; abstention on no evidence is a feature.
- Execution bet: the whole UI already exists as an approved design (25 screens, 109 artboards) with tokens and a working landing prototype, so the factory builds the application around it, never the art.

## Durable non-goals

- No billing, pricing, checkout or subscriptions, ever.
- No fabricated evidence: no bot presence, transcript, progress or audio activity is shown unless the server observed it; no fake scarcity or live counters.
- No silent authority: an email address, a sender string or a language model never authorizes a join, a recipient or a schedule change.
- No general mailbox, IMAP server or autonomous web/email tools; no Zoom, Teams or video; no connected Google Calendar sync.
- Never restyle, redraw or re-flow the approved mockup; changes come from the design side.
