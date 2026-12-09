import fs from 'node:fs';
import { art, site, btn, iconBtn, ic, icSm, badge, recBadge, source, field, alert, themeSwitch, esc, id, avatar } from './parts.mjs';

const POSTER = 'data:image/webp;base64,' + fs.readFileSync(new URL('./poster.webp', import.meta.url)).toString('base64');
const posterAlt = 'A vermilion typewriter with a sheet of sample minutes for a product design review. The decision to keep recording controls at the top on mobile and two actions each end in a vermilion time stamp that points to the transcript.';
const PHOTOS = [1, 2, 3, 4].map((n) => 'data:image/jpeg;base64,' + fs.readFileSync(new URL(`./motion/photos/slide-${n}.jpg`, import.meta.url)).toString('base64'));

function landing() {
  const hero = `<section class="hero" aria-labelledby="hero-title"><div class="wrap">
<div class="hero-copy">
  <p class="eyebrow"><span class="dot" aria-hidden="true"></span><strong>Personal meeting agent</strong><span class="rule" aria-hidden="true"></span>Google Meet</p>
  <h1 class="display" id="hero-title" data-motion="Hero headline"><span>Your meetings,</span><br><span><em>with receipts</em><span class="stop">.</span></span></h1>
  <p class="lead measure">Give your meeting agent its own email address. Invite it like a colleague: it joins where everyone can see it, records with consent, and sends minutes where every line links back to what was said.</p>
  <div class="hero-actions">
    <a class="btn btn-primary btn-lg btn-key" href="#" data-goto="S-6:sign-up">Get your meeting agent<span class="key" aria-hidden="true">${ic('returnKey')}</span></a>
    <a class="arrow-link" href="#" data-goto="S-10:sample">Read a sample meeting${ic('arrowRight')}</a>
  </div>
  <p class="hero-facts">Google Meet · Email code sign-in · No paid plans · Live capture not yet open</p>
</div>
<div class="hero-stage tw-stage" data-scene="typewriter" data-tw-state="poster" data-motion="Hero scene">
  <div class="tw-frame">
    <img class="hero-poster" src="${POSTER}" width="1120" height="960" alt="${posterAlt}" fetchpriority="high">
    <span class="tw-label" aria-hidden="true" hidden>Carriage return ↵</span>
  </div>
  <span class="badge badge-outline stage-chip">${icSm('info')}<span class="chip-idle">Sample sheet · local demo, not a live recording</span><span class="chip-typing">Typing on the sample sheet · Esc to stop</span></span>
  <label class="sr-only" for="tw-input">Type on the sample sheet</label>
  <textarea class="tw-input" id="tw-input" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false" data-motion="Typing"></textarea>
  <p class="sr-only" role="status" data-tw="status"></p>
  <div class="stage-bar">
    <p class="sheet-counter" data-tw="counter" aria-hidden="true"><b>Sheet 001</b> / Ln 13 · Col 22 / 46 words<span class="cursor" aria-hidden="true"></span></p>
    <div class="glass-bar tw-controls" role="group" aria-label="Typewriter controls">
      <div class="tw-inks" role="group" aria-label="Ink"><button type="button" class="tw-ink" data-tw-ink="type" aria-pressed="true" aria-label="Black ink"><span class="swatch swatch-type" aria-hidden="true"></span></button><button type="button" class="tw-ink" data-tw-ink="cite" aria-pressed="false" aria-label="Vermilion ink" tabindex="-1"><span class="swatch swatch-cite" aria-hidden="true"></span></button></div>
      <span class="tw-sep" aria-hidden="true"></span>
      <button type="button" class="btn btn-ghost btn-sm" data-tw-action="type" data-motion="Typing">${ic('keyboard')}Type</button>
      <button type="button" class="btn btn-ghost btn-icon btn-sm tw-tip" data-tw-action="return" aria-label="Carriage return" data-motion="Carriage return">${ic('returnKey')}</button>
      <button type="button" class="btn btn-ghost btn-icon btn-sm tw-tip" data-tw-action="feed" aria-label="Line feed" data-motion="Line feed">${ic('lineFeed')}</button>
      <button type="button" class="btn btn-ghost btn-icon btn-sm tw-tip" data-tw-action="sheet" aria-label="New sheet">${ic('newSheet')}</button>
      <button type="button" class="btn btn-ghost btn-icon btn-sm tw-tip" data-tw-action="download" aria-label="Download the sheet">${ic('download')}</button>
      <button type="button" class="btn btn-ghost btn-icon btn-sm tw-tip" data-tw-action="sound" aria-pressed="false" aria-label="Sound">${ic('volumeOff').replace('<svg', '<svg data-tw-icon="volumeOff"')}${ic('volume').replace('<svg', '<svg data-tw-icon="volume" hidden')}</button>
      <span class="tw-sep" aria-hidden="true"></span>
      <button type="button" class="btn btn-ghost btn-sm" data-tw-action="sample" aria-label="Pause the sample typing" data-motion="Sample typing">${ic('pause').replace('<svg', '<svg data-tw-icon="pause"')}${ic('play').replace('<svg', '<svg data-tw-icon="play" hidden')}${ic('replay').replace('<svg', '<svg data-tw-icon="replay" hidden')}<span data-tw-text>Pause</span></button>
    </div>
    <p class="tw-note tw-note-reduced">Motion is reduced on this device, so this is a still frame.<button type="button" class="btn btn-sm" data-tw-action="start">${ic('keyboard')}Start the typewriter</button></p>
    <p class="tw-note tw-note-nowebgl">This browser cannot draw the 3D typewriter, so this is a still frame of the sample sheet.</p>
  </div>
</div>
</div></section>`;

  const proof = `<section class="band section" aria-labelledby="proof-title"><div class="wrap" data-motion="Proof reveal">
<div class="section-head"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>Before and after · one sample meeting</p><h2 class="section-title" id="proof-title">Thirty-two minutes of talk. <em>Four lines you can check.</em></h2></div>
<div class="proof-grid">
  <div class="proof-pane proof-said"><span class="proof-label">They said</span>
    <div class="t-row"><span class="meta">03:12</span><span><b>Priya Raman</b> — On a phone the stop button is under the fold, so people never find it during a call.</span></div>
    <div class="t-row is-cited"><span class="meta">03:24</span><span><b>Unknown speaker</b> — We agreed to put recording controls at the top of the meeting. Stop should always be visible, including on mobile.</span></div>
    <div class="t-row"><span class="meta">03:41</span><span><b>Unknown speaker</b> — I will share the updated prototype after this review.</span></div>
    <div class="t-row"><span class="meta">11:08</span><span><b>Dmitri Volkov</b> — Let’s test the evidence links with five participants before the next iteration.</span></div>
  </div>
  <div class="proof-pane proof-get"><span class="proof-label">You get</span>
    <div class="minute"><span class="minute-kind">Decision</span><div class="minute-line"><span>Keep recording controls at the top of the meeting, including on mobile.</span>${source('03:24', 'Product design review', 'S-10:sample', true)}</div></div>
    <div class="minute"><span class="minute-kind">Action · unassigned</span><div class="minute-line"><span>Share the updated recording controls prototype.</span>${source('03:41', '', 'S-10:sample')}</div></div>
    <div class="minute"><span class="minute-kind">Action · Dmitri Volkov</span><div class="minute-line"><span>Test the evidence links with five participants.</span>${source('11:08', '', 'S-10:sample')}</div></div>
    <div class="minute"><span class="minute-kind">Open question</span><div class="minute-line"><span>How to explain audio that expired under retention.</span>${source('18:02', '', 'S-10:sample')}</div></div>
  </div>
</div></div></section>`;

  const tagline = `<section class="section" aria-label="What MeetScript promises"><div class="wrap"><p class="tagline" data-motion="Tagline reveal" aria-label="Every decision keeps a line back to the moment someone said it."><span aria-hidden="true">${'Every decision keeps a line back'.split(' ').map((w) => `<span class="w">${w}</span>`).join(' ')} ${'to the moment someone said it.'.split(' ').map((w) => `<span class="w is-dim">${w}</span>`).join(' ')}</span></p></div></section>`;

  const stamp = (t) => `<span class="sx-stamp">${t}</span>`;
  const steps = `<section class="sx" id="how" aria-labelledby="how-title" data-motion="Steps scene"><div class="sx-pin">
<div class="wrap sx-head"><div class="section-head flush"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>How it works</p><h2 class="section-title" id="how-title">Three steps, <em>no new habits.</em></h2></div>
<div class="sx-rail" aria-hidden="true"><span class="sx-rail-line"><i class="sx-rail-fill"></i></span>${['Invite', 'Attend', 'Receive'].map((t, i) => `<span class="sx-rail-mark${i === 0 ? ' is-on' : ''}"><b>0${i + 1}</b>${t}</span>`).join('')}</div></div>
<div class="sx-viewport"><ol class="sx-track">
<li class="sx-panel" data-sx="invite"><div class="sx-copy"><span class="sx-num" aria-hidden="true">01</span><h3 class="sx-title">Invite it, or paste a link</h3><p class="lead">Add your agent’s address to a calendar invitation, or paste a Google Meet link and choose Now or a time. New organizers wait in your inbox for your approval.</p></div>
<div class="sx-visual" aria-hidden="true"><div class="sx-invite">
<p class="sx-invite-row meta">Invitation · Google Calendar</p>
<p class="sx-invite-row sx-invite-title">Design crit: onboarding flow v3</p>
<p class="sx-invite-row small muted">Wed 9 Dec · 14:00–14:45 GMT · Google Meet</p>
<div class="sx-invite-row sx-guests"><span class="small muted">Guests</span><span class="badge">Priya Raman</span><span class="badge">Dmitri Volkov</span><span class="badge badge-accent sx-agent-chip"><span class="rec"></span><span class="mono">7k2q9f@agent.meetscript.app</span></span></div>
${stamp('Approved')}</div></div></li>
<li class="sx-panel" data-sx="attend"><div class="sx-copy"><span class="sx-num" aria-hidden="true">02</span><h3 class="sx-title">It attends where everyone can see it</h3><p class="lead">The agent joins as “MeetScript — recording” with camera and microphone off. The host admits it, and you can stop it at any moment.</p></div>
<div class="sx-visual" aria-hidden="true"><div class="sx-meet">
<div class="sx-stopbar"><span class="rec"></span><span>Recording · 12:48</span><span class="btn btn-danger btn-sm sx-stop">Stop recording</span></div>
<div class="sx-grid">${[['PR', 'Priya Raman'], ['DV', 'Dmitri Volkov'], ['MO', 'Maya Okafor']].map(([a, n]) => `<div class="sx-tile"><span class="avatar">${a}</span><span class="small">${n}</span></div>`).join('')}<div class="sx-tile is-agent"><span class="sx-ring"></span><span class="avatar avatar-agent">MS</span><span class="small"><b>MeetScript — recording</b></span><span class="caption">Mic off · Camera off</span></div></div>
<p class="toast sx-toast"><span class="msg">Priya Raman admitted your agent</span></p></div></div></li>
<li class="sx-panel" data-sx="receive"><div class="sx-copy"><span class="sx-num" aria-hidden="true">03</span><h3 class="sx-title">Minutes arrive with receipts</h3><p class="lead">Each approved recipient gets the minutes by email. Every decision and action links to the transcript segment it came from.</p></div>
<div class="sx-visual" aria-hidden="true"><div class="sx-receipts">
<div class="sx-transcript">${[['03:12', 'Stop is under the fold on phones.'], ['03:24', 'Keep recording controls at the top.'], ['11:08', 'Test the links with five people.']].map(([t, l]) => `<p class="sx-line"><span class="meta">${t}</span>${l}</p>`).join('')}</div>
<svg class="sx-link" viewBox="0 0 120 200" preserveAspectRatio="none"><path d="M2 70 C 60 70, 60 40, 118 40"/><path d="M2 150 C 60 150, 60 120, 118 120"/></svg>
<div class="sx-sheet"><p class="meta">Minutes</p><p class="sx-minute">Decision: controls stay at the top <span class="source sx-stub">03:24 ↗</span></p><p class="sx-minute">Action: test with five participants <span class="source sx-stub">11:08 ↗</span></p></div>
<div class="sx-mails">${['Priya', 'Dmitri', 'Maya', 'Alex'].map((n) => `<span class="tag sx-mail">To ${n}</span>`).join('')}</div>
</div></div></li>
</ol></div></div></section>`;

  const journeyData = [
    ['Invitations wait for your yes', 'Forward a calendar invitation or add the agent as a guest. Unknown organizers never trigger a join; you approve them once, or every time.', 'An open paper planner and pencil on a wooden desk'],
    ['It sits at the table, visibly', 'The agent joins as a named participant with its camera and microphone off, and records only after consent.', 'A team around a meeting table with laptops, notebooks and drinks'],
    ['Minutes you can check', 'Each decision and action carries a time stamp that opens the exact transcript moment.', 'Hands writing notes in a notebook beside a cup of coffee'],
    ['Ask across every meeting', 'Answers come only from meetings you can open, and each claim shows where it came from.', 'Hands typing on a laptop over printed plans'],
  ];
  const journeys = `<section class="jc" id="journeys" aria-labelledby="j-title" data-motion="Journey carousel"><div class="jc-stage">
<div class="jc-top"><div class="wrap jc-head"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>What your agent handles</p><h2 class="section-title" id="j-title">Built around the inbox <em>you already use.</em></h2></div>
<div class="jc-caption" aria-hidden="true"><h3 class="jc-title"></h3><p class="lead"></p></div></div>
<div class="jc-player" aria-hidden="true"></div>
<div class="jc-controls"><span class="jc-prev-group"><button type="button" class="btn btn-icon btn-inverse jc-btn" data-jc-prev aria-label="Previous journey">${ic('arrowLeft')}</button><span class="meta" data-jc-count aria-hidden="true">01 / 04</span></span><button type="button" class="btn btn-icon btn-inverse jc-btn" data-jc-next aria-label="Next journey">${ic('arrowRight')}</button></div>
<p class="jc-live sr-only" role="status"></p>
<ol class="jc-list">${journeyData.map(([t, d, alt], i) => `<li class="jc-item"><img src="${PHOTOS[i]}" width="900" height="900" alt="${alt}" loading="lazy"><h3 class="jc-title">${t}</h3><p class="lead">${d}</p></li>`).join('')}</ol>
<p class="jc-credit caption">Photos: rawpixel and StockSnap (CC0).</p>
</div></section>`;

  const consent = `<section class="section flush-top" aria-labelledby="c-title"><div class="wrap consent">
<div class="stack-6"><div class="section-head flush"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>Consent and privacy</p><h2 class="section-title" id="c-title">Recording is <em>never quiet.</em></h2><p class="lead">Your agent shows up by name in the participant list. It records only after the workspace’s disclosure and consent steps pass, and it never joins a meeting that needs a Google sign-in.</p></div>
<dl class="facts"><div class="fact"><dt>Visible by name</dt><dd>“MeetScript — recording”, camera and microphone off.</dd></div><div class="fact"><dt>Consent before capture</dt><dd>Admission alone is not consent. The workspace owner sets the disclosure procedure.</dd></div><div class="fact"><dt>Approved recipients only</dt><dd>Recaps go to a list the organizer approved, one email per person.</dd></div><div class="fact"><dt>Short retention</dt><dd>Audio for 30 days, transcripts and minutes for 90 days by default. Owners can shorten both.</dd></div></dl>
<a class="arrow-link" href="#" data-goto="S-4">Read how we handle your data${ic('arrowRight')}</a></div>
<div class="participants" aria-label="Sample participant list in Google Meet"><p class="meta participants-label">Participants · 4</p>
<div class="participant">${avatar('PR', 'Priya Raman')}<span class="who"><b>Priya Raman</b><span class="caption">Meeting host</span></span></div>
<div class="participant">${avatar('DV', 'Dmitri Volkov')}<span class="who"><b>Dmitri Volkov</b><span class="caption">Fennel Labs</span></span></div>
<div class="participant">${avatar('MO', 'Maya Okafor')}<span class="who"><b>Maya Okafor</b><span class="caption">Owns the agent</span></span></div>
<div class="participant is-agent"><span class="avatar avatar-agent" aria-hidden="true">MS</span><span class="who"><b>MeetScript — recording</b><span class="caption">Audio only</span></span>${recBadge()}</div>
</div></div></section>`;

  const qa = [
    ['Does the agent need its own Google account?', 'No. It joins as a guest. When a meeting admits only signed-in Google accounts, the agent stops, marks the meeting “Authentication required” and tells you. It never tries to get around the check.', true],
    ['Who decides that a meeting is recorded?', 'You approve each organizer, and the workspace owner approves how participants are told and how they consent. The host still has to admit the agent.'],
    ['Who receives the minutes?', 'Only the recipients on the list the organizer approved. Each person gets a separate email, so nobody sees the other addresses.'],
    ['What if audio is missing or a speaker is unclear?', 'The minutes say so. A gap shows the time range that was lost, an unclear speaker stays “Unknown speaker”, and a section with no evidence says “No evidence found”.'],
    ['How long do you keep recordings?', 'Audio for 30 days and transcripts, minutes and actions for 90 days by default. Workspace owners can shorten both or delete everything at once.'],
    ['Can I stop a recording?', 'Yes. Stop recording sits at the top of the meeting on every screen size, and the agent leaves as soon as you select it.'],
    ['Does it work with Zoom or Microsoft Teams?', 'Not yet. This release supports Google Meet only.'],
    ['What does it cost?', 'Nothing. There are no paid plans. Live capture opens after a private pilot; until then you can sign up, set up your agent and read the sample meeting.'],
  ];
  const faq = `<section class="section flush-top" aria-labelledby="faq-title"><div class="wrap faq"><div class="stack-3"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>Questions</p><h2 class="section-title" id="faq-title">Before you <em>invite it.</em></h2></div><div class="accordion">${qa.map(([q, a, open]) => { const p = id('faq'); return `<div class="acc-item" data-motion="FAQ item"><h3><button type="button" class="acc-trigger" aria-expanded="${!!open}" aria-controls="${p}">${q}${ic('chevronDown')}</button></h3>${open ? `<div class="acc-panel" id="${p}" role="region"><p>${a}</p></div>` : `<div class="acc-panel" id="${p}" role="region" hidden><p>${a}</p></div>`}</div>`; }).join('')}</div></div></section>`;

  const final = `<section class="band" aria-labelledby="final-title"><div class="wrap final-cta" data-motion="Final call"><div class="stack-4"><h2 class="section-title" id="final-title">Give your next meeting <em>a paper trail.</em></h2><p class="lead">Sign in with an email code. Your agent gets its own address when you finish setup.</p></div><a class="btn btn-inverse btn-lg btn-key" href="#" data-goto="S-6:sign-up">Get your meeting agent<span class="key" aria-hidden="true">${ic('returnKey')}</span></a></div></section>`;

  return art('S-1', 'Landing', 'default', '/', site(hero + proof + tagline + steps + journeys + consent + faq + final), 'Hero: a working three.js typewriter. Select the paper or Type, then type; Enter returns the carriage. The poster is the LCP image and the reduced-motion and no-WebGL frame.');
}

