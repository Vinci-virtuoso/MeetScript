import fs from 'node:fs';
import { publicScreens } from './screens-public.mjs';
import { appScreens } from './screens-app.mjs';

const REPO = '/home/ubuntu/Tropos/MeetScript';
const tokens = fs.readFileSync(`${REPO}/.spec/design/tokens.css`, 'utf8');
const css = fs.readFileSync(new URL('./product.css', import.meta.url), 'utf8');
const tpl = fs.readFileSync('/home/ubuntu/Tropos/spec-factory/templates/lavish/design.html', 'utf8');

const boards = [...publicScreens(), ...appScreens()];
// order by screen number then the EXPERIENCE order
const num = (b) => +b.match(/data-screen="S-(\d+)"/)[1];
boards.sort((a, b) => num(a) - num(b));
const screensCount = new Set(boards.map(num)).size;

const FONT = `<style data-design-font>${fontFaces()}</style>`;
function fontFaces() {
  return [
    ['Geist', 'geist-latin.woff2', '100 900', 'normal'],
    ['Geist Mono', 'geist-mono-latin.woff2', '100 900', 'normal'],
    ['Instrument Serif', 'instrument-serif-latin-400.woff2', '400', 'normal'],
    ['Instrument Serif', 'instrument-serif-latin-400-italic.woff2', '400', 'italic'],
  ].map(([family, file, weight, style]) => {
    const data = fs.readFileSync(new URL(`./fonts/${file}`, import.meta.url)).toString('base64');
    return `@font-face { font-family: "${family}"; src: url(data:font/woff2;base64,${data}) format("woff2"); font-weight: ${weight}; font-style: ${style}; font-display: swap; }`;
  }).join('\n');
}

const panelB = `<p>The first user runs many Google Meet calls each week and reviews the results at a desk. The feeling is editorial, physical and exact: warm paper, ink and one vermilion accent that means the agent records. The signature is the receipt stub: each line of the minutes ends with a time stamp that opens the exact transcript segment. On the landing, a working typewriter types these lines, and the visitor can type on it.</p>
        <p>The hero scene runs in this page and in <code>landing-prototype.html</code>, one file that opens from disk. Select Type or the paper, then type. Press Enter or the lever to return the carriage.</p>
        <ds-tokens class="ste-skip"></ds-tokens>`;

const panelC = `<pre class="mermaid ste-skip">flowchart LR
  subgraph UJ1[UJ-1 Get an agent]
    S1[S-1 Landing] --> S6[S-6 Sign in, sign-up] --> S7[S-7 Code] --> S12[S-12 Onboarding] --> S10[S-10 Home, first-run]
  end
  subgraph UJ2[UJ-2 Record now]
    S10b[S-10 Home] --> S15[S-15 Join] --> S14w[S-14 Waiting] --> S14r[S-14 Recording] --> S14p[S-14 Processing] --> S14d[S-14 Minutes]
  end
  subgraph UJ3[UJ-3 Invite from a calendar]
    S19[S-19 Inbox] --> S19a[S-19 Accepted] --> S20[S-20 Scheduled] --> S14x[S-14 Waiting]
  end
  subgraph UJ4[UJ-4 Recap]
    S14c[S-14 Recap] --> S25[S-25 Delivery] --> S14g[S-14 Guest]
  end
  S14d --> S14t[S-14 Transcript]
  S10b --> S16[S-16 Chat]
  S10b --> S17[S-17 Actions]
  S8[S-8 Signed in] --> S11[S-11 Account] --> S9[S-9 Signed out]
  S23[S-23 Privacy settings] --> S23d[S-23 Delete confirm] --> S23p[S-23 Deletion pending]
</pre>
        <table>
          <thead><tr><th>Journey</th><th>Steps</th><th>Screens</th></tr></thead>
          <tbody>
            <tr><td>UJ-1</td><td>Read the landing, send a sign-up code, enter the code, approve the disclosure, then see the agent address.</td><td class="ste-skip">S-1, S-6, S-7, S-12, S-10</td></tr>
            <tr><td>UJ-2</td><td>Paste a Meet link, confirm consent, wait for the host, record, stop, then read the cited minutes.</td><td class="ste-skip">S-10, S-15, S-14</td></tr>
            <tr><td>UJ-3</td><td>Approve an invitation in the inbox. The agent joins at the start time without an open browser.</td><td class="ste-skip">S-19, S-20, S-14, S-18</td></tr>
            <tr><td>UJ-4</td><td>The recap goes to each approved recipient. A recipient opens one meeting as a read-only guest.</td><td class="ste-skip">S-14, S-25, S-6, S-7, S-5</td></tr>
            <tr><td>UJ-5</td><td>Select a source on a decision. The transcript opens at the exact segment.</td><td class="ste-skip">S-14</td></tr>
            <tr><td>UJ-6</td><td>Ask a question across meetings. Each claim shows its source, or the answer says that no source exists.</td><td class="ste-skip">S-16</td></tr>
            <tr><td>UJ-7</td><td>Edit an action, set an owner and a date, then mark it as done with an undo.</td><td class="ste-skip">S-17</td></tr>
            <tr><td>UJ-8</td><td>Open the account menu, review the devices, then sign out everywhere.</td><td class="ste-skip">S-8, S-11, S-9</td></tr>
            <tr><td>UJ-9</td><td>Set retention, type the workspace name, then follow each deletion step.</td><td class="ste-skip">S-21, S-23</td></tr>
          </tbody>
        </table>`;

