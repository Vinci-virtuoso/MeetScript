# Needs validation

28 independently source-validated leads without severity. No live traffic, real accounts, outbound mail or provider calls; run bounded dummy checks only once all OS sandbox and artifact controls are proven.

## 1. Action listings may expose rows from a tombstoned workspace
Fingerprint: `action-list-selectors-omit-workspace-tombstone`

A signed-in owner may still receive transcript-derived action titles through GET /api/actions or GET /api/home if action rows remain after workspace tombstoning. This is a same-owner lifecycle boundary, not cross-owner access. A stale response has not been observed locally.

**Possible boundary:** The owner-scoped action list and count queries omit the workspace deleted_at predicate, and neither listing route checks it before returning action rows.

**Ordered source trace:**
- entrypoint: `src/server/routes/actions.ts:89` (GET /api/actions) — A signed-in owner requests the action listing; the route requires a bearer-authenticated user and owner authorization.
- propagation: `src/server/routes/actions.ts:106` (action listing) — The route calls listActions and countActions with the user's ID, without resolving a live workspace.
- propagation: `src/db/actions.ts:100` (listActions) — The SQL filters action_items by owner and optional action filters but does not consult workspaces.deleted_at.
- sink: `src/server/routes/actions.ts:111` (actions response) — The route presents the selected action rows and returns them in the response.

**Source evidence:**
- `src/server/deletion.ts:125` — Workspace tombstoning precedes cleanup; the content step does not delete action rows until line 97.
- `src/db/actions.ts:117` — countActions uses the same owner and optional action filters without a tombstone predicate.
- `src/db/actions.ts:230` — Home's open-action query also filters by owner and status, not workspace deletion state.
- `src/server/routes/home.ts:106` — GET /api/home returns the open actions selected by that query.
- `src/db/meetings.ts:218` — The meetings-page selector explicitly excludes meetings in tombstoned workspaces, providing a lifecycle-fence baseline.
- `src/server/routes/actions.ts:66` — The action presenter can read retained minutes to calculate a source offset, but returns the offset rather than the minutes body; its meeting and minutes lookups are owner-scoped and do not check the tombstone.
- `migrations/0025_minutes.sql:17` — The action_items table stores workspace_id without a workspace foreign-key cascade; tombstoning itself does not remove action rows.

**Decisive blockers:**
- No run-5 OS-enforced sandbox establishes isolated loopback-only networking, an empty safe allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit low resource and wall-clock limits; target-controlled tests cannot run. No trusted descriptor-based no-follow artifact promotion is established for retaining scratch evidence.
- The decisive local effect remains unobserved: whether a dummy owner's action row persists and is returned by either listing after a workspace tombstone but before or after failed content cleanup. Normal successful cleanup removes the row.

**Safe resolution plan:**
- local: Only after all specified sandbox controls and trusted promotion are established, use non-sensitive dummy owner, workspace, meeting, minutes and action fixtures. Tombstone the workspace while retaining its action row, then request GET /api/actions and GET /api/home as that owner and compare with the fenced meetings page. Stop at the first stale action title; record only bounded, promotable evidence. Do not use a real account or external service.

## 2. Concurrent account deletion may orphan an agent email routing rule
Fingerprint: `agent-routing:create-before-persist-delete-race`

An authenticated owner can start onboarding and then delete their account while deferred provisioning is in progress. If a cloud rule is created before its ID reaches the agent row, deletion may remove the row without enqueuing that rule for cleanup. This is a conditional source-visible race, not an observed deployed effect.

**Possible boundary:** Provisioning creates or finds a rule before conditionally persisting its ID; deletion enqueues only IDs already stored on agent rows. Neither a failed post-deletion update nor cron records the newly obtained ID.

**Ordered source trace:**
- entrypoint: `src/server/routes/agent.ts:215` (authenticated owner onboarding) — After creating a pending agent, onboarding defers address provisioning.
- propagation: `src/server/email-routing.ts:84` (routing-rule provisioning) — With a configured routing client, provisioning obtains an existing rule ID or creates a cloud rule before updating D1.
- propagation: `src/db/routingRuleCleanup.ts:4` (account-deletion cleanup snapshot) — Deletion enqueues only non-null routing IDs already present on the owner's agent rows.
- propagation: `src/db/users.ts:121` (account-deletion batch) — The batch takes that cleanup snapshot before deleting the owner's agents.
- sink: `src/db/agents.ts:167` (post-provisioning persistence) — The update requires the pending agent row, owner and address; after deletion it cannot persist the newly obtained rule ID.

**Source evidence:**
- `src/server/routes/agent.ts:154` — Onboarding requires an authenticated user, owner authorization and a parsed onboarding body; this is not an anonymous rule-creation path.
- `src/server/email-routing.ts:24` — A routing client is unavailable unless both an API token and zone ID are supplied.
- `src/server/email-routing.ts:39` — Existing-rule lookup checks the recipient matcher, enabled state and configured worker action before accepting a rule.
- `src/server/auth/login.ts:76` — The deletion hook schedules immediate removal only for the rule ID returned by the deletion batch.
- `src/server/email-routing.ts:70` — Retired-rule reconciliation visits IDs in the cleanup table, not unrecorded cloud rules.
- `migrations/0037_agent_addresses.sql:21` — Deleting an agent retires its address but does not enqueue a subsequently created cloud rule. Inbound lookup also requires an active agent (src/db/agents.ts:93), limiting mail-ingestion impact.
- `wrangler.jsonc:92` — The checked-in production routing zone ID is empty; preview and local values are empty as well (lines 54 and 18).

**Decisive blockers:**
- No run-5 approved OS sandbox establishes isolated-loopback-only networking, an empty safe allowlisted environment, read-only target and toolchain, scratch-only writes, explicit low resource and wall-clock limits, and trusted no-follow artifact promotion. A deterministic interleaving test therefore cannot be executed or used as retained evidence.
- The effective deployment's routing zone ID, API-token binding and permissions, and email-routing attachment are unknown. Checked-in Wrangler environments have empty zone IDs, so they do not establish that rule creation and account deletion operate together on a live zone.

**Safe resolution plan:**
- local: Only after the parent establishes every required sandbox control, use a dummy D1 database and mock routing client. Start onboarding for a dummy owner; pause the mock after returning a newly created rule ID but before recordRoutingAttempt, invoke the account-deletion hook, then resume. Check the mock rule, deleted agent row and routing_rule_cleanup table without external requests; use results only if trusted parent-side promotion succeeds.
- deployment: Have the owner inspect the effective rendered Worker configuration, secret binding and permissions, email-routing zone attachment, and account-deletion availability for the same environment. Do not call Cloudflare APIs or modify live rules.

## 3. Chat may return retained messages after workspace tombstoning
Fingerprint: `chat-conversations-missing-workspace-tombstone`

An authenticated owner may be able to read stored messages from a tombstoned workspace while deletion is incomplete. POST /api/chat also appears able to add a message to a retained conversation. This is a lifecycle-boundary issue, not cross-owner access.

**Possible boundary:** Chat conversation and message lookups enforce owner identity but do not check the workspace's deleted_at value.

**Ordered source trace:**
- entrypoint: `src/server/routes/chat.ts:99` (GET /api/chat/conversations) — A Bearer-authenticated owner requests their stored conversations.
- propagation: `src/db/conversations.ts:43` (listConversations) — The query selects by owner_id without a workspace tombstone predicate.
- sink: `src/server/routes/chat.ts:75` (presentConversation) — The route loads retained messages and includes their bodies in the response.

**Source evidence:**
- `src/server/deletion.ts:125` — The workspace is tombstoned before fallible, sequential cleanup; a failed step stops subsequent steps.
- `src/server/deletion.ts:102` — The later index step removes citations, messages, and conversations.
- `src/db/messages.ts:109` — Message listing filters by owner and conversation, not workspace deletion state.
- `src/server/routes/chat.ts:145` — POST finds the conversation by owner and then writes a user message without checking the workspace tombstone.
- `src/server/routes/workspaces.ts:53` — Workspace-settings writes explicitly reject a tombstoned workspace; chat has no comparable check.
- `src/db/meetings.ts:218` — The meeting-library query explicitly excludes meetings in tombstoned workspaces.
- `src/policy/can.ts:42` — The chat.ask authorization check compares owner IDs; it does not inspect workspace lifecycle state.
- `migrations/0026_conversations.sql:2` — Conversation and message tables store workspace IDs but define no workspace foreign key or tombstone-triggered removal.

**Decisive blockers:**
- No approved OS-enforced sandbox with isolated network, allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit resource limits is established for a dummy-workspace request. No run-5 target code was executed, so the decisive response and mutation remain unobserved; no trusted artifact promoter is established.

**Safe resolution plan:**
- local: Only after those sandbox controls are established, use non-sensitive dummy owner, workspace, conversation, and message rows. Tombstone the workspace while retaining chat rows; with that owner's Bearer token, request GET /api/chat/conversations and check whether the dummy message body is returned. Then POST /api/chat with the retained conversationId and a three-character-or-longer dummy question; check only whether a new user message was stored. Stop at these observations; use no live services or real content.

## 4. Recipient suppression leaves existing guest grants usable
Fingerprint: `delivery-suppression-does-not-revoke-existing-guest-grants`

Source indicates that an already-issued, unexpired guest grant remains usable after the owner suppresses its recipient address. Whether this violates the intended meaning of “Remove recipient” is unresolved: the delivery UI describes suppression as stopping recaps, not withdrawing earlier meeting access.

**Possible boundary:** PATCH /api/delivery records an owner-scoped delivery suppression and updates failed sends, but does not revoke meeting_guest_grants; guest-read authorization does not consult suppressions.

**Ordered source trace:**
- entrypoint: `src/server/routes/delivery.ts:96` (PATCH /api/delivery) — An authenticated owner can submit suppressRecipient; the route normalizes the address and records owner-scoped suppression at lines 113–116.
- propagation: `src/db/deliveries.ts:259` (listApprovedRecipientEmails) — Suppressed addresses are excluded from future approved-recipient selection, while suppressRecipientDeliveries updates only failed sends at line 295.
- propagation: `src/db/guest-grants.ts:81` (resolveGuestGrant) — Token resolution checks whether the grant exists, is revoked, or has expired; it does not check delivery suppression.
- sink: `src/server/routes/guest.ts:159` (GET /api/guest/meetings/:id) — After meeting, grant, and viewer-email checks, the route reads owner-scoped minutes and transcript content and returns a guest response.

**Source evidence:**
- `src/schemas/delivery.ts:70` — The Remove recipient field is specified as suppressing an address and its failed sends, without specifying revocation of existing grants.
- `src/server/workflows/recap.ts:141` — Recap sending can create a recipient-specific read grant with a 30-day expiry; an explicitly revoked or expired grant is not reissued at lines 135–137.
- `src/policy/can.ts:44` — Guest-read policy checks revocation, expiry, and matching email, but receives no suppression state.
- `src/server/routes/guest.ts:130` — A guest read requires a source-link token or signed guest cookie; without an Authorization header, the cookie supplies the previously verified email at lines 140–148.
- `src/components/DeliverySettings.tsx:280` — The UI says suppressed addresses never receive recaps; the Remove recipient button is offered for non-retryable failed sends at lines 341–352, without promising withdrawal of earlier access.

**Decisive blockers:**
- The source establishes the continued-grant path but does not establish that Remove recipient is intended to revoke previously issued meeting access rather than stop future recap delivery. Owner confirmation is decisive before classifying continued access as unauthorized.
- No OS-enforced sandbox with the required network, environment, read-only, scratch-write, and resource controls or trusted no-follow artifact promotion is established; target-controlled dummy-data execution cannot be used as evidence.

**Safe resolution plan:**
- local: Only after all specified sandbox controls and trusted artifact promotion are established, use dummy owner, recipient, meeting, and unexpired grant records. Suppress the recipient through PATCH /api/delivery, then make one guest read with that recipient's valid token and verified bearer token or previously issued signed cookie; record only whether the dummy meeting is returned or refused, stopping at that result.
- deployment: Ask the product owner whether Remove recipient withdraws existing meeting-read grants or only prevents future recap delivery. Without contacting a live service, review the approved product policy for how previously delivered links should behave after suppression.