function docPage(screen, name, route, current, eyebrowText, title, intro, toc, sections, draft) {
  const body = `<div class="wrap"><header class="doc-head"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>${eyebrowText}</p><h1 class="title">${title}</h1><p class="lead measure">${intro}</p>${draft ? `<div class="row">${badge(draft, 'warning', 'info')}<span class="meta">Version 0.3 · 9 December 2026</span></div>` : ''}</header>
<div class="doc-grid"><nav class="toc" aria-label="On this page">${toc.map((t, i) => `<a href="#"${i === 0 ? ' aria-current="true"' : ''}>${t}</a>`).join('')}</nav><article class="prose">${sections}</article></div></div>`;
  return art(screen, name, 'default', route, site(body, { current }));
}

function about() {
  return docPage('S-2', 'About', '/about', 'about', 'About', 'A meeting agent that shows its work.', 'MeetScript is an independent portfolio project. It explores one question: can meeting notes be trusted if every line can be checked against the recording?', ['Why it exists', 'How it is built', 'Honest limits', 'Contact'],
    `<h2>Why it exists</h2><p>Meeting notes drift. A decision gets paraphrased, an owner gets guessed, and nobody can find the moment it was said. MeetScript keeps a line back to that moment: each decision, action and open question links to the transcript segment it came from.</p>
<h2>How it is built</h2><p>Everything runs on Cloudflare. A scheduler starts the agent at the meeting time, a container records audio only, Workers AI writes the transcript and the minutes, and private storage keeps the audio for a short time. There is no other capture service and no fallback machine.</p>
<ul><li>One agent per person, with its own email address.</li><li>Invitations by email and calendar file, or a pasted Google Meet link.</li><li>Recaps go only to recipients the organizer approved.</li></ul>
<h2>Honest limits</h2><p>Live capture is not open yet. It opens after a private pilot proves that real audio capture works within budget. Until then, the sample meeting shows the experience with labelled sample data, and no number on this site claims otherwise.</p><p>Google Meet only. No Zoom, no Microsoft Teams, no video. Speakers stay “Unknown speaker” unless the audio supports a name.</p>
<h2>Contact</h2><p>Questions, bug reports and privacy requests go to <a class="link" href="mailto:hello@meetscript.app">hello@meetscript.app</a>. A person reads every message.</p>`);
}