const comp = [
  ['Button', 'Default, hover, focus, active at 0.96 scale, disabled, loading with a spinner and a verb.', 'Enter and Space. Icon buttons have a name for the action.'],
  ['Receipt stub (Badge)', 'Default, hover, focus, current, gone after retention.', 'A link. The name gives the time and the source.'],
  ['Field, Input, Select', 'Default, focus, disabled, error with one alert message.', 'A label for each control. Select opens a listbox. Escape closes it.'],
  ['Input OTP', 'Empty, typing, checking, wrong code, expired, locked.', 'One input with one-time-code autofill. Paste works.'],
  ['Toggle group', 'Default, pressed, focus, disabled.', 'Arrow keys move. Space presses.'],
  ['Card and Item', 'Default, hover on rows, selected, focus.', 'The row title is the link. Other actions follow it.'],
  ['Tabs', 'Default, selected with an ink rule, focus.', 'Arrow keys, Home and End. The tab is in the URL.'],
  ['Dialog, Sheet, Alert dialog', 'Open, submit, error.', 'Focus moves in. Escape closes. Focus goes back to the trigger.'],
  ['Status strip (Alert)', 'Scheduled, waiting, recording, processing, partial, failed.', 'Text first. A polite live region tells each stage change.'],
  ['Trace (chat activity)', 'Running, done, error.', 'Lines show real retrieval steps only. No private reasoning.'],
  ['Calendar', 'Today, selected, conflict, cancelled, on hold.', 'Arrow keys move between days. Each day has a full name.'],
  ['Toast', 'In, out. An error stays until closed.', 'A status region. Never over Stop recording.'],
  ['Skeleton and Empty', 'Loading in the final shape. Empty with one next step.', 'A visible status label. Skeletons stay hidden from screen readers.'],
  ['Theme switch', 'Light, dark, system.', 'A toggle group in the footer and the account menu.'],
  ['Hero typewriter', 'Poster, live, typing, reduced, no WebGL.', 'Keys reach the sheet only after Type or a click on the paper. Escape leaves. The canvas is hidden from screen readers.'],
  ['Hero controls', 'Default, hover, focus, pressed, paused.', 'Each icon button names its action. Focus shows the name at the part. A status region tells each change.'],
];
const panelD = `<table>
          <thead><tr><th>Component</th><th>States</th><th>Keyboard and screen reader</th></tr></thead>
          <tbody>${comp.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody>
        </table>`;

const rules = [
  ['Input feedback', 'Under 100 ms', 'Each button scales to 0.96 on press. A done action shows at once, with Undo.'],
  ['Waits', 'Skeleton after 300 ms', 'Skeletons have the final shape and a status label. There is no full page spinner.'],
  ['Layout shift', 'CLS under 0.1', 'The poster has its size. Error lines and toasts do not push content.'],
  ['Writes', 'Never lost', 'Optimistic edits with Undo. A conflict shows both versions. A failed write keeps the input and shows Try again.'],
  ['Long lists', '100 times the data', 'Pages of 25 rows with a count. The long list shows 2,431 meetings.'],
  ['Forms', 'Errors at the field', 'Check on blur and on submit. The error says the cause and the fix.'],
  ['Keyboard', 'Every action', 'A 2 px focus ring, a skip link, arrow keys in groups, Escape closes overlays.'],
  ['State', 'Kept', 'Filters, the tab and the scroll position stay in the URL or the session. Drafts stay.'],
  ['Offline', 'Clear', 'A bar shows the time of the last data. Action edits wait in a queue. Join and Stop need a connection.'],
  ['Touch', '44 by 44 px', 'Every control is 44 px high on phones. The dock items are 52 px high.'],
  ['Capture truth', 'Always', 'The UI shows a stage only after the server sees it. No percentages and no fake activity.'],
  ['Hero scene cost', '136 KB gzip, lazy', 'The poster paints first. The scene loads after idle, renders only on change and stops off screen.'],
];
const panelE = `<table>
          <thead><tr><th>Rule</th><th>Target</th><th>How the UI meets it</th></tr></thead>
          <tbody>${rules.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody>
        </table>`;