## 5. Potential GitHub login CSRF through an unbound one-time code
Fingerprint: `github-oauth-state-otc-not-browser-bound:login-csrf`

Source inspection supports a path by which a GitHub sign-in completed by one browser could set a session cookie in another browser that visits the resulting done URL. The claimed cross-browser result has not been independently reproduced in this validation.

**Possible boundary:** The GitHub flow stores state and a short-lived one-time code in KV without a browser-bound comparison. The web done route exchanges the supplied code and sets a session cookie without checking which browser started sign-in.

**Ordered source trace:**
- entrypoint: `src/server/auth/web.ts:166` (GET /auth/web/github/start) — An unauthenticated GET redirects to loginbase's GitHub start route with the app's done URL; it sets no flow cookie.
- propagation: `node_modules/loginbase/dist/plugins/github.js:232` (GET /oauth/github/start) — The route stores a random state and redirect in KV for 600 seconds, then sends state to GitHub; no browser binding is recorded.
- propagation: `node_modules/loginbase/dist/plugins/github.js:300` (GET /oauth/github/callback) — The callback looks up the supplied state in KV and deletes it at line 313; successful identity lookup also requires a valid GitHub code.
- propagation: `node_modules/loginbase/dist/plugins/github.js:411` (GitHub callback login branch) — The route stores tokens for the verified GitHub identity under an OTC for 60 seconds and redirects to the recorded URL with that OTC.
- propagation: `node_modules/loginbase/dist/plugins/github.js:436` (POST /oauth/exchange) — The exchange retrieves and deletes the supplied OTC without comparing it to a browser-held value.
- sink: `src/server/auth/web.ts:185` (GET /auth/web/github/done) — After a successful in-process OTC exchange, the route sets MeetScript_session on its response and redirects to /app.