function terms() {
  return docPage('S-3', 'Terms', '/terms', '', 'Terms of use', 'The rules for using MeetScript.', 'These terms apply when you create an account, set up your agent or read a shared meeting. They are short on purpose.', ['Who can use it', 'Recording duties', 'AI output', 'Availability', 'Ending your account', 'Contact'],
    `<h2>Who can use it</h2><p>You need a verified email address. You may invite your agent only to meetings that you are allowed to record, for a lawful purpose, in the places where the participants are.</p>
<h2>Recording duties</h2><p>You are responsible for telling participants that the meeting is recorded and for getting consent where the law requires it. The agent joins under a visible name, but its presence does not replace your duty to inform people.</p><ul><li>Do not invite the agent to meetings that need a Google sign-in. It will not join them.</li><li>Do not use MeetScript to record people who have refused.</li><li>Stop the recording when a participant asks you to.</li></ul>
<h2>AI output</h2><p>Transcripts and minutes are written by AI models and can be wrong. Each item links to its source so that you can check it. Do not rely on the minutes alone for legal, medical or financial decisions.</p>
<h2>Availability</h2><p>MeetScript is a free preview with no paid plans and no service level. Live capture is not open yet. We can change or stop features, and we will tell account holders by email first when the change removes data.</p>
<h2>Ending your account</h2><p>You can delete your account at any time from the account page. Deletion stops scheduled attendance, cancels unsent recaps and removes your content as described in the privacy notice.</p>
<h2>Contact</h2><p>Write to <a class="link" href="mailto:hello@meetscript.app">hello@meetscript.app</a>.</p>`, 'Draft for owner approval');
}