const dec = [
  ['Hero and nav', 'Platen: an open nav, an editorial serif headline, an ink pill with a key, one physical object.', 'The Linea capsule nav. The owner prefers the Platen hero and nav.'],
  ['Hero object', 'A working three.js typewriter from original geometry. It types the sample minutes, and the visitor can type on it.', 'The desk recorder of the last pass, and a static poster. The owner asked for the typewriter scene of the video, in motion.'],
  ['Hero proof', 'A local demo in the page, checked in headless Chromium with WebGL. The evidence is in the evidence folder.', 'A promise for a later ticket. The owner wants to see the real movement now.'],
  ['Type', 'Instrument Serif for display, Geist for the interface, Geist Mono for time codes.', 'Inter. The factory list forbids it, and it gave the old generic look.'],
  ['Accent', 'Vermilion for the agent and live recording only. Ink for the one filled action.', 'A vermilion button. It would be too near the danger color.'],
  ['Scroll motion', 'Live section reveals, one sticky steps scene on desktop, native scroll.', 'Lenis smooth scroll. The page reads well without it, and it adds weight.'],
  ['App shell', 'A sidebar at 1200 px, an icon rail at 768 px, a glass dock on phones.', 'A drawer only. Phone users need Inbox and Chat in one tap.'],
  ['Glass', 'Only on the dock, the top bar and the hero controls, with a solid fallback.', 'Glass on cards. It lowers contrast behind minutes and transcripts.'],
  ['OTP motion', 'Six slots rise in turn while the server checks. Success shows after the server says yes.', 'The four digit demo with a fixed code. It fakes the check.'],
  ['Send motion', 'The send key folds into a plane after the server accepts the question.', 'The demo timeline. It shows sent before the request ends.'],
  ['Landing cards', 'One wide and two narrow notched cards with product views.', 'A row of three equal photo cards.'],
  ['Join button', 'The button stays on. The form checks the link and the consent when you submit, and the error shows under the field.', 'A disabled button until the form is valid. It hides the reason.'],
  ['Proof', 'One sample meeting: what people said beside the minutes, with the same time stamps.', 'Numbers, logos or quotes. MeetScript has no real ones yet, and the factory forbids invented data.'],
];
const panelF = `<table>
          <thead><tr><th>Decision</th><th>Chosen</th><th>Rejected, and why</th></tr></thead>
          <tbody>${dec.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody>
        </table>`;