**Source evidence:**
- `src/server/auth/web.ts:174` — The done GET reads otc and error query values but no flow cookie or initiator value.
- `src/server/auth/web.ts:179` — The route submits the query OTC to loginbase's exchange endpoint in-process.
- `src/server/auth/web.ts:53` — setSessionCookie sets an HttpOnly, Secure, SameSite=Lax refresh cookie scoped to /auth/web.
- `src/server/middleware/origin.ts:25` — The origin guard skips GET requests, including the done route despite its /auth/web/* registration at src/server/app.ts:70.
- `src/server/middleware/cors.ts:21` — The CORS middleware does not reject an ordinary cross-site top-level GET navigation.
- `src/server/auth/login.ts:81` — The configured allowed redirect is the app's GitHub done path.
- `src/server/auth/google.ts:160` — The comparable Google flow reads and clears a browser flow cookie, then compares its state before exchanging a code; the GitHub wrapper lacks that check.
- `src/server/auth/code-kv.ts:8` — The KV wrapper's special handling applies only to code: and delete_code: keys, not GitHub oauth:state: or oauth:otc: keys.

**Decisive blockers:**
- Run-5 has no established OS-enforced sandbox providing isolated-loopback-only networking, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit low CPU, memory, process, file-size, disk, and wall-clock limits. Target-controlled reproduction therefore cannot run.
- The prior-run test result is an untrusted assertion, not independently inspectable qualifying evidence for this validation. The inspected source supports its proposed mechanism, but does not independently establish the claimed cross-browser cookie and account result.

**Safe resolution plan:**
- local: Once every specified sandbox control is established, use dummy GitHub responses and isolated KV/DB fixtures to obtain an attacker-account OTC, then request /auth/web/github/done?otc=... from a cookie-less, distinct browser context before its 60-second expiry. Check only the response cookie and the identity obtained through refresh. Run entirely in a read-only target/toolchain with scratch-only writes and resource limits; do not treat scratch output as retained evidence without trusted descriptor-based no-follow promotion.
- deployment: No live request is required. An authorized owner may separately verify configured sign-in behavior in a controlled staging environment using test accounts and a consented browser, without using production identities or disclosing codes or tokens.

## 6. Existing guest grants may remain usable after guest-link access is disabled
Fingerprint: `guest-link-access-switch-does-not-revoke-existing-grants`

A recipient with an unexpired, unrevoked grant for an owner's meeting may still receive its meeting details, minutes, and transcript after the owner turns off guest-link access. Source inspection shows no switch check on that read path, but the before-and-after request was not executed.

**Possible boundary:** PATCH changes the owner's delivery setting without revoking issued grants; guest reads check the grant and recipient identity, not the current delivery setting.

**Ordered source trace:**
- entrypoint: `src/server/routes/guest.ts:124` (GET /api/guest/meetings/:id) — A previously granted recipient requests the owner's meeting after the owner disables guest-link access.
- propagation: `src/db/guest-grants.ts:81` (resolveGuestGrant) — Token resolution checks the existing grant's revocation and expiry, without reading delivery settings.
- propagation: `src/server/routes/guest.ts:150` (guest.read authorization) — The route checks the verified recipient email against the grant, but does not pass guestLinkAccess to authorization.
- sink: `src/server/routes/guest.ts:176` (guest meeting response) — For an authorized grant, the route constructs a response containing owner-scoped meeting details, minutes, and transcript.

**Source evidence:**
- `src/components/DeliverySettings.tsx:247` — The owner-facing switch says recipients can open the meeting after an email code; whether turning it off must invalidate earlier links remains a policy question.
- `src/server/routes/delivery.ts:97` — Owner-authenticated PATCH accepts a delivery-setting change.
- `src/db/deliveries.ts:85` — The update writes delivery_settings, not meeting_guest_grants.
- `src/server/workflows/recap.ts:242` — Recap sending consults guestLinkAccess before issuing a source link; this establishes a prospective-link control, not explicit retroactive revocation.
- `src/policy/can.ts:44` — Guest-read policy checks matching email, expiry, and revocation, not the owner switch.
- `tests/worker/return-loops.test.ts:417` — The checked-in test covers disabling the switch before link issuance, not reading an already-issued grant after disabling it.

**Decisive blockers:**
- No approved OS-enforced sandbox establishes isolated networking, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and bounded resources; the decisive PATCH-then-GET test cannot be run. Trusted no-follow artifact promotion is also unavailable.
- Source wording does not conclusively establish whether disabling guest-link access is intended to revoke previously issued grants, rather than only prevent new links; owner-confirmed policy is needed to classify an observed read as unauthorized.

**Safe resolution plan:**
- local: Once the specified sandbox and parent-side promotion are available, use only dummy owner, recipient, meeting, and unexpired grant. Confirm the recipient's GET succeeds before the change; have the owner PATCH /api/delivery with {"guestLinkAccess":false}; repeat GET /api/guest/meetings/:id with that grant and the recipient's verified identity. Record only the status and minimal non-sensitive response evidence, then stop.
- deployment: Ask the product owner whether switching guest-link access off must invalidate existing links. Do not probe a deployed endpoint.

## 7. Guest recap read may bypass the workspace deletion tombstone
Fingerprint: `guest-read-ignores-workspace-tombstone:src/server/routes/guest.ts:resolveGuestLink`

A recipient holding a live grant may be able to read retained meeting minutes and transcript after workspace deletion begins. Source shows no tombstone check on the guest read path, but the effect has not been observed under run-5 controls, and whether deployed recipients hold such grants is unknown.

**Possible boundary:** resolveGuestLink loads a live grant and owner-scoped meeting without checking the meeting workspace's deleted_at; guest.read checks recipient email, expiry and revocation, but not workspace lifecycle state.

**Ordered source trace:**
- entrypoint: `src/server/routes/guest.ts:124` (GET /api/guest/meetings/:id) — A lower-trust grant holder requests one meeting through the mounted guest route.
- propagation: `src/server/routes/guest.ts:132` (resolveGuestLink) — The route resolves the token to a live grant and meeting, then checks the requested meeting ID; resolution does not load the workspace.
- propagation: `src/policy/can.ts:44` (guest.read) — Policy requires a matching recipient email and a nonexpired, nonrevoked grant, without checking deleted_at.
- sink: `src/server/routes/guest.ts:176` (guest recap response) — If the content rows remain, the route constructs a response containing minutes and transcript segments and returns HTTP 200.

**Source evidence:**
- `src/server/routes/guest.ts:45` — resolveGuestLink uses resolveGuestGrant and findMeeting scoped to grant.ownerId, but does not fetch the workspace.
- `src/server/routes/guest.ts:139` — The guest must present a verified Bearer identity matching the grant email, or a valid signed grant cookie; a raw link token alone does not suffice.
- `src/db/guest-grants.ts:81` — resolveGuestGrant refuses revoked and expired grants, without consulting workspace state.
- `src/server/deletion.ts:125` — Deletion tombstones the workspace before cleanup; its access step has no separate statement (line 82).
- `src/server/deletion.ts:93` — Content removal, including meeting removal at line 99, follows scheduled and audio cleanup; a failed step breaks the loop at line 152.
- `src/server/routes/meetings.ts:269` — The owner meeting read refuses a meeting whose workspace is tombstoned, a control absent from the guest path.
- `src/db/meetings.ts:218` — Meeting library pagination explicitly excludes meetings in tombstoned workspaces.
- `src/server/workflows/recap.ts:335` — The recap workflow refuses a tombstoned workspace, although its grant-issuing path does not establish that a deployed queue consumer exists.

**Decisive blockers:**
- No run-5 approved OS-enforced sandbox establishes isolated-loopback networking, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit low resource and wall-clock limits. Target-controlled code therefore cannot be executed to observe a guest read against tombstoned-but-retained dummy rows; no trusted no-follow artifact promotion is established either.
- Checked-in Wrangler configuration declares DELIVERY_QUEUE producers, not a consumer. Source alone cannot establish whether a deployed consumer issued live guest grants or whether deployed D1 contains qualifying existing grants; a source-visible conditional path is not evidence of an affected deployed recipient.

**Safe resolution plan:**
- local: Only after the stated sandbox controls and trusted promotion are established, use scratch-only dummy D1 data to create an owner, workspace, meeting, minutes, transcript and unexpired grant for a verified recipient. First verify an authorized guest GET succeeds; tombstone the workspace while retaining content, verify the owner meeting GET returns neutral 404, then compare Bearer-plus-grant and previously issued signed-cookie guest GET results. Repeat with a controlled pre-content deletion-step failure if needed. Record only bounded dummy responses through approved promotion; a fix should make both guest reads return neutral 404.
- deployment: An authorized operator, not this agent, should inspect deployment configuration for a delivery-queue consumer or other grant issuer and, if permitted, perform a read-only aggregate count of unexpired, unrevoked grants joined to tombstoned workspaces and retained meetings. Do not retrieve tokens, recipient identities or meeting content. Report whether the required grant and retention conditions exist without treating configuration alone as proof of a successful guest read.

## 8. Home may show meetings from a tombstoned workspace
Fingerprint: `home-meeting-selectors-omit-workspace-tombstone`

An authenticated owner could receive a meeting title from a workspace whose deletion has begun if its meeting row remains during cleanup or after a failed step. A non-live continue card could also include retained minutes lines. This is a same-owner lifecycle exposure, not cross-tenant access; the ordinary deletion route awaits cleanup before responding.

**Possible boundary:** Home's owner-scoped meeting and minutes queries do not apply the workspace tombstone fence used by the meetings library and detail route.

**Ordered source trace:**
- entrypoint: `src/server/routes/home.ts:74` (GET /api/home) — A bearer-authenticated owner requests the home overview.
- propagation: `src/server/routes/home.ts:81` (home selection) — The route selects recent, live or last-worked meetings by owner ID and conditionally loads minutes.
- propagation: `src/db/meetings.ts:252` (home meeting queries) — The live selector, like the last-worked and recent selectors at lines 261 and 270, omits a workspace tombstone condition.
- sink: `src/server/routes/home.ts:93` (home JSON response) — The continue card can include the selected meeting's title and up to three minutes lines; recentMeetings includes selected meeting titles.

**Source evidence:**
- `src/server/deletion.ts:125` — Deletion writes the workspace tombstone before cleanup; the content step deletes minutes and then meetings at lines 96–99, and a failed step stops the job at lines 145–150.
- `src/server/routes/workspaces.ts:167` — The deletion route awaits the runner, so a normal completed request should not leave meeting rows; overlap with cleanup or a failed job is required.
- `src/db/meetings.ts:218` — The meetings-library WHERE clause excludes meetings belonging to tombstoned workspaces.
- `src/server/routes/meetings.ts:268` — Meeting detail rejects a missing or tombstoned workspace.
- `src/db/minutes.ts:128` — The latest-minutes lookup checks owner and meeting IDs but not the workspace tombstone.
- `src/server/auth/require-user.ts:14` — Home requires a valid bearer token resolving to an existing user; its queries remain owner-scoped, limiting the claim to the owner's retained data.

**Decisive blockers:**
- Run-5 has no established OS sandbox providing network isolation, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and bounded resources; target-controlled code cannot be executed. No trusted descriptor-based no-follow promotion is established for retaining test evidence. Thus the decisive stale-home response during retained-row cleanup or failure remains unobserved.

**Safe resolution plan:**
- local: Once the required sandbox and evidence promotion exist, use only dummy owner, workspace, meeting and minutes rows. Tombstone the workspace while retaining the rows, then compare GET /api/meetings, GET /api/meetings/:id and GET /api/home using that owner's bearer authentication. Stop at the first stale home field; separately check minutes lines only if the retained meeting is non-live.
- deployment: If local reproduction cannot establish the production timing, an authorized owner may inspect only their own non-sensitive deletion job that has already failed or is pending and compare its home overview with its meetings library; do not induce a production failure or inspect another owner's data.

## 9. Concurrent invitation update may leave approval for stale details
Fingerprint: `inbox-approval-not-version-fenced-against-inbound-update`

An external sender can deliver a higher-sequence update while an owner approval is in progress. Source inspection shows that the inbound update deletes approvals already present, but the approval route can subsequently insert an approval and schedule an occurrence using its earlier invitation read. The resulting D1 state has not been reproduced.

**Possible boundary:** The approval write is not atomically conditional on the invitation sequence or recipient-list revision the owner reviewed.

**Ordered source trace:**
- entrypoint: `src/server/inbound-email.ts:25` (inbound email handler) — Mail delivered to an agent address reaches invitation ingestion after envelope-recipient lookup and a size check.
- propagation: `src/db/inbox.ts:273` (ingestInvitation) — A higher-sequence message conditionally updates the existing invitation; its batch deletes an approval present when the update runs.
- sink: `src/server/routes/inbox.ts:234` (owner approve route) — The route inserts an approval and then a scheduled occurrence using details from its earlier invitation read.

**Source evidence:**
- `src/server/routes/inbox.ts:149` — Approval requires an authenticated user with inbox.write permission; the invitation and workspace are looked up within that owner's scope at lines 156–160.
- `src/server/routes/inbox.ts:171` — The state check uses the previously read invitation; the recipient-list revision check at line 197 likewise does not condition the final write.
- `src/db/inbox.ts:277` — The inbound update is sequence-conditional, but the approval deletion at line 281 only removes approvals existing when its batch executes.
- `src/db/inbox.ts:372` — The final invitation decision update is owner-scoped but has no expected-sequence condition.
- `migrations/0032_inbox_invitation_approvals.sql:24` — The approval table stores no invitation sequence; its unique invitation index at line 41 does not fence a later insert against an inbound update.
- `src/server/coordinator/scheduler.ts:195` — For inbox occurrences, dispatch checks approval existence, workspace and event revision, but not the invitation's current sequence; other cancellation, agent, consent and capture gates still apply.

**Decisive blockers:**
- Run-5 has no established OS-enforced sandbox with isolated network, allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit resource limits. Target-controlled code therefore cannot be run to establish the decisive D1 interleaving and resulting rows; no trusted artifact promotion is established either.

**Safe resolution plan:**
- local: Only after those controls are established, use dummy owner, agent, workspace and valid invitation rows in isolated D1. Pause the authenticated approval after its invitation read, complete a same-organizer higher-sequence inbound update, then resume approval. Inspect invitation sequence/state, approval binding and occurrence without dispatch; also test whether D1 batch and changes() semantics alter the outcome.
- deployment: If local D1 semantics are not representative, have the owner perform the same non-dispatching interleaving in an authorized isolated staging environment and inspect only the resulting dummy rows; do not send live mail or trigger attendance.

## 10. Inbox approval may schedule into a deleted workspace
Fingerprint: `inbox-approve-missing-workspace-tombstone`

An authenticated owner may be able to approve an undecided invitation using their own tombstoned workspace ID, creating an event, approval, and scheduled occurrence after deletion cleanup. This is a same-owner lifecycle mutation, not cross-owner access or demonstrated attendance.

**Possible boundary:** The approval route accepts an owner-scoped findWorkspace result without checking deletedAt; that lookup does not filter deleted_at.

**Ordered source trace:**
- entrypoint: `src/server/routes/inbox.ts:149` (POST /api/inbox/:id/approve) — An authenticated owner supplies the workspace ID and recipient-list revision for an owner-scoped invitation.
- propagation: `src/db/workspaces.ts:73` (findWorkspace) — The owner-scoped query can return a row whose deleted_at is set.
- sink: `src/server/routes/inbox.ts:249` (createMeetingOccurrence) — After event and approval writes, the route requests a scheduled occurrence for the selected workspace.

**Source evidence:**
- `src/server/deletion.ts:125` — Deletion writes the tombstone before cleanup; its scheduled step cancels then-existing occurrences at line 84.
- `src/server/routes/workspaces.ts:57` — Workspace settings writes explicitly reject tombstoned workspaces, establishing a contrasting lifecycle check.
- `src/server/routes/inbox.ts:159` — Approval checks workspace existence, but not deletedAt; it separately checks invitation state, start time, agent, organizer/event binding, and recipient-list revision at lines 171–196.
- `src/server/routes/inbox.ts:234` — The route inserts the approval before requesting the occurrence at line 249.
- `migrations/0018_meeting_occurrences.sql:2` — The occurrence table has no workspace foreign key or tombstone constraint in this definition.
- `src/server/coordinator/scheduler.ts:189` — The scheduler later blocks an occurrence whose joined workspace is deleted; attendance is not established.

**Decisive blockers:**
- No run-5 OS sandbox establishes isolated-loopback networking, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and low resource and wall-clock limits; target-controlled code therefore cannot run to establish the decisive persisted result. No trusted no-follow artifact promotion is established for retaining scratch evidence.

**Safe resolution plan:**
- local: Only after those sandbox controls are approved, use dummy owner and agent rows, an undecided invitation with a start time and matching recipient-list revision, and an owner-owned workspace. Complete its tombstone and scheduled cleanup, then POST /api/inbox/:id/approve with that workspace ID. Inspect only the response and the dummy event, approval, and occurrence rows, including occurrence state; stop at that result.
- deployment: No live-service test is required or authorized. If an owner can safely inspect an existing non-sensitive case, check whether an approval made after the workspace deletion timestamp has associated event, approval, and scheduled occurrence rows; do not create a live invitation or trigger attendance.

## 11. Claimed organizer identity may revoke an approved invitation
Fingerprint: `inbox-calendar-update-trusts-claimed-organizer-address`

For an email delivered to an active agent address, a higher-sequence calendar update with the stored UID, From address, and ORGANIZER address takes the existing-series path. That path deletes the owner's approval and cancels matching pending occurrences. Repository code does not authenticate those claimed message identities; whether a forged message can reach the Worker is unknown. No local lifecycle result was executed in this review.

**Possible boundary:** The update path uses equality of message-supplied addresses as organizer authority, without a source-visible binding to authenticated sender provenance.

**Ordered source trace:**
- entrypoint: `src/worker.ts:5` (Worker email handler) — The email handler receives lower-trust inbound mail.
- propagation: `src/server/inbound-email.ts:18` (handleInboundEmail) — The envelope recipient selects an agent; an active, uniquely mapped agent with an eligible owner is required before raw mail is ingested.
- propagation: `src/db/inbox.ts:267` (ingestInvitation) — A matching stored UID, organizer address, and From address select the existing-series update path; its sequence must increase.
- sink: `src/db/inbox.ts:281` (ingestInvitation) — The conditional batch deletes the invitation approval and queues cancellation of matching pending occurrences.

**Source evidence:**
- `src/lib/invitation-parse.ts:410` — senderVerified compares the parsed ORGANIZER and MIME From addresses, not independently authenticated sender identity.
- `src/db/inbox.ts:270` — A sequence no greater than the stored sequence is ignored; a higher one proceeds to the update.
- `src/db/occurrences.ts:123` — The pending-occurrence query is limited to the owner's event and event revision and to scheduled, rescheduled, or blocked states.
- `src/db/occurrences.ts:114` — Cancellation changes a matching occurrence to cancelled, subject to owner, revision, and current-state fences.
- `src/server/routes/inbox.ts:149` — Initial approval requires an authenticated owner route; the inbound update does not pass through that route.

**Decisive blockers:**
- Repository source does not establish the deployed email provider's sender-authentication, forwarding, rejection, or delivery policy for mail claiming another organizer's From address.
- A decisive dummy-message/D1 lifecycle check requires target-controlled execution. Run-5 has no established OS sandbox with all required network, environment, read-only, scratch-write, and resource controls, so no such check was run.

**Safe resolution plan:**
- local: Only after establishing the required isolated sandbox, use dummy identities and an ephemeral D1 database: ingest a valid REQUEST for one active agent and owner, approve it through the native owner interface, then ingest a higher-sequence CANCEL with the same UID and claimed From/ORGANIZER addresses. Inspect only that invitation's approval and matching occurrence rows; do not contact a mail provider or promote scratch output without the trusted parent procedure.
- deployment: Ask the owner to review inbound-provider policy and sanitized delivery metadata to determine whether a sender lacking authorization for the claimed organizer address could deliver such a message to this Worker. Do not send a probe.

## 12. Deepgram key-like literal remains in reachable Git history
Fingerprint: `legacy/script.py:hardcoded-deepgram-api-key-in-git-history`

A historical revision contains a 40-character hexadecimal literal supplied to DeepgramClient. The literal is in commit f0cedd9, an ancestor of source ref 3807950b, and in the parallel commit 25dd0258f, which is not an ancestor of that ref. The current legacy backend reads the key from the environment or a prompt. Source does not establish whether the historical value was a real, active credential or who could read the repository history.

**Possible boundary:** A potential provider credential was committed as a source literal; changing the working tree to use an environment variable did not remove the historical commit.

**Ordered source trace:**
- entrypoint: `script.py:89` (historical commit f0cedd9, transcribe_audio) — A repository-history reader with access to this commit can obtain the 40-character hexadecimal literal assigned to DEEPGRAM_API_KEY; the value is not reproduced here.
- propagation: `script.py:104` (historical commit f0cedd9, transcribe_audio) — The function passes DEEPGRAM_API_KEY to DeepgramClient.
- sink: `script.py:120` (historical commit f0cedd9, transcribe_audio) — The resulting client is used for a transcription request, conditional on execution and a readable audio file.

**Source evidence:**
- `script.py:89` — Read-only Git inspection found the same 40-character hexadecimal literal at this line in f0cedd9 and 25dd0258f. f0cedd9 is an ancestor of source ref 3807950b; 25dd0258f is not.
- `script.py:104` — Historical f0cedd9 passes the assigned value to DeepgramClient.
- `script.py:120` — Historical f0cedd9 calls the client's transcribe_file method.
- `legacy/backend/script.py:331` — At source ref 3807950b, the legacy main function obtains the key from DEEPGRAM_API_KEY or an interactive prompt instead of embedding that literal.

**Decisive blockers:**
- Source cannot establish whether the historical literal was issued as a Deepgram credential or whether it remains active; no provider request was made.
- Local Git refs establish commit reachability, not repository visibility, reader access, or whether copies were distributed.

**Safe resolution plan:**
- local: No target execution or credential testing is needed. Read-only Git inspection has established the literal's shape, its historical client use, and reachability through f0cedd9; the remaining decisive facts cannot be determined locally.
- deployment: The credential owner should privately compare the historical value with provider-side key inventory, check its status and usage, and review repository access and distribution records without publishing or testing the value. Revoke or rotate it if it was issued; do not rely on history removal as a substitute for rotation.

## 13. Concurrent wrong-code requests may lose attempt-counter updates
Fingerprint: `loginbase/kv-read-modify-write-otp-counters`

An unauthenticated caller can request a sign-in code for an email address and submit guesses while that code is valid. Source shows that wrong-code requests read and overwrite a shared attempt counter separately. If requests observe the same prior value, their writes could leave the stored count below five after more than five wrong guesses. The same implementation handles account-deletion codes, but that route requires the account holder's authentication. No lost-update outcome was observed in this run.

**Possible boundary:** loginbase reads a code record from KV, increments its in-memory attempt count, and overwrites the record. MeetScript's KV wrapper enforces expiry and handles failed writes but does not make successful counter updates atomic.

**Ordered source trace:**
- entrypoint: `src/server/auth/web.ts:96` (POST /auth/web/code/verify) — Accepts a lower-trust request, validates its email and six-digit code, and forwards it in-process to loginbase.
- propagation: `node_modules/loginbase/dist/handler.js:93` (POST /code/verify) — Reads the sign-in code record; a wrong code enters the increment path at line 100.
- propagation: `node_modules/loginbase/dist/code.js:26` (incrementAttempts) — Increments the request's copy of the record and submits a separate KV put.
- sink: `src/server/auth/code-kv.ts:66` (createCodeKv put proxy) — Forwards the full-record counter write to AUTH_KV without conditional or atomic coordination.

**Source evidence:**
- `node_modules/loginbase/dist/handler.js:101` — The five-attempt deletion decision uses the count returned from that request's increment, not an atomic count of all guesses; the correct-code path deletes the code and proceeds to session creation.
- `node_modules/loginbase/dist/account.js:110` — The authenticated account-deletion route calls the same increment function for delete_code and checks the result against five at line 111.
- `src/server/auth/code-kv.ts:61` — The wrapper clamps write TTL to at least 60 seconds, deletes expired records on read, and deletes a code after a failed counter write; it does not coordinate successful writes.
- `src/server/app.ts:73` — The web code route has an edge rate limiter; its in-process loginbase call does not re-enter the app's direct /auth/code/* middleware.
- `src/server/auth/rate-limit.ts:13` — The additional limiter uses client IP rather than code identity and fails open on limiter errors.
- `src/schemas/auth.ts:12` — The web verify schema requires a valid email and a six-digit numeric code; it does not change counter accounting.
- `src/server/middleware/origin.ts:21` — The web route requires an allowed Origin for state-changing requests, restricting cross-site browser requests but not serializing allowed requests.
- `node_modules/loginbase/dist/handler.js:79` — Code issuance stores the code before recording send-rate-limit counters; the send limiter is not a per-code verification counter.

**Decisive blockers:**
- Whether concurrent requests against the actual Workers KV binding lose updates, and whether a valid code remains usable after those requests, is decisive and was not observed from source alone.
- Run-5 has no established OS sandbox with isolated network, allowlisted empty environment, read-only target and toolchain, scratch-only writes, and explicit resource limits; target-controlled tests cannot execute.
- No trusted descriptor-based, no-follow artifact promoter or promotion allowlist is established, so a new scratch result could not be retained as decisive evidence.

**Safe resolution plan:**
- local: Only after the parent establishes every specified sandbox control and trusted artifact promotion: use dummy identities and a gated KV fixture to let six wrong verification requests read the same issued record before their writes complete. Check the stored count and whether the valid dummy code is subsequently accepted; stop at the first decisive result. If assessing account deletion separately, use only a dummy authenticated account and its own deletion code.
- deployment: An owner may assess the question in an isolated, authorized staging environment with dummy identities, observing aggregate attempt counts and code invalidation after concurrent wrong-code submissions. Do not test production accounts or infer deployment behavior from the local fixture alone.

## 14. Sign-in next may resolve off-origin after an ASCII tab
Fingerprint: `safeNext-ascii-tab-newline-protocol-relative-open-redirect`

At source ref 3807950b00c993856927e0ed3c8142a89d2411ae, both safeNext copies return a value such as '/\t/evil.example/x' unchanged. The sign-in page accepts next from a query parameter and passes it to browser navigation after an existing session or successful code verification. The Google flow also carries next to a final redirect, but requires configured OAuth and a valid callback. The claimed off-origin navigation and Google Location response were not independently reproduced in run-5.

**Possible boundary:** Both safeNext functions check the unnormalized string prefix rather than the origin produced by URL resolution.

**Ordered source trace:**
- entrypoint: `src/pages/sign-in.astro:19` (sign-in page props) — Astro.url.searchParams.get('next') supplies a query-decoded, lower-trust value to SignIn.
- propagation: `src/components/SignIn.tsx:100` (SignInBody) — The component passes rawNext through the prefix-only safeNext function at line 27.
- sink: `src/components/SignIn.tsx:118` (signed-in session effect) — For a signed-in visitor, location.replace receives next; after successful email-code verification, location.assign receives it at line 216.

**Source evidence:**
- `src/components/SignIn.tsx:28` — The client check rejects '//' and '/\' prefixes but does not reject a tab between slashes or compare resolved origins.
- `src/server/auth/google.ts:70` — The server copy has the same prefix-only expression.
- `src/server/auth/google.ts:135` — Google start applies safeNext to the query value before storing it in the flow cookie; this route requires configured Google credentials at line 134.
- `src/server/auth/google.ts:78` — readFlow applies the same safeNext check to the stored value.
- `src/server/auth/google.ts:203` — After verified identity, session issuance and cookie setting, Google done passes flow.next to c.redirect; state, nonce and token verification precede this sink.
- `src/server/app.ts:72` — The origin guard is mounted on /auth routes, but its state-changing-method restriction in src/server/middleware/origin.ts:7-19 does not block a top-level GET to Google start.
- `tests/worker/google.test.ts:163` — The existing 'next never leaves the site' test checks '//evil.example/x', not a control character between the slashes.

**Decisive blockers:**
- Run-5 has no established OS-enforced sandbox with isolated loopback-only network, empty explicitly allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit low CPU, memory, process, file-size, disk and wall-clock limits. Target code, tests and browser code therefore could not be executed.
- The prior-run reproduction is an untrusted assertion, not an independently observed run-5 result or a promoted artifact. Unchanged source alone does not independently establish the claimed emitted Location header or browser navigation.

**Safe resolution plan:**
- local: Once every specified sandbox control is established, use a scratch-only test with dummy identities and stubbed Google token/JWKS responses. Check safeNext('/\t/evil.example/x') against URL resolution, then request Google start and done with a valid stubbed callback and inspect only status, Location and presence of a session cookie. Separately test location.replace and location.assign resolution in an isolated browser against a loopback-only dummy origin. Do not contact Google or another external host; report any result only through the trusted parent's predeclared no-follow artifact promotion.
- deployment: No live deployment test is needed to resolve the local URL-resolution question. If an owner later checks deployment-specific behavior, use an owner-controlled staging origin and dummy account, with navigation intercepted before any external request; inspect only the resulting destination and redirect headers.

## 15. Suppressions beyond the first 200 may not exclude recap recipients
Fingerprint: `src/db/deliveries.ts:listApprovedRecipientEmails:suppression-list-truncated`

An authenticated owner can add more than 200 distinct suppressed addresses. If an approved recipient's suppression sorts after the first 200, recipient selection may include that address despite the owner's suppression policy. The checked-in source does not establish a production invocation of the recap workflow.

**Possible boundary:** listApprovedRecipientEmails uses the default 200-row result of listDeliverySuppressions as its complete exclusion set.

**Ordered source trace:**
- entrypoint: `src/server/routes/delivery.ts:97` (PATCH /api/delivery) — An authenticated owner, subject to delivery.write authorization and body validation, can submit suppressRecipient.
- propagation: `src/db/deliveries.ts:120` (listDeliverySuppressions) — The owner-scoped query returns at most 200 rows, ordered oldest first with id as a tie-breaker.
- propagation: `src/db/deliveries.ts:272` (listApprovedRecipientEmails) — The approved-list selection excludes addresses using only that limited suppression result; it also excludes revoked entries.
- sink: `src/server/workflows/recap.ts:340` (runRecapDelivery) — If invoked for a nondeleted workspace with a recap, the workflow selects recipients, creates delivery rows, and calls sendDelivery, which passes each recipient to the provider.

**Source evidence:**
- `migrations/0034_delivery_settings.sql:14` — The suppression table has owner/email uniqueness but no 200-row count constraint.
- `src/db/deliveries.ts:129` — Insertion normalizes the address and checks for a duplicate, but not the number of existing suppressions.
- `src/db/deliveries.ts:259` — The selection contract says to subtract every suppressed address from the meeting's approved list.
- `src/db/recipient-list-entries.ts:55` — The chosen list's entries are separately limited to 200 and owner-scoped; a fixture must place the affected address within those returned entries.
- `src/db/deliveries.ts:295` — The PATCH path marks only already-failed deliveries as suppressed; it does not prevent a future selection.
- `src/server/workflows/recap.ts:262` — sendDelivery passes the delivery row's recipient address to the email provider without consulting the suppression table again.

**Decisive blockers:**
- No approved OS sandbox establishing network isolation, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and low resource limits is available for a dummy-D1 execution; trusted no-follow artifact promotion is also unavailable. No target code was executed.
- Checked-in source establishes no production caller of runRecapDelivery. Whether a deployed recap-processing path invokes it remains an owner-observed fact; no actual email delivery is established.

**Safe resolution plan:**
- local: Only in an approved sandbox, create dummy owner, meeting, nondeleted workspace, and approved list with recipient R among its first 200 returned entries. Insert 200 distinct suppressions ordered before R's suppression, then suppress R. Call listApprovedRecipientEmails and stop after observing whether R appears in the returned addresses; do not send mail. Retain an execution artifact only if trusted parent-side promotion is available.
- deployment: Ask the owner to inspect their configured recap-processing wiring to determine whether it invokes runRecapDelivery; do not invoke the workflow, send mail, or probe recipients.

## 16. Meeting deletion appears to leave derived rows behind
Fingerprint: `src/db/meetings.ts:deleteMeeting:child-rows-not-deleted`

The owner-authorized DELETE route calls a function that deletes only the meetings row. Child tables have no meeting_id foreign-key cascade, and the owner-scoped actions list does not require a surviving meeting. Source therefore supports residual rows and a possible post-deletion action listing, but this run could not independently reproduce the D1/API result.

**Possible boundary:** src/db/meetings.ts:158-160 issues only DELETE FROM meetings; src/server/routes/meetings.ts:305-311 performs no child cleanup. The action_items meeting_id is not a foreign key (migrations/0025_minutes.sql:17-31).

**Ordered source trace:**
- entrypoint: `src/server/routes/meetings.ts:305` (DELETE /api/meetings/:id) — An authenticated caller reaches the deletion route; ownedMeeting requires an owner-scoped, live-workspace meeting, and requireCan checks meeting.delete.
- propagation: `src/server/routes/meetings.ts:309` (DELETE /api/meetings/:id) — Calls deleteMeeting and returns 204 without child-row cleanup.
- propagation: `src/db/meetings.ts:159` (deleteMeeting) — Deletes only the owner-scoped meetings row.
- sink: `src/db/actions.ts:108` (listActions) — Selects the caller's action_items without joining meetings; GET /api/actions calls it at src/server/routes/actions.ts:106.

**Source evidence:**
- `migrations/0025_minutes.sql:21` — action_items.meeting_id has no meeting foreign key or cascade; other meeting-derived tables likewise declare plain meeting_id columns.
- `src/server/routes/actions.ts:51` — Presentation uses 'Unknown meeting' when findMeeting finds no parent; the route also requires an authenticated, authorized owner.
- `src/pages/privacy.astro:142` — Promises that deleting a meeting blocks access and sends before removing audio, transcripts, search indexes and unsent recaps.
- `src/components/MeetingDetail.tsx:233` — The deletion confirmation promises deletion of the meeting and its minutes.
- `src/server/deletion.ts:85` — Workspace deletion separately removes unsent deliveries and, at lines 89-104, audio and derived content; this is not called by single-meeting deletion.
- `src/db/retention.ts:50` — Retention removes aged chunks, segments, transcripts and minutes, not action items or recap deliveries.
- `src/server/routes/guest.ts:49` — Guest-link resolution requires a surviving meeting, limiting access through that path.
- `src/server/workflows/recap.ts:239` — sendDelivery looks up the meeting but uses a fallback title at line 257; source alone does not establish a post-deletion send.

**Decisive blockers:**
- Run-5 has no established OS sandbox guaranteeing isolated-loopback-only networking, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit low CPU, memory, process, file-size, disk and wall-clock limits. Target-controlled tests and D1 code therefore cannot execute.
- The supplied prior-run-3 observed_result is an untrusted assertion, not independently verifiable qualifying local evidence in this validation. No run-5 artifact promotion is established; the claimed API response and residual-row counts cannot be adopted as independently reproduced results.

**Safe resolution plan:**
- local: Only after all specified sandbox controls and trusted parent-side no-follow artifact promotion are established, run a bounded local Worker/D1 test with dummy owner, workspace and meeting. Seed an action, minutes, transcript, queued recap delivery and guest grant; call owner-authenticated DELETE /api/meetings/:id and GET /api/actions. Assert the deletion status, owner-scoped child-row counts, delivery status, grant revocation and action response. Keep all writes in the agent's scratch boundary and promote only a predeclared bounded evidence file through the trusted parent procedure.
- deployment: No deployment check is necessary to establish the local deletion behavior. Do not contact live services or delete real user data; any claim of an actual post-deletion email would require separately authorized, non-destructive owner-side observation.

## 17. Content retention may leave readable action and chat copies
Fingerprint: `src/db/retention.ts:content-purge-omits-derived-actions-and-chat`

An authenticated owner may still read meeting-derived action titles or stored chat answers after the workspace retention pass removes their source transcript and minutes. The privacy notice includes actions in its default 90-day period, but does not specify a separate chat-message period. The notice is marked draft for owner approval (src/pages/privacy.astro:23,67). This is a same-owner lifecycle issue, not cross-owner access.

**Possible boundary:** The workspace content cutoff deletes transcript segments, transcripts and minutes, but not action_items or messages (src/db/retention.ts:33,50-68). Owner-scoped read paths do not apply that cutoff.

**Ordered source trace:**
- entrypoint: `src/server/routes/chat.ts:139` (POST /api/chat) — An authenticated owner submits a question; the route checks chat.ask and loads the owner's conversation.
- propagation: `src/server/routes/chat.ts:164` (POST /api/chat) — The generated answer is stored as an assistant message. The fallback can quote a retrieved transcript segment verbatim (src/server/chat.ts:256-260).
- propagation: `src/server/cron.ts:22` (runCron) — The scheduled system pass invokes workspace retention; cron itself is not a lower-trust user entrypoint.
- propagation: `src/db/retention.ts:50` (purgeWorkspace) — The content pass deletes old segments, transcripts and minutes, with no action or message deletion.
- sink: `src/server/routes/chat.ts:99` (GET /api/chat/conversations) — After authentication and owner authorization, this route presents stored conversation messages, including their bodies, without a content-age check.

**Source evidence:**
- `src/pages/privacy.astro:23` — The draft notice lists transcripts, minutes and actions with a 90-day default; it does not separately name chat messages.
- `src/db/retention.ts:33` — The per-workspace content cutoff is used only by the subsequent segment, transcript and minutes deletes at lines 50-66.
- `src/server/chat.ts:256` — The fallback answer incorporates source.quote verbatim; retrieval first rechecks owner-scoped transcript, segment and meeting rows at lines 181-196.
- `src/db/messages.ts:116` — Conversation-message listing filters by owner and conversation, not age.
- `src/server/routes/chat.ts:66` — Presentation returns message.body even when expired source citations can no longer be resolved.
- `src/db/actions.ts:108` — Action listing filters by owner and optional status or assignee, not retention age.
- `src/server/routes/actions.ts:89` — The authenticated, owner-authorized actions endpoint returns listed action titles through presentation at line 76.
- `src/server/deletion.ts:93` — Workspace deletion separately removes actions and, at lines 102-105, messages and conversations; it is not the retention pass.
- `tests/worker/nfr.test.ts:161` — The retention test checks primary audio, transcript, segment and minutes rows, not actions or messages.
- `migrations/0026_conversations.sql:14` — Messages have their own stored body and no declared foreign key to transcript segments.

**Decisive blockers:**
- No approved run-5 OS sandbox establishes isolated network, allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit resource limits; target-controlled tests or a dummy-workspace check cannot be executed.
- No trusted artifact promotion is established or allowlisted, so scratch output could not be used as retained evidence.
- Source search found no production caller of createActionItem; the action variant needs evidence that a production action row contains meeting-derived content.
- The draft privacy notice does not expressly set chat-message retention. Whether its content period is intended to cover stored answers requires owner policy confirmation; source alone establishes only the possible stale copy.

**Safe resolution plan:**
- local: Once the parent establishes every required sandbox control and descriptor-based promotion, use only dummy owner/workspace data. Create an aged transcript and segment, aged minutes, a meeting-derived action title if its creation path is established, and an assistant answer generated from the segment. Run retention at a fixed cutoff. Verify primary rows are gone, then stop at the minimum owner-scoped GET /api/actions title and GET /api/chat/conversations message body; also check another owner's reads remain scoped. Predeclare and promote only bounded, non-sensitive evidence.
- deployment: Without contacting live services during this review, ask the owner to confirm the approved retention policy for stored chat answers and whether production creates transcript-derived actions. If the policy covers them, have the owner perform a non-destructive check using an authorized dummy workspace and inspect only its minimum post-cutoff response.

## 18. Web logout may leave the cookie's refresh session live when its Bearer token is stale or expired
Fingerprint: `src/server/auth/web.ts:bearerFor:logout-revokes-bearer-sid-not-cookie-session`

Source shows that logout prefers an Authorization Bearer token over the refresh cookie, ignores the revocation response, clears the cookie, and returns 204. A stale token names the rotated predecessor rather than the cookie's current session; an expired token is rejected before revocation. A party already holding a usable refresh token could benefit if the current session remains live. The prior report's runtime results were not independently reproduced in this run.

**Possible boundary:** bearerFor returns a supplied Bearer token without consulting the cookie (src/server/auth/web.ts:127-134). Logout sends that token to loginbase's DELETE /auth/sessions, discards its response, and clears the cookie (src/server/auth/web.ts:136-140).

**Ordered source trace:**
- entrypoint: `src/server/auth/web.ts:136` (POST /auth/web/logout) — Browser-facing POST route; src/server/app.ts:70 requires an allowed Origin for this write.
- propagation: `src/server/auth/web.ts:129` (bearerFor) — A Bearer header takes precedence over the refresh cookie; only its absence triggers cookie refresh.
- propagation: `src/server/auth/web.ts:138` (logout handler) — Sends the selected token to DELETE /auth/sessions without inspecting the response, then clears the cookie and returns 204.
- propagation: `node_modules/loginbase/dist/middleware.js:11` (createAuthMiddleware) — JWT verification precedes the DELETE handler and rejects expired tokens.
- propagation: `node_modules/loginbase/dist/handler.js:230` (DELETE /auth/sessions) — For a valid JWT, revocation uses its sid, not the refresh cookie.
- sink: `node_modules/loginbase/dist/session.js:100` (revokeSession) — The update affects only an unrevoked row with that sid; it cannot revoke the distinct live successor identified by a rotated cookie.

**Source evidence:**
- `src/lib/auth-client.ts:187` — signOut sends its in-memory access token when present without checking expiresAt; unlike getAccessToken at line 81, it does not refresh first.
- `src/server/auth/web.ts:109` — Web refresh presents the cookie to loginbase and sets the returned replacement cookie at line 121.
- `node_modules/loginbase/dist/session.js:48` — Rotation inserts a successor and stamps the predecessor revoked_at and replaced_by_id.
- `node_modules/loginbase/dist/handler.js:168` — Refresh of a revoked token can attempt rescue; this is conditional on its direct successor remaining live and the rescue guardrail (node_modules/loginbase/dist/session.js:68-93).
- `src/server/auth/login.ts:12` — Configured access lifetime is 15 minutes and sliding refresh lifetime is 30 days (lines 12-13, 55-56).
- `src/server/middleware/origin.ts:23` — The Origin check restricts browser writes but does not reconcile the Bearer sid with the cookie session.

**Decisive blockers:**
- Run-5 has no established OS sandbox guaranteeing isolated-loopback-only networking, an empty safe allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit low resource and wall-clock limits; target-controlled tests cannot run.
- The prior run's claimed workerd results are an untrusted record, not an independently reproduced or verified promoted artifact in this run. The post-logout D1 row state and refresh result therefore remain unvalidated locally; no trusted descriptor-based no-follow artifact promoter is established.

**Safe resolution plan:**
- local: Only after all stated sandbox controls and trusted artifact promotion are established, use dummy local users and a test JWT secret to obtain a token/cookie pair, rotate the cookie once, then POST /auth/web/logout with the original Bearer and current cookie plus an allowed Origin. Inspect the current session's revoked_at before attempting refresh, then refresh with the pre-logout current cookie. Repeat with a locally signed expired Bearer. Control with the current Bearer and with no Bearer. Assert logout status, cookie clearing, row state, and refresh status; stop at these effects. Promote only predeclared bounded evidence through the trusted parent procedure.
- deployment: No live endpoint or deployment check is authorized or needed for this source-derived path. If an owner later assesses deployed relevance, they should first verify that the deployed source and loginbase version match this ref without using real credentials or session tokens in audit evidence.

## 19. Authenticated create routes have no visible per-owner row cap
Fingerprint: `src/server/routes:authenticated-create-routes-no-per-owner-row-cap-or-rate-limit`

A signed-in user with a workspace can request additional conversations and, within a conversation they own, persist chat messages. A workspace owner can add members with distinct email addresses. Source shows no count gate or general API rate limiter on these paths, but does not establish a deployed rate limit, storage impact, or shared availability effect.

**Possible boundary:** The create handlers call owner-scoped repository inserts without enforcing a per-owner row count. The mounted /api/* middleware does not apply a general rate limiter; declaring RATE_LIMITER in Wrangler does not invoke it.

**Ordered source trace:**
- entrypoint: `src/server/routes/chat.ts:110` (POST /api/chat/conversations) — An authenticated caller requests a conversation; the route checks chat permission and parses the scope.
- propagation: `src/server/routes/chat.ts:118` (conversation creation) — After requiring an existing workspace, the handler calls createConversation without checking a conversation count.
- sink: `src/db/conversations.ts:72` (createConversation INSERT) — The repository inserts an owner-scoped conversations row.

**Source evidence:**
- `src/server/routes/chat.ts:150` — POST /api/chat inserts the authenticated user's question after verifying ownership of the conversation; line 164 inserts an assistant answer if processing reaches that point.
- `src/server/routes/workspaces.ts:121` — The owner-only member route inserts a member after rejecting the owner's address and an already-active matching address; it has no member-count check.
- `src/server/app.ts:68` — The /api/* middleware mounts CORS and origin checks, not a general rate limiter; auth rate limiting is mounted separately at lines 72–74.
- `src/server/routes/system.ts:20` — The visible RATE_LIMITER invocation is on the anonymous client-error route, not these create routes.
- `src/schemas/chat.ts:76` — Chat questions have a 3–1000-character bound, which limits individual input size rather than stored row count.
- `src/server/routes/agent.ts:168` — Onboarding checks for an existing agent; repeat onboarding is not an equivalent repeat-agent-create path.
- `src/server/deletion.ts:104` — Workspace deletion explicitly removes messages and conversations, so these rows should not be described as impossible to delete.

**Decisive blockers:**
- Run-5 has no established OS-enforced sandbox with network isolation, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, explicit resource limits, and trusted no-follow artifact promotion. No target-controlled local persistence check was run; prior-run test claims are not independently qualifying run-5 evidence.
- Repository source cannot establish production WAF or other upstream rate rules, the applicable D1 capacity and usage, or whether repeated small writes cause meaningful shared cost or availability loss. No deployed service may be probed.

**Safe resolution plan:**
- local: Only after all specified sandbox and promotion controls are established, use a disposable dummy owner and local D1 fixture to submit a small fixed number of successive valid conversation creates, chat questions in an owned conversation, and distinct-address member creates. Compare responses and per-owner row counts with configured limits; stop without load or exhaustion testing.
- deployment: Have the service owner inspect production route-specific WAF/rate rules and how they are keyed, plus the applicable D1 storage quota and current usage, without sending requests to the live service. Treat shared impact as unverified unless those facts support it.

## 20. An in-flight recap send may outlive recipient suppression or workspace deletion
Fingerprint: `src/server/workflows/recap.ts:sendDelivery:stale-delivery-lifecycle`

An authenticated owner can suppress an address while a recap workflow holds a previously selected delivery row. The workflow's send path does not recheck suppression or the workspace tombstone. Source inspection does not establish a production caller for that workflow or an observed send after revocation.

**Possible boundary:** sendDelivery relies on the supplied delivery row's status instead of checking current owner-scoped suppression and workspace lifecycle state before creating a grant or sending email.

**Ordered source trace:**
- entrypoint: `src/server/routes/delivery.ts:96` (PATCH /api/delivery) — An authenticated owner can change delivery policy, including suppressing a recipient, while other work is in flight.
- propagation: `src/server/workflows/recap.ts:334` (runRecapDelivery) — The workflow checks the workspace tombstone once, before later asynchronous work.
- propagation: `src/server/workflows/recap.ts:340` (runRecapDelivery) — It selects approved, unsuppressed recipients and subsequently retains delivery rows.
- propagation: `src/server/workflows/recap.ts:378` (runRecapDelivery) — It passes each retained row to sendDelivery without refreshing lifecycle authorization.
- sink: `src/server/workflows/recap.ts:261` (sendDelivery) — The provider is asked to send to the retained address without a current suppression or tombstone check.

**Source evidence:**
- `src/server/routes/delivery.ts:115` — The owner-scoped route adds a normalized suppression and then updates existing deliveries.
- `src/db/deliveries.ts:260` — Initial approved-recipient selection excludes suppressed addresses.
- `src/db/deliveries.ts:298` — The suppression update changes failed deliveries only, not queued rows.
- `src/server/deletion.ts:125` — Workspace deletion writes its tombstone before cleanup.
- `src/db/recap-deliveries.ts:174` — Cleanup deletes queued and failed rows, but does not alter a row object already held in memory.
- `src/server/workflows/recap.ts:237` — sendDelivery rejects certain statuses on its supplied row; its later grant and send path does not recheck current policy.
- `src/server/routes/meetings.ts:268` — Interactive owner meeting reads independently reject a tombstoned workspace.
- `src/worker.ts:5` — The checked-in Worker exports fetch, scheduled and email handlers, but no delivery-queue consumer.
- `src/server/routes/meetings.ts:362` — The owner recap-resend route enqueues failed rows; it does not call sendDelivery.

**Decisive blockers:**
- No approved OS sandbox establishes isolated networking, an empty allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit resource limits; target-controlled code was not executed, so the timing-dependent send or grant has not been observed.
- The checked-in production entrypoints do not call runRecapDelivery or expose a delivery-queue consumer. Whether another deployed consumer invokes this path, and its delivery guarantees, remain unknown.

**Safe resolution plan:**
- local: Only after the parent establishes all required sandbox controls, use dummy owner, workspace, meeting and approved recipient rows with a recording provider. Pause an invocation of runRecapDelivery after it retains a queued row; suppress that address through the owner-scoped operation, then resume and record whether a send or grant occurs. Repeat with workspace tombstoning. Stop at the first recorded operation; do not send real mail. No scratch result is retained without trusted no-follow promotion.
- deployment: Have the owner inspect the deployed Worker and queue-consumer configuration for a caller of this workflow and review non-sensitive delivery metadata for the ordering of revocation versus send. Do not trigger a live email or disclose recipient data.

## 21. Expired workspace invitations may continue to authorize reads
Fingerprint: `workspace-members:expired-unverified-invite-authorizes-reads`

Source inspection indicates that a signed-in invited address can reach another owner's workspace settings and member list after its unverified invitation's displayed seven-day expiry. No request-level result was obtained; the claim does not extend to writes.

**Possible boundary:** The email-keyed membership lookup excludes revoked rows but does not check verified_at or invitation age; workspace resolution applies no expiry check before returning the workspace.

**Ordered source trace:**
- entrypoint: `src/server/routes/workspaces.ts:69` (GET /api/workspaces) — The registered read route accepts a signed-in caller and resolves a workspace; GET /api/workspaces/members does likewise at line 90.
- propagation: `src/server/auth/require-user.ts:25` (requireUser) — A verified bearer access token selects the caller's users row, including its email.
- propagation: `src/db/workspace-members.ts:159` (listMembershipsByEmail) — The email-matched query checks revoked_at but neither verified_at nor created_at.
- propagation: `src/server/workspaces.ts:58` (resolveWorkspaceForUser) — The resolver follows matching membership rows to workspaces without checking invitation expiry, provided no live owned workspace takes precedence.
- sink: `src/server/routes/workspaces.ts:93` (GET /api/workspaces/members) — The route returns the resolved workspace's members and summary; the settings route returns workspaceSettings at line 73.

**Source evidence:**
- `src/server/workspaces.ts:91` — An unverified member's displayed expiresAt is createdAt plus the seven-day invitation TTL; the read resolver does not use that value.
- `src/server/routes/workspaces.ts:126` — The owner-only invitation route creates a membership with verifiedAt null.
- `src/db/workspaces.ts:134` — Workspace lookup by ID does not independently check membership verification or expiry.
- `src/server/routes/workspaces.ts:48` — Writes require the workspace's actual owner ID; this trace establishes no member write access.
- `docs/cloudflare-rebuild/PRD.md:26` — The documented enrollment policy calls for an expiring token or owner-controlled membership flow and rechecking active membership.

**Decisive blockers:**
- No approved OS sandbox establishes isolated networking, a safe allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit resource and wall-clock limits; target-controlled code cannot run to establish the decisive read result.
- No predeclared artifact-promotion allowlist or trusted no-follow promoter is established for run-5, so a local result could not be retained as evidence.

**Safe resolution plan:**
- local: Only after the parent establishes every sandbox control and predeclares bounded evidence promotion, use disposable dummy owner and invited-user accounts with no live workspace owned by the invitee. Create an unrevoked membership with verified_at null and created_at more than seven days old. Authenticate as the invitee and request GET /api/workspaces and GET /api/workspaces/members; check only whether the owner's dummy settings or member row is returned. Compare a current invitation and a revoked row, then stop.
- deployment: If local behavior remains inconclusive, an authorized owner can repeat the same non-destructive reads in a controlled staging workspace with dummy accounts and inspect whether an expired invitation exposes its settings or member list; do not test against third-party workspaces.

## 22. Top-level Worker configuration could expose the development mail reader if deployed
Fingerprint: `wrangler.jsonc:default-local-config-targets-production-worker-with-DEV_MAIL_PEEK`

The top-level configuration enables DEV_MAIL_PEEK and shares the production Worker name and D1/KV identifiers. If a remotely reachable Worker receives that configuration and uses the dev email transport, an unauthenticated GET can return retained messages, potentially including login codes. The checked-in preview and production environments omit the flag, and the maintained deployment script explicitly builds for one of those environments. Neither a default-build artifact nor a deployment using it was independently verified in this run.

**Possible boundary:** A development-only mail reader and client-IP override depend solely on DEV_MAIL_PEEK, while the top-level configuration enabling it identifies the production Worker and data bindings.

**Ordered source trace:**
- entrypoint: `wrangler.jsonc:23` (top-level deployment variables) — Sets DEV_MAIL_PEEK to 1; selection of this configuration for a reachable deployment is the unresolved boundary.
- propagation: `src/server/app.ts:78` (createApp) — Mounts devRoutes in the HTTP application.
- sink: `src/server/routes/dev.ts:11` (GET /api/dev/mail) — When DEV_MAIL_PEEK is 1, returns dev-outbox messages for an optional caller-selected recipient without authenticating the caller.

**Source evidence:**
- `wrangler.jsonc:6` — The top-level Worker name matches the production name at line 75; its D1 and KV identifiers also match production at lines 27, 30, 100 and 104.
- `src/email/index.ts:29` — Email uses the dev transport when neither a configured Mailysend key and URL nor a Resend key selects another transport.
- `src/email/dev.ts:19` — The dev outbox retains up to 20 messages in memory; only messages sent through that transport are available to the route.
- `src/server/client-ip.ts:5` — The flag also permits a syntactically constrained X-Dev-Client-IP value to replace the rate-limit client IP.
- `src/server/middleware/origin.ts:11` — Origin checks apply to state-changing methods, not the mail-reader GET; the request's own origin is allowed for writes.
- `scripts/deploy.sh:20` — The maintained script builds with an explicit preview or production environment and deploys its generated configuration at line 43; both checked-in environments omit DEV_MAIL_PEEK.

**Decisive blockers:**
- Run-5 has no established OS sandbox with the required network isolation, empty allowlisted environment, read-only target and toolchain, scratch-only writes, and resource limits. A default build or target-controlled test cannot be run to verify its generated configuration or local behavior. Prior local-test assertions are not independent run-5 evidence.
- Source does not establish that any remotely reachable deployment uses the top-level variables or an override enabling DEV_MAIL_PEEK. Deployed bindings, routing and mail-service secrets are unknown; a configured Resend transport would leave the dev outbox empty.

**Safe resolution plan:**
- local: Only after the specified sandbox and trusted evidence-promotion controls are established, build without CLOUDFLARE_ENV in an isolated disposable work copy and inspect the generated configuration and Wrangler environment selection offline. If needed, test the route with dummy messages and bindings on isolated loopback; do not use real accounts or mail codes.
- deployment: The deployment owner should inspect active Worker version variables, routing and mail-transport secret names read-only, and compare them with final generated configurations for maintained and alternate deployment paths. Verify DEV_MAIL_PEEK is disabled on every reachable version. Do not deploy or request mail codes.

## 23. Audio deletion may discard R2 keys without deleting objects
Fingerprint: `src/db/recording-chunks.ts:audio-deletion-discards-r2-keys`

Source inspection shows that owner-confirmed workspace deletion can mark its audio step done after deleting D1 chunk rows, without an R2 deletion call. Account deletion also deletes those rows. If corresponding R2 objects exist, the checked-in retention pass would no longer discover their keys from those rows. Object existence, persistence in an applicable deployment, and any subsequent access path remain unverified.

**Possible boundary:** Workspace and account deletion discard recording-chunk rows without deleting referenced R2 objects or preserving their keys for retry.

**Ordered source trace:**
- entrypoint: `src/server/routes/workspaces.ts:158` (Owner-confirmed workspace deletion request) — An authenticated caller reaches the deletion route only after owner authorization and exact workspace-name confirmation.
- propagation: `src/server/deletion.ts:89` (Workspace audio cleanup step) — After tombstoning the workspace, the runner deletes chunk and capture-session rows; this step has no R2 deletion call.
- propagation: `src/db/recording-chunks.ts:136` (Owner- and workspace-scoped chunk-row deletion) — The SQL deletes recording_chunks rows without returning their r2_key values.
- sink: `src/server/deletion.ts:144` (Audio-step completion) — If the D1-only audio step succeeds, its state is set to done; overall job completion still requires the other steps.

**Source evidence:**
- `docs/cloudflare-rebuild/PRD.md:46` — The proposed deletion contract calls for tombstoning and removal of R2 chunks as well as D1 content.
- `src/server/routes/workspaces.ts:162` — Deletion requires the submitted workspace name to match exactly, in addition to authentication and owner authorization.
- `src/server/deletion.ts:125` — Workspace tombstoning precedes cleanup, fencing application reads while steps run.
- `src/db/users.ts:116` — Account deletion batches owner-row deletes, including recording_chunks at line 89, without an R2 operation.
- `src/server/auth/login.ts:74` — The account-deletion callback invokes the D1 cascade.
- `src/db/retention.ts:37` — Retention discovers keys from recording_chunks; when supplied a callback, it deletes objects before deleting their rows.
- `src/server/cron.ts:20` — Cron supplies an R2 deletion callback only if RECORDINGS is bound.
- `wrangler.jsonc:21` — Checked-in local capture is disabled; preview and production also set CAPTURE_ENABLED to false, and no checked-in environment configures a RECORDINGS binding.
- `src/server/routes/meetings.ts:410` — The current audio endpoint does not stream a stored object and instead returns audio_unavailable.

**Decisive blockers:**
- The checked-in configuration does not establish a recorded-audio object, RECORDINGS binding, or later object access or restore path in an applicable deployment. Source alone cannot establish retained, accessible audio.
- No approved OS sandbox establishing network isolation, allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit resource limits is available for a dummy-object test. No trusted descriptor-based artifact promoter is established; target code was not executed.

**Safe resolution plan:**
- local: Only after all specified sandbox controls are established, use disposable D1 data and a private dummy-object bucket to create a matching chunk row and object. Invoke owner workspace deletion and account deletion separately, checking row removal, object existence, and reported deletion state. Stop at that result; use no participant audio or retained scratch evidence without trusted promotion.
- deployment: Have the owner review authorized deployment configuration and deletion/read-back records, without probing live services for this audit, to determine whether an applicable environment has recorded-audio objects, an R2 binding, and any access or restore path after deletion.

## 24. Deleted workspace recipient lists may remain readable in delivery settings
Fingerprint: `src/server/deletion:recipient-lists-survive-workspace-tombstone`

Source inspection indicates that an authenticated owner may still see a deleted workspace’s approved recipient addresses in GET /api/delivery, even when the deletion job reports completion. This is a same-owner lifecycle issue, not cross-account access; the post-deletion response was not observed.

**Possible boundary:** Workspace deletion does not remove recipient lists or their entries, and the owner-scoped delivery-policy query does not exclude lists belonging to tombstoned workspaces.

**Ordered source trace:**
- entrypoint: `src/server/routes/inbox.ts:149` (POST /api/inbox/:id/approve) — An authenticated owner approves an inbound invitation; the route checks ownership, invitation state, and workspace existence before creating a workspace-associated list and recipient entries at lines 218–232.
- propagation: `src/server/routes/workspaces.ts:158` (POST /api/workspaces/delete) — The workspace owner confirms its name and starts or resumes deletion at lines 161–174.
- propagation: `src/server/deletion.ts:124` (startOrResumeDeletion) — The runner tombstones the workspace before its five cleanup steps; their implementations do not delete recipient lists or entries.
- propagation: `src/db/deliveries.ts:230` (listDeliveryPolicyLists) — The query at line 236 selects owner-scoped lists and entries without joining workspaces or checking a tombstone; lines 251–254 include non-revoked email addresses.
- sink: `src/server/routes/delivery.ts:91` (GET /api/delivery) — The authenticated owner receives a policy containing the queried recipient lists through the payload assembled at lines 57–72.

**Source evidence:**
- `migrations/0020_recipient_lists.sql:2` — A list stores workspace_id without a workspace foreign-key cascade; entries store email and list_id at lines 16–24.
- `src/schemas/workspaces.ts:225` — The declared deletion steps are access, scheduled joins, audio, content, and indexes; none names recipient-list cleanup.
- `src/server/deletion.ts:81` — The step implementations at lines 81–110 contain no recipient-list or entry deletion; completion depends on those declared steps at lines 150–159.
- `src/db/meetings.ts:288` — The content step deletes meetings by owner and workspace; the recipient-list schema does not make meeting deletion cascade to lists.
- `src/server/routes/delivery.ts:57` — The response places listDeliveryPolicyLists results in policy.recipientLists. Its route checks the authenticated owner, not a workspace lifecycle state.
- `src/server/auth/require-user.ts:17` — The route requires a Bearer token resolving to an existing user, limiting the claimed exposure to that authenticated account.

**Decisive blockers:**
- No approved OS sandbox establishes isolated-loopback networking, an empty safe allowlisted environment, read-only target and toolchain, scratch-only writes, and explicit low resource and wall-clock limits. Target-controlled local checks therefore cannot run.
- No trusted parent-side, predeclared no-follow artifact promotion path is established; a scratch result could not be retained as decisive evidence.

**Safe resolution plan:**
- local: Only after all sandbox controls and trusted promotion are established, use dummy owner, workspace, inbound invitation, approval, and recipient data in isolated D1. Record GET /api/delivery policy.recipientLists, submit the owner-authorized workspace deletion with its exact name, verify deletionJob.complete, then compare the same owner’s GET response for the dummy list ID and email. Stop at that observation; use only a predeclared bounded evidence file for parent-side promotion.
- deployment: If a deployment check is separately authorized, an owner may inspect only a disposable workspace and dummy addresses in an isolated non-production environment, comparing their own delivery-policy response before and after a completed deletion. Do not use existing recipient data or contact a live service for this validation.

## 25. Cron can erase expired recording keys without deleting their R2 objects
Fingerprint: `src/db/retention.ts:expired-audio-ledger-deleted-without-r2-binding`

If a workspace has an expired recording row and its audio object still exists, a cron pass without a RECORDINGS binding deletes the D1 row without deleting the object. Later retention passes cannot recover the key from that row. Whether such objects exist or remain accessible after expiry is unknown.

**Possible boundary:** The R2 deletion callback is optional, but deletion of expired recording-key rows is unconditional.

**Ordered source trace:**
- entrypoint: `src/server/cron.ts:38` (scheduled) — The external scheduled event starts a system cron pass; this is not a user-request entrypoint.
- propagation: `src/server/cron.ts:20` (runCron) — An absent RECORDINGS binding leaves the audio-deletion callback undefined before retention runs.
- propagation: `src/db/retention.ts:41` (purgeWorkspace) — Deletion of selected R2 keys runs only when an audio-deletion callback exists.
- sink: `src/db/retention.ts:45` (purgeWorkspace) — The workspace's expired recording rows are deleted regardless of whether R2 deletion ran.

**Source evidence:**
- `src/db/retention.ts:37` — Retention selects keys by workspace and creation-time cutoff; its returned audioKeys are not a persistent retry ledger.
- `src/db/recording-chunks.ts:88` — Recording-chunk creation stores the R2 key in D1.
- `migrations/0028_capture_sessions.sql:24` — The recording-chunk table has an r2_key column.
- `src/schemas/workspaces.ts:15` — Workspace settings define audio-retention periods.
- `wrangler.jsonc:21` — The checked-in configuration lists DB but no RECORDINGS binding; it does not establish deployed bindings or historical audio.
- `wrangler.jsonc:19` — Checked-in capture is disabled, limiting what can be inferred about recorded audio.
- `tests/worker/nfr.test.ts:269` — The existing test checks removal of expired D1 recording rows, not removal of R2 objects.

**Decisive blockers:**
- No approved OS-enforced sandbox with the required network, environment, read-only, write-boundary, resource and wall-clock controls, or trusted artifact promoter is established; target-controlled fixture code cannot run.
- Source does not establish that historical R2 audio objects exist, that an affected cron pass ran without the binding, or that any surviving object could be read after expiry.

**Safe resolution plan:**
- local: Only after the parent establishes every required sandbox control, use dummy workspace and expired recording rows plus a fake bucket containing the matching object. Run cron without RECORDINGS, check that the row disappears while the fake object remains, then check that a second pass finds no key. Use no scratch output as retained evidence without the specified parent-side promotion.
- deployment: Ask the owner to review deployed binding history, non-sensitive recording-object inventory, applicable storage lifecycle rules and authorized access policy. Determine whether objects survived an affected expiration and who, if anyone, could read them; do not probe live services.

## 26. GET /api/home returns nextOccurrence for a tombstoned workspace
Fingerprint: `findNextOccurrence:workspace-tombstone-not-fenced`

The workspace deletion runner writes the workspace tombstone before any cleanup step, and its stated contract is that every read and send is fenced from that moment even while a step is running or failed. findNextOccurrence, used by GET /api/home, joins meeting_occurrences to meeting_events but never checks workspaces.deleted_at, so between the tombstone write and the later 'scheduled' cleanup step — or after that step fails — the home endpoint still returns the deleted workspace's next scheduled occurrence with its event title and timezone to the same owner who deleted it.

**Possible boundary:** findNextOccurrence omits the workspace tombstone predicate (workspaces.deleted_at IS NULL) that sibling read paths apply, so a tombstoned workspace's still-scheduled occurrence and its retained meeting_events title/timezone are returned by GET /api/home until the separate 'scheduled' cleanup step cancels the occurrence, and indefinitely if that step keeps failing.

**Ordered source trace:**
- entrypoint: `src/server/routes/home.ts:87` (homeRoutes.get('/api/home')) — The authenticated owner's home handler reads the next occurrence via findNextOccurrence(db, user.id, Date.now()) without resolving the workspace or checking its tombstone.
- propagation: `src/db/meeting-occurrences.ts:203` (findNextOccurrence) — The query selects meeting_occurrences o JOIN meeting_events e, filtered only by o.owner_id, o.starts_at_utc >= from and o.state IN ('scheduled','approved'); it has no join to workspaces and no deleted_at predicate, so a tombstoned workspace's still-scheduled row still matches.
- sink: `src/server/routes/home.ts:107` (homeRoutes.get('/api/home') response) — The matched row's id, title, startsAt and timeZone are returned as nextOccurrence without any deletion-state marking, presenting a deleted workspace's occurrence as live.

**Source evidence:**
- `src/db/meeting-occurrences.ts:203` — findNextOccurrence query lacks any workspaces join or deleted_at predicate; only owner_id, starts_at_utc and state IN ('scheduled','approved') filter the join to meeting_events.
- `src/server/routes/home.ts:87` — The home handler calls findNextOccurrence directly; no workspace tombstone check or post-filter wraps the result.
- `src/server/routes/home.ts:107` — nextOccurrence emits {id,title,startsAt,timeZone} from the unfenced row.
- `src/db/workspaces.ts:143` — tombstoneWorkspace sets workspaces.deleted_at, the marker every fenced read must test.
- `src/server/deletion.ts:125` — startOrResumeDeletion writes the tombstone before any cleanup step; the comment at line 124 states every read and send is fenced from that moment, whatever happens to a step.
- `src/db/meeting-occurrences.ts:227` — cancelOccurrencesForWorkspace (the later 'scheduled' step, deletion.ts:83-84) only cancels state IN ('scheduled','rescheduled'); until it runs, or if it fails, the occurrence remains scheduled and matchable.
- `src/db/meetings.ts:218` — Sibling read meetingWhere applies the intended fence: NOT EXISTS (SELECT 1 FROM workspaces w ... w.deleted_at IS NOT NULL).
- `src/server/routes/meetings.ts:269` — ownedMeeting rejects reads whose workspace.deletedAt !== null, demonstrating the deletion contract for reads.

**Decisive blockers:**
- The source deterministically shows findNextOccurrence omits the workspace tombstone predicate, but a confirmed verdict requires an executed reproduction: run tombstoneWorkspace then findNextOccurrence against a dummy-tenant D1 database and observe the still-scheduled occurrence being returned. run-5 has no OS-enforced sandbox (external network, empty allowlisted environment, read-only target/toolchain, scratch-only writes, explicit resource and wall-clock limits) and no trusted artifact promoter, so no target or fixture execution is authorized.
- The deployed D1 behavior of the 'scheduled' cleanup step — whether a failed step leaves occurrences scheduled indefinitely until a later resume succeeds, and whether a concurrent GET /api/home can actually observe the window between tombstone and cancellation — is not source-visible and must be observed in the environment.

**Safe resolution plan:**
- local: Using a throwaway D1 fixture with dummy principals: create owners A and B; create workspace W (owner A) with a future scheduled meeting_occurrence O and its meeting_event E; call tombstoneWorkspace(A, W, now) then findNextOccurrence(A, now) and assert it returns O (the fence bypass); call cancelOccurrencesForWorkspace(A, W, now) and assert findNextOccurrence(A, now) now returns null; also assert findNextOccurrence(B, now) never returns O. No production data is touched.
- deployment: In a throwaway/staging environment only, with dummy owner data: create a dummy workspace with a future scheduled occurrence, delete it, and observe GET /api/home as that owner while the deletion job is between the tombstone write and the 'scheduled' step, and after forcing the 'scheduled' step to fail; it should currently return nextOccurrence (event title and time) while the fix returns null from the tombstone moment.

## 27. GET /api/scheduled returns retained occurrence and event details after workspace deletion (missing workspace tombstone predicate)
Fingerprint: `scheduled-list-missing-workspace-tombstone-predicate`

After a workspace is deleted, the workspace tombstone (workspaces.deleted_at) fences the owner's meeting reads, but the scheduled read path does not apply the same lifecycle predicate. listScheduledOccurrences and countScheduledOccurrences join meeting_occurrences to meeting_events and workspaces without filtering w.deleted_at IS NULL, and workspace deletion never deletes meeting_events or meeting_occurrences rows (its scheduled step only marks occurrences state='cancelled' with cancelled_by='workspace_deleted'). As a result GET /api/scheduled continues to return the deleted workspace's occurrences together with retained event details (title, organizerEmail/organizerName, recurrence_rule and meet_url, plus state, cancelledBy and blockedReason) that the deletion contract fences for the sibling owner meeting reads. The read is owner-scoped and authenticated; the returned DTO does not serialize workspaceDeletedAt itself (it is consumed internally to derive blockedReason).

**Possible boundary:** The scheduled read path omits the workspace tombstone predicate that sibling meeting read paths enforce, while workspace deletion retains meeting_events and meeting_occurrences rows, so GET /api/scheduled returns deleted-workspace event details after the tombstone.

**Ordered source trace:**
- entrypoint: `src/server/routes/scheduled.ts:143` (scheduledRoutes.get('/api/scheduled')) — An authenticated owner (requireUser plus requireCan schedule.write with ownerId=user.id) requests GET /api/scheduled; the handler parses the time window and reads the occurrence list without adding a workspace lifecycle filter.
- propagation: `src/server/routes/scheduled.ts:179` (listScheduledOccurrences + countScheduledOccurrences) — The handler calls listScheduledOccurrences and countScheduledOccurrences with only ownerId and the time window; no deleted_at predicate is supplied.
- propagation: `src/db/occurrences.ts:82` (listScheduledOccurrences WHERE clause) — The query filters only o.owner_id, the o.starts_at_utc window and e.cancelled_at IS NULL; it never filters w.deleted_at IS NULL, so occurrences of a tombstoned workspace are still returned.
- propagation: `src/db/occurrences.ts:70` (SCHEDULED_SELECT join and projection) — The join selects e.organizer_email, e.recurrence_rule, e.title, o.meet_url and w.deleted_at from meeting_events and workspaces, so retained event details accompany each returned occurrence.
- sink: `src/server/routes/scheduled.ts:188` (jsonResponse rows.map(toDto)) — The handler serializes each row through toDto and returns title, organizerEmail/organizerName, recurrenceRule, meetUrl and workspaceName to the caller after workspace deletion; the row also carries state='cancelled', cancelledBy='workspace_deleted' and blockedReason='The workspace was deleted, so the occurrence cannot run.' workspaceDeletedAt itself is selected but not serialized in the DTO.

**Source evidence:**
- `src/db/occurrences.ts:82` — listScheduledOccurrences WHERE clause lacks w.deleted_at IS NULL; it only has owner_id, the starts_at_utc window and e.cancelled_at IS NULL.
- `src/db/meetings.ts:218` — The sibling meeting list adds AND NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = meetings.workspace_id AND w.owner_id = ? AND w.deleted_at IS NOT NULL), proving the intended tombstone fence for read paths.
- `src/server/routes/meetings.ts:269` — The sibling meeting detail throws 404 not_found when workspace.deletedAt !== null.
- `src/server/deletion.ts:93` — The content deletion step (key === 'content') removes transcripts, minutes, action items, recap versions and meetings at lines 94-99, but no deletion step removes meeting_events; occurrence/event rows are retained.
- `src/db/meeting-occurrences.ts:227` — cancelOccurrencesForWorkspace only sets state='cancelled' with cancelled_by='workspace_deleted' for scheduled/rescheduled occurrences; it never deletes meeting_occurrences rows.
- `src/db/workspaces.ts:143` — tombstoneWorkspace writes deleted_at before cleanup (called first in startOrResumeDeletion), which is the lifecycle predicate the scheduled read path ignores.
- `src/schemas/scheduled.ts:36` — ScheduledOccurrenceSchema (the response DTO) contains title, organizerEmail, recurrenceRule, meetUrl, workspaceName, blockedReason and cancelledBy but no workspaceDeletedAt field; workspace_deleted_at is consumed internally to derive blockedReason and is not serialized.

**Decisive blockers:**
- No OS-enforced sandbox with the required controls (external network disabled, empty allowlisted environment, read-only target and toolchain, scratch-only writes, low CPU/memory/process/file-size/disk/wall-clock limits) is established in run-5, and no trusted descriptor-based no-follow artifact promotion allowlist exists; therefore the bounded local dummy-tenant check that would observe GET /api/scheduled returning deleted-workspace rows cannot be executed or promoted.
- Whether the deletion contract requires the scheduled read path to hide deleted-workspace occurrences and their event fields (title, organizerEmail, recurrenceRule, meetUrl, workspaceName) from the owner, versus the schedule's intentional 'cancelled' / 'cancelled by Workspace Deleted' view (ScheduledPage.tsx renders cancelledBy and blockedReason), and exactly which event fields must be withheld after deletion, is a product-policy determination not settled from source alone.

**Safe resolution plan:**
- local: With the parent-approved OS sandbox, create two dummy tenants in a local D1; for tenant A create a workspace, an inbox-sourced meeting_event with organizer_email and meet_url, and a scheduled occurrence inside the query window. Run POST /api/workspaces/delete to completion, then GET /api/scheduled for tenant A and record exactly which fields (title, organizerEmail/organizerName, recurrenceRule, meetUrl, workspaceName, state, cancelledBy, blockedReason) are returned for the deleted workspace, and assert GET /api/meetings returns empty for the same workspace. Record the exact response rows in a predeclared scratch-relative file for trusted parent-side promotion; stop at that result.
- deployment: Owner-observed check: sign in as the owner, delete a workspace via the typed confirmation, then open /app/scheduled and record whether the deleted workspace's occurrences and their organizer/Meet details still render and how they are labelled (cancelled by Workspace Deleted). Compare with the Meetings page, which must already be empty for that workspace. Do not create live invitations or trigger attendance.

## 28. Agent inbox invitation emails are retained indefinitely, not '7 days after the event'
Fingerprint: `src/db/retention.ts:purgeExpiredContent:inbound-messages-never-deleted`

The user-facing privacy notice (src/pages/privacy.astro:24) tells owners that 'Invitation emails to your agent' are kept '7 days after the event', and the product PRD (docs/agent-infrastructure/PRD.md:75) proposes seven-day retention for the raw invitation payload after event finalization. The only periodic retention mechanism is runCron -> purgeExpiredContent (src/server/cron.ts:22, src/db/retention.ts:76), but purgeWorkspace deletes only recording_chunks, transcript_segments, transcripts and minutes (src/db/retention.ts:45,51,57,63). No time-based DELETE exists for inbound_messages or invitation_approvals: the only single-row DELETE FROM inbound_messages is the uncalled deleteInboundMessage helper (src/db/inbound-messages.ts:135, referenced only from tests/worker/db.test.ts:260), and the only other removal is the whole-account cascade (src/db/users.ts:99,116). The checked-in ingest path already discards the raw payload (payload_key and payload_expires_at are written NULL at src/db/inbox.ts:306 and reset NULL at :275), but the normalized invitation row - from address, subject, title, organizer email/domain, Meet URL, start/end, timezone, sequence/recurrence, and the parse_detail JSON carrying attendee addresses and attachment names - persists in D1 until account deletion, and listInboxInvitations (src/db/inbox.ts:201-203) keeps returning it with no age filter. An anonymous external sender that knows an agent address can also drive unbounded row growth by varying the calendar UID (or, for UID-less mail, the subject/startsAt/Meet links that feed fingerprintOf at src/lib/invitation-parse.ts:416-418), because nothing ever expires the table.

**Possible boundary:** The retention cleanup for the agent inbox is missing: purgeExpiredContent enumerates workspaces and deletes only audio/transcript/minutes content, and there is no other time-based DELETE for inbound_messages or invitation_approvals, so the '7 days after the event' retention stated in the privacy notice is never enforced for the persisted invitation rows.

**Ordered source trace:**
- entrypoint: `src/server/inbound-email.ts:25` (handleInboundEmail) — The wired Worker email handler ingests a delivered invitation and persists a new inbound_messages row via ingestInvitation; this is the data the 7-day policy covers.
- propagation: `src/server/cron.ts:22` (runCron) — The scheduled cron pass (exported as scheduled in src/worker.ts:5, trigger '*/5 * * * *' in wrangler.jsonc:11) invokes purgeExpiredContent, the only periodic retention/deletion mechanism.
- propagation: `src/db/retention.ts:45` (purgeWorkspace) — purgeWorkspace deletes only recording_chunks (45), transcript_segments (51), transcripts (57) and minutes (63); inbound_messages and invitation_approvals are never selected or deleted.
- sink: `src/db/inbox.ts:201` (listInboxInvitations) — The inbox read path returns the owner's inbound_messages rows with only an owner filter (WHERE m.owner_id = ? at :203) and no age/retention cutoff, so invitation rows survive indefinitely past the promised 7-day boundary.