function privacy() {
  return docPage('S-4', 'Privacy', '/privacy', 'privacy', 'Privacy notice', 'What we store, where, and for how long.', 'MeetScript keeps the least it needs to write cited minutes. Nothing is sold, nothing is used for advertising, and your meetings are not used to train models.', ['What we store', 'Where it lives', 'How long we keep it', 'Who processes it', 'Deletion', 'Your choices'],
    `<h2>What we store</h2><table class="summary-table"><thead><tr><th scope="col">Data</th><th scope="col">Why</th><th scope="col">Kept for</th></tr></thead><tbody>
<tr><td>Email address and sign-in sessions (browser and last use)</td><td>To sign you in and show your devices</td><td>Until you delete your account</td></tr>
<tr><td>Meeting audio</td><td>To make the transcript and play the source</td><td>30 days by default</td></tr>
<tr><td>Transcripts, minutes and actions</td><td>To show and search your meetings</td><td>90 days by default</td></tr>
<tr><td>Invitation emails to your agent</td><td>To schedule the meeting you approved</td><td>7 days after the event</td></tr>
<tr><td>Recap delivery records (recipient, status, time)</td><td>To show delivery and stop repeat sends</td><td>90 days</td></tr></tbody></table>
<h2>Where it lives</h2><p>All application data is stored on Cloudflare: account and meeting records in Cloudflare D1, audio in a private Cloudflare R2 bucket, and search indexes in Cloudflare Vectorize. Audio is never available at a public address.</p>
<h2>How long we keep it</h2><p>Workspace owners can shorten every period above. When audio expires, the transcript and minutes stay until their own period ends, and the source link says that the audio is gone.</p>
<h2>Who processes it</h2><ul><li><b>Cloudflare</b> hosts the application, stores the data and runs Workers AI for transcription and minutes.</li><li><b>Our email provider</b> delivers sign-in codes and recaps. We name it here before live recaps start.</li><li><b>Google Meet</b> hosts the meetings your agent joins as a guest. We do not connect to your Google account.</li></ul>
<h2>Deletion</h2><p>Deleting a meeting or a workspace first blocks access and stops any recording or send, then removes the audio, transcripts, search indexes and unsent recaps. Emails that recipients already received cannot be recalled.</p>
<h2>Your choices</h2><p>You can export a meeting, shorten retention, remove recipients and delete your account. For anything else, write to <a class="link" href="mailto:privacy@meetscript.app">privacy@meetscript.app</a>.</p>`, 'Draft for owner approval');
}