let page = tpl;
const rep = (a, b) => { if (!page.includes(a)) throw new Error('missing in template: ' + a.slice(0, 60)); page = page.replace(a, () => b); };
rep('<title>{{PRODUCT}} - Design</title>', '<title>MeetScript - Design</title>');
rep(/<link rel="preconnect" href="https:\/\/fonts.googleapis.com">[\s\S]*?(?=<link rel="stylesheet" href="design-viewer.css">)/.exec(page)[0], FONT + '\n');
rep('/* {{Verbatim copy of .spec/design/tokens.css}} */', tokens);
rep(/\/\* \{\{Product CSS\.[\s\S]*?\}\} \*\//.exec(page)[0], css);
rep(/<div class="fx-tag ste-skip">\{\{N\}\} screens, \{\{K\}\} artboards<\/div>/.exec(page)[0], `<div class="fx-tag ste-skip">${screensCount} screens, ${boards.length} artboards</div>`);
rep(/<ds-screens class="ste-skip">[\s\S]*?<\/ds-screens>/.exec(page)[0], `<p class="fx-note"><a href="landing-prototype.html" target="_blank" rel="noopener">Open the full-width landing preview</a></p>\n<ds-screens class="ste-skip">\n${boards.join('')}</ds-screens>`);
rep(/<p>\{\{The visual direction[\s\S]*?<ds-tokens class="ste-skip"><\/ds-tokens>/.exec(page)[0], panelB);
rep(/<pre class="mermaid">\{\{flowchart[\s\S]*?<\/table>/.exec(page)[0], panelC.slice(panelC.indexOf('<table>')));
rep(/<table>\s*<thead><tr><th>Component<\/th>[\s\S]*?<\/table>/.exec(page)[0], panelD);
rep(/<table>\s*<thead><tr><th>Rule<\/th>[\s\S]*?<\/table>/.exec(page)[0], panelE);
rep(/<table>\s*<thead><tr><th>Decision<\/th>[\s\S]*?<\/table>/.exec(page)[0], panelF);
rep('<strong>{{PRODUCT}}: Design</strong>', '<strong>MeetScript: Design</strong>');
rep('<strong>{{product-name}}</strong>', '<strong>meetscript</strong>');
rep('<strong class="ste-skip">{{YYYY-MM-DD}}</strong>', '<strong class="ste-skip">2026-12-09</strong>');
// The working hero scene: three.js and the scene code, bundled locally and inlined (no CDN, no network).
const bundle = fs.readFileSync(new URL('./tw/bundle.js', import.meta.url), 'utf8').replace(/<\/(script)/gi, '<\\/$1');
const THREE_VERSION = JSON.parse(fs.readFileSync(`${(process.env.NODE_PATH || '').split(':')[0]}/three/package.json`, 'utf8')).version;
const sceneTag = `<script id="tw-scene">/* MeetScript hero typewriter: design prototype. Bundles three.js ${THREE_VERSION} (MIT, Copyright 2010-2025 three.js authors). Original geometry; no third-party model. */\n${bundle}</script>`;
const motionBundle = fs.readFileSync(new URL('./motion/landing-motion.bundle.js', import.meta.url), 'utf8').replace(/<\/(script)/gi, '<\\/$1');
const motionTag = `<script id="landing-motion">${motionBundle}</script>`;
rep('<script src="design-viewer.js"></script>', '<style>.ds-prototype:not(.ds-device) .ds-artboard[data-screen="S-1"] { overflow: clip; }</style>\n<script src="design-viewer.js"></script>\n' + motionTag + '\n' + sceneTag);
rep('<script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script>', '');
rep('  if (window.mermaid) mermaid.initialize({ startOnLoad: true, theme: matchMedia(\'(prefers-color-scheme: dark)\').matches ? \'dark\' : \'neutral\' });', '');
fs.writeFileSync(`${REPO}/.lavish/design.html`, page);

// Standalone landing prototype: one file, every asset inlined, opens from disk with no server.
{
  const landingBoard = boards.find((b) => /data-screen="S-1"/.test(b) && /data-state="default"/.test(b));
  const shell = `.proto-root { margin: 0; background: var(--color-bg); }
.proto-root .ds-artboard { container: app / inline-size; position: relative; min-height: 100vh; overflow-x: clip; background: var(--color-bg); color: var(--color-text); font-family: var(--font-body); font-size: var(--text-base); line-height: var(--leading-normal); }
.proto-toast { position: fixed; inset-inline: var(--space-4); inset-block-end: var(--space-4); z-index: 10; max-width: 32rem; margin-inline: auto; padding: var(--space-3) var(--space-4); border-radius: var(--radius-lg); background: var(--color-action); color: var(--color-action-text); font: var(--text-sm) / 1.4 var(--font-body); box-shadow: var(--shadow-lg); }
.proto-toast[hidden] { display: none; }`;
  const protoJs = `(function () {
  var root = document.querySelector('.ds-artboard');
  var toast = document.querySelector('.proto-toast'), timer;
  function note(t) { toast.textContent = t; toast.hidden = false; clearTimeout(timer); timer = setTimeout(function () { toast.hidden = true; }, 3200); }
  function theme(v) { var t = v === 'Dark' ? 'dark' : v === 'Light' ? 'light' : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); root.setAttribute('data-theme', t); document.documentElement.setAttribute('data-theme', t); }
  document.querySelectorAll('.footer .toggle-item').forEach(function (b) {
    b.addEventListener('click', function () { document.querySelectorAll('.footer .toggle-item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); theme(b.textContent.trim()); });
  });
  theme('System');
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-goto]'); if (!a || e.defaultPrevented) return; e.preventDefault();
    if (a.classList.contains('brand')) { window.scrollTo(0, 0); return; }
    note('This is a landing preview. Other screens are in the full design board.');
  });
})();`;
  const html = `<!doctype html>
<html lang="en" data-lavish-annotate="off">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MeetScript — Landing Preview</title>
<meta name="description" content="Scroll through MeetScript's landing design, try the typewriter and explore a sample notebook. No account or backend required.">
<!-- Generated by the Tropos design stage. Fonts: Geist, Geist Mono and Instrument Serif (SIL Open Font License 1.1).
     three.js ${THREE_VERSION} (MIT). Everything is inlined, so this file opens from disk with no network. -->
${FONT}
<style id="design-tokens">${tokens}</style>
<style id="design-css">${css}</style>
<style>${shell}</style>
</head>
<body class="proto-root">
${landingBoard.replace('<section class="ds-artboard"', '<section class="ds-artboard" data-theme="light"')}
<div class="proto-toast" role="status" hidden></div>
<script>${protoJs}</script>
${motionTag}
${sceneTag}
</body>
</html>
`;
  fs.writeFileSync(`${REPO}/.lavish/landing-prototype.html`, html);
  console.log(`landing-prototype.html: ${(html.length / 1024).toFixed(0)} KB`);
}
console.log(`design.html: ${screensCount} screens, ${boards.length} artboards, ${(page.length / 1024).toFixed(0)} KB`);