**Source evidence:**
- `src/pages/privacy.astro:24` — Stated boundary: 'Invitation emails to your agent ... 7 days after the event'.
- `docs/agent-infrastructure/PRD.md:75` — FR-A07: 'Proposed raw invitation payload retention is seven days after event finalization, while normalized schedule metadata lasts only as needed.'
- `src/worker.ts:5` — Default export wires fetch, scheduled (retention cron) and email (inbound invitation ingest), so both producer and purge are reachable in production.
- `wrangler.jsonc:11` — The cron trigger '*/5 * * * *' runs the scheduled handler every five minutes (repeated in preview and production envs).
- `src/db/retention.ts:45` — purgeWorkspace deletes recording_chunks only (transcript_segments/transcripts/minutes at 51/57/63); no inbound_messages statement exists in the retention module.
- `src/db/retention.ts:82` — purgeExpiredContent selects id/privacy days from workspaces and loops purgeWorkspace; inbound invitation expiry is absent.
- `src/db/inbound-messages.ts:135` — The only single-row DELETE FROM inbound_messages is deleteInboundMessage, which has no production caller (referenced only in tests/worker/db.test.ts:260).
- `src/db/users.ts:116` — deleteUserCascade is the only production removal of inbound_messages (table listed in OWNED_TABLES at line 99) - i.e. account deletion, not the 7-day retention.
- `src/db/inbox.ts:201` — listInboxInvitations orders by received_at with no time/retention filter, so expired rows remain listed and readable.