function notFound() {
  const body = `<div class="wrap"><div class="not-found"><p class="big-code" aria-hidden="true">404</p><h1 class="title">This page is not here.</h1><p class="lead">The page or meeting is not available. It may not exist, or your account may not have access to it.</p><div class="btn-row">${btn('Go to the home page', { v: 'primary', goto: 'S-1', href: true })}<a class="arrow-link" href="#" data-goto="S-6">Sign in with a different email${ic('arrowRight')}</a></div><p class="meta">Request ID <span class="mono">9f2c-41ad-07e3</span></p></div></div>`;
  return art('S-5', 'Not found', 'default', '/404', site(body));
}

// ---------- Auth
function authPage(inner) { return `<div class="auth"><div class="auth-card">${inner}</div></div>`; }
function signIn(state) {
  const up = state === 'sign-up';
  const head = up
    ? `<div class="auth-head"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>Create your agent</p><h1 class="title">Get your meeting agent.</h1><p class="muted">Enter your work email. We send a 6-digit code, and your account and your agent’s address are ready when you confirm it.</p></div>`
    : `<div class="auth-head"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>Sign in</p><h1 class="title">Sign in with an email code.</h1><p class="muted">We send a 6-digit code to your email. It works for 10 minutes. There is no password.</p></div>`;
  const f = state === 'error'
    ? field({ label: 'Work email', type: 'email', value: 'maya.okafor@fennellabs', auto: 'email', error: 'Enter a full email address, such as name@company.com.' })
    : field({ label: 'Work email', type: 'email', value: state === 'loading' ? 'maya.okafor@fennellabs.io' : '', placeholder: 'name@company.com', auto: 'email' });
  const action = state === 'loading'
    ? btn('Sending the code…', { v: 'primary', block: true, size: 'lg', busy: true, disabled: false })
    : btn(up ? 'Send sign-up code' : 'Send sign-in code', { v: 'primary', block: true, size: 'lg', goto: 'S-7' });
  const extras = up ? `<ul class="steps-done">${['An agent address for your invitations', 'Minutes that link to the transcript', 'No paid plans and no card'].map((t) => `<li>${ic('check')}${t}</li>`).join('')}</ul>` : '';
  const foot = up
    ? `<p>Already have an account? <a class="link" href="#" data-goto="S-6">Sign in</a></p>`
    : `<p>New to MeetScript? <a class="link" href="#" data-goto="S-6:sign-up">Create your agent</a></p>`;
  const status = state === 'loading' ? `<p class="sr-only" role="status">Sending the code</p>` : '';
  const body = authPage(`${head}<form class="form" novalidate>${f}${action}${status}</form>${extras}<div class="auth-foot">${foot}<p>By continuing you accept the <a class="link-quiet" href="#" data-goto="S-3">terms</a> and the <a class="link-quiet" href="#" data-goto="S-4">privacy notice</a>.</p></div>`);
  return art('S-6', 'Sign in', state, up ? '/sign-in?intent=signup' : '/sign-in', site(body, { noFooter: false }));
}

