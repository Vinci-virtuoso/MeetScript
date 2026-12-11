---
id: 038
title: Custom Worker entry with scheduled and email handlers; inbound invitations reach the owner's inbox
status: doing
deps: []
verify: "npx vitest run --project worker tests/worker/inbound-email.test.ts tests/worker/worker-entry.test.ts"
budget: 8
scope_out: [".spec/design/*", ".lavish/design.html", "src/styles/*", "public/tokens.css", "src/components/*", "src/pages/*"]
owns_outputs: ["src/worker.ts", "src/server/inbound-email.ts", "tests/worker/inbound-email.test.ts", "tests/worker/worker-entry.test.ts"]
realizes: [FR-5]
screens: []
---
# 038 - Custom Worker entry; inbound email lands in the owner's inbox

## Context (owner-vetted, 11 Dec 2026; plan `.lavish/inbox-join-repair-plan.html`)
Agent addresses cannot receive mail today. The owner chose Cloudflare Email Routing on the subdomain
`agent.divineweb.co` (MX + SPF already live; apex `divineweb.co` mail untouched). A pilot proved
Google Calendar -> Cloudflare Email Routing -> a Worker `email()` handler -> `parseInvitation` on a
real invite (correct Africa/Lagos time, Meet link, `needs_approval`). A second pilot proved
`ingestInvitation` stores a received invite once, for the right owner only, pending approval.

Two facts found while vetting:
1. The deployed Worker entry is the Astro adapter's generated entry (`dist/server/entry.mjs` ends
   with `var worker_entry_default = { fetch: handle }`). It exports **only `fetch`**. So
   `src/server/cron.ts`'s `scheduled` is never called in production even though `wrangler.jsonc`
   declares a `*/5 * * * *` cron (the file says it waits for "the custom entry"). An `email()`
   handler also needs a custom entry.
2. `@astrojs/cloudflare` 14.4.2 exports `./handler` (`handle`). Its default `main` is
   `@astrojs/cloudflare/entrypoints/server`.

## Acceptance criteria (Gherkin)
- **Given** `npm run build` **when** the built entry is imported **then** its default export has
  `fetch`, `scheduled` and `email` functions, and `fetch` still serves `/api/health` and an Astro page
  (test `tests/worker/worker-entry.test.ts` checks the built module's export names; read the built
  entry path from `dist/server/wrangler.json` `main`).
- **Given** the `scheduled` export **when** it is invoked **then** it calls `runCron(env, scheduledTime)`
  through `ctx.waitUntil` (unchanged behavior of `src/server/cron.ts`).
- **Given** an active agent whose address is `x@agent.divineweb.co` **when** `email()` receives a
  Google Calendar invitation MIME addressed to it **then** exactly one inbox invitation exists for that
  agent's owner, state `needs_approval`, correct UTC instant for a `TZID=Africa/Lagos` time, Meet link
  present, and no meeting event or occurrence is created.
- **Given** the same message delivered twice **then** still one invitation (fingerprint dedupe).
- **Given** a recipient with no agent, an agent whose `address_status` is not `active` (column added
  by 039; until then treat every existing agent as active), or more than one matching agent **then**
  `message.setReject("Address does not exist")` is called and nothing is stored.
- **Given** a message larger than 25 MiB (`message.rawSize`) **then** it is rejected before reading.
- **Given** any handled message **then** logs carry outcome and ids only: never addresses, subjects,
  bodies or attendee lists (follow `src/server/log.ts`).
- **Given** the AgentMail pilot webhook (`src/server/routes/agentmail-webhook.ts`,
  `tests/worker/agentmail-webhook.test.ts`, its registration in `src/server/app.ts` and the three
  `AGENTMAIL_*` fields in `src/env.d.ts`) **then** they are removed: the owner chose Cloudflare, not
  AgentMail. Keep `findAgentByInboundAddress` in `src/db/agents.ts`; reuse it.

## Implementation notes
- Add `src/worker.ts`: `import { handle } from "@astrojs/cloudflare/handler"`, export default
  `{ fetch: handle, scheduled, email }`. Point `main` in `wrangler.jsonc` (top level and both envs if
  `main` is non-inheritable there) at it, or use the adapter's documented custom-entry option if
  `node_modules/@astrojs/cloudflare` documents one. Verify with the built `dist/server/entry.mjs`.
  Keep `src/fetch.ts` as the request pipeline it is.
- `src/server/inbound-email.ts`: `handleInboundEmail(message, env, ctx)`; read `message.raw` with
  `new Response(message.raw).text()`; resolve `message.to` (lower-case) with
  `findAgentByInboundAddress`; call `ingestInvitation(env.DB, { ownerId, agentId, raw, receivedAt })`.
  Database or parse exceptions: log and `setReject` with a generic reason so the sender gets a bounce
  rather than a silent loss.
- Tests: build fake `ForwardableEmailMessage` objects (from, to, raw ReadableStream, rawSize,
  setReject spy). Reuse the MIME/ICS builders in `tests/worker/inbox.test.ts` (copy, do not import
  across test files if that breaks isolation). Include a sanitized Google Calendar invite with a
  `VTIMEZONE` block and `DTSTART;TZID=Africa/Lagos:20261211T183000` -> `2026-12-11T17:30:00Z`.
- Do not change routing rules, DNS or Cloudflare settings: 039 provisions addresses.

## Evidence
- `evidence/038/first-failure.txt`: inbound handler missing before implementation.
- `evidence/038/verify.txt`: local build, deployed entry contract and inbox delivery tests passed.