**Decisive blockers:**
- No OS-enforced sandbox is established in run-5 (external networking disable, empty allowlisted environment, read-only target and toolchain, scratch-only writes, and CPU/memory/process/file-size/disk/wall-clock limits are not all proven), so target-controlled code - the retention purge plus a dummy D1 harness that would prove a stale inbound_messages row survives purgeExpiredContent - must not run, and the decisive local observation cannot be produced.
- The parent promotion allowlist is empty (per-file 0 bytes, cumulative 0 bytes) and no trusted no-follow promoter is established, so no scratch-produced evidence file could be promoted to artifacts even if a local check ran; method=source and artifact=null are the only permitted outputs.

**Safe resolution plan:**
- local: In a bounded dummy-tenant harness mirroring tests/worker/nfr.test.ts (cloudflare:test D1 with migrations applied by tests/setup.ts), insert an inbound_messages row with ends_at_utc more than 7 days before a fixed 'now', run purgeExpiredContent(env.DB, now) directly and, separately, runCron(env, now); assert SELECT COUNT(*) FROM inbound_messages WHERE id = ? still returns 1 to confirm the overrun (and 0 after any fix). Repeat for invitation_approvals and for an external sender varying calendar_uid (and, for UID-less mail, subject/startsAt/meetLinks) to observe unbounded row accumulation. Read-only against the target; all writes confined to the scratch D1 fixture and rolled back/removed afterward.
- deployment: Owner-observed, read-only check only (not a live probe from here): query D1 for stale rows, e.g. SELECT COUNT(*) FROM inbound_messages WHERE COALESCE(ends_at_utc, received_at) < (unixepoch('subsec')*1000 - 7*24*60*60*1000), compare against the privacy-notice promise, and confirm the retention cron removes them after the fix is deployed. Non-destructive; scoped to the owner's own tenant.