function otp(digits, { error = '', state = '' } = {}) {
  const i = id('otp'); const e = error ? id('err') : '';
  const slots = Array.from({ length: 6 }, (_, k) => {
    const d = digits[k] || '';
    const cls = ['otp-slot', d && 'is-filled', state === 'checking' && 'is-checking', state === 'disabled' && 'is-disabled', !state && k === digits.length && 'is-active'].filter(Boolean).join(' ');
    return `<span class="${cls}" aria-hidden="true">${d}</span>`;
  }).join('');
  return `<div class="field${error ? ' has-error' : ''}"><label class="label" for="${i}">6-digit code</label><div class="otp${state === 'checking' ? ' is-checking' : ''}"><input class="otp-input" id="${i}" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value="${digits}"${state === 'disabled' ? ' disabled' : ''}${error ? ` aria-invalid="true" aria-describedby="${e}"` : ''}>${slots}</div>${error ? `<span class="field-error" id="${e}" role="alert">${icSm('alertCircle')}<span>${error}</span></span>` : ''}</div>`;
}
function code(state) {
  const sent = `<p class="sent-to">${icSm('mail')}<span>Sent to <b>maya.okafor@fennellabs.io</b></span><a class="link" href="#" data-goto="S-6">Change</a></p>`;
  const head = `<div class="auth-head"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>Step 2 of 2</p><h1 class="title">Check your email.</h1>${sent}</div>`;
  let form;
  if (state === 'default') form = `${otp('48')}${btn('Verify and sign in', { v: 'primary', block: true, size: 'lg', goto: 'S-8' })}<p class="small muted">The code works for 10 minutes. You can ask for a new code in 42 seconds.</p>`;
  if (state === 'wrong-code') form = `${otp('481902', { error: 'That code does not match. Check the latest email from MeetScript and try again. You have 3 tries left.' })}${btn('Verify and sign in', { v: 'primary', block: true, size: 'lg' })}${btn('Send a new code', { v: 'ghost', icon: 'refresh' })}`;
  if (state === 'expired') form = `${otp('290417', { error: 'This code expired after 10 minutes. Send a new code to continue.' })}${btn('Send a new code', { v: 'primary', block: true, size: 'lg', icon: 'refresh', goto: 'S-7' })}`;
  if (state === 'too-many-attempts') form = `${alert('danger', 'lock', 'This code is locked after 5 wrong tries.', 'For your safety we stopped accepting it. Send a new code to the same address to try again.', '', 'alert')}${otp('', { state: 'disabled' })}${btn('Send a new code', { v: 'primary', block: true, size: 'lg', icon: 'refresh', goto: 'S-7' })}`;
  if (state === 'loading') form = `${otp('481920', { state: 'checking' })}${btn('Checking the code…', { v: 'primary', block: true, size: 'lg', busy: true })}<p class="sr-only" role="status">Checking the code</p>`;
  const body = authPage(`${head}<form class="form" novalidate>${form}</form><div class="auth-foot"><p>No email after a minute? Check spam, or <a class="link" href="#" data-goto="S-6">use a different address</a>.</p></div>`);
  return art('S-7', 'Code', state, '/sign-in/code', site(body), state === 'loading' ? 'Slots rise 2 px in turn while the server checks (Quarto idea, six digits). Success shows only after the server verifies the code; the slots never move focus.' : '');
}

function signedOut() {
  const body = `<div class="wrap"><div class="not-found"><p class="eyebrow"><span class="dot" aria-hidden="true"></span>Signed out</p><h1 class="title">You are signed out.</h1><p class="lead">Your session on this device has ended and the private data on this page was cleared. Your agent keeps its schedule.</p><div class="btn-row">${btn('Sign in again', { v: 'primary', goto: 'S-6', href: true })}<a class="arrow-link" href="#" data-goto="S-1">Back to the home page${ic('arrowRight')}</a></div></div></div>`;
  return art('S-9', 'Signed out', 'default', '/', site(body));
}

export function publicScreens() {
  return [landing(), about(), terms(), privacy(), notFound(), ...['default', 'sign-up', 'error', 'loading'].map(signIn), ...['default', 'wrong-code', 'expired', 'too-many-attempts', 'loading'].map(code), signedOut()];
}
