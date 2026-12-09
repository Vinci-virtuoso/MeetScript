// Verifies the interactive typewriter hero in headless Chromium with WebGL (SwiftShader).
// Writes evidence to .spec/design/evidence/typewriter/ and report.json there.
import { chromium } from '/home/ubuntu/Tropos/spec-factory/node_modules/playwright/index.mjs';
import { serve } from './srv.mjs';
import fs from 'node:fs';

const OUT = '/home/ubuntu/Tropos/MeetScript/.spec/design/evidence/typewriter';
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'];
const { srv, url } = serve();
const browser = await chromium.launch({ args: GL });
const results = []; const errors = [];
const check = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const HELPERS = () => {
  window.__countAudio = 0;
  const A = window.AudioContext; if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); window.__countAudio++; } };
  window.__snap = (key) => {
    const st = document.querySelector('.tw-stage'); const c = st.querySelector('.tw-canvas'); if (!c) return null;
    st.__tw.renderNow();
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 8) n++;
    window.__snaps = window.__snaps || {}; window.__snaps[key] = px;
    return { w, h, drawn: n, ratio: +(n / (w * h)).toFixed(3) };
  };
  window.__diff = (a, b) => { const A = window.__snaps[a], B = window.__snaps[b]; let d = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) d++; return d; };
};

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 820 }, reducedMotion: opts.reduced ? 'reduce' : 'no-preference', colorScheme: opts.dark ? 'dark' : 'light', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${opts.label}: pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${opts.label}: console ${m.text()}`); });
  await page.addInitScript(HELPERS);
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto(url(opts.file || 'landing-prototype.html'), { waitUntil: 'load' });
  return { ctx, page };
}
const state = (page) => page.evaluate(() => { const s = document.querySelector('.tw-stage'); return { st: s.dataset.twState, loop: s.dataset.twLoop, frames: +(s.dataset.twFrames || 0), api: s.__tw ? s.__tw.state() : null }; });
const shot = async (page, sel, path) => { const b = await page.locator(sel).boundingBox(); await page.screenshot({ path, clip: { x: Math.max(0, b.x), y: Math.max(0, b.y), width: b.width, height: b.height }, timeout: 60000 }); };
const idle = async (page) => { await page.evaluate(() => { const s = document.querySelector('.tw-stage'); s.__tw && s.__tw.stopSample(); }); await wait(900); };

// ---------- 1. desktop, live scene
{
  const { ctx, page } = await open({ label: 'desktop' });
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'live', null, { timeout: 60000 });
  let s = await state(page);
  check('scene goes live after the poster (canvas faded in)', s.st === 'live', s.st);
  const posterOpacity = await page.evaluate(() => getComputedStyle(document.querySelector('.hero-poster')).opacity);
  check('the poster stays in the DOM under the live canvas', await page.locator('.hero-poster').count() === 1, { posterOpacity });
  await wait(2500);
  const s2 = await state(page);
  check('the sample types on its own (autoplay, local sample)', s2.api.text.length > 0 && s2.api.playing, { chars: s2.api.text.length, playing: s2.api.playing });
  check('sound is off by default and no audio context exists', s2.api.sound === false && (await page.evaluate(() => window.__countAudio)) === 0);
  // pause
  await page.click('[data-tw-action="sample"]');
  const n1 = (await state(page)).api.text.length; await wait(1200); const n2 = (await state(page)).api.text.length;
  check('Pause stops the sample typing', n1 === n2, { n1, n2 });
  check('the Pause button turns into Play', (await page.locator('[data-tw-action="sample"] [data-tw-text]').textContent()).trim() === 'Play');
  await wait(600);
  const snapA = await page.evaluate(() => window.__snap('a'));
  check('the canvas draws non-empty output', snapA && snapA.ratio > 0.15, snapA);
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/desktop-01-paused.png` });

  // keyboard is not hijacked before opt-in
  const before = (await state(page)).api.text;
  await page.locator('body').click({ position: { x: 5, y: 400 } });
  await page.keyboard.type('zz');
  check('keys typed outside the sheet do not reach the typewriter', (await state(page)).api.text === before);

  // focus on a physical control shows its function on the machine
  await page.focus('[data-tw-action="return"]');
  await wait(400);
  const lab = await page.evaluate(() => { const l = document.querySelector('.tw-label'); return { hidden: l.hidden, text: l.textContent, hover: document.querySelector('.tw-stage').dataset.twHover }; });
  check('focus on Carriage return shows its label on the lever', !lab.hidden && /Carriage return/.test(lab.text) && lab.hover === 'return', lab);
  check('the focused control has a visible focus ring', await page.evaluate(() => { const b = document.querySelector('[data-tw-action="return"]'); const cs = getComputedStyle(b); return b.matches(':focus-visible') && cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2; }));
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/desktop-02-focus-carriage-return.png` });

  // opt in, type, key travel, paper text
  await page.click('[data-tw-action="type"]');
  check('Type moves focus into the sheet (opt-in)', await page.evaluate(() => document.activeElement.id === 'tw-input' && document.querySelector('.tw-stage').classList.contains('is-typing')));
  const col0 = (await state(page)).api;
  await page.keyboard.down('h');
  const pressed = await page.evaluate(() => { const s = document.querySelector('.tw-stage'); s.__tw.renderNow(); return s.__tw.state().keyY.H; });
  await page.keyboard.up('h'); await wait(700);
  const rest = await page.evaluate(() => document.querySelector('.tw-stage').__tw.state().keyY.H);
  check('a key press moves the key down, then it returns', pressed < rest, { pressed, rest });
  await page.keyboard.type('ello Maya');
  await wait(700);
  const typed = (await state(page)).api;
  check('typing adds the text to the paper', typed.text.endsWith('hello Maya'), typed.text.slice(-24));
  check('the carriage moves one column per character', typed.carriageX < col0.carriageX && typed.col === col0.col + 10, { before: col0.carriageX, after: typed.carriageX, col: typed.col });
  await page.evaluate(() => window.__snap('b'));
  const dTyped = await page.evaluate(() => window.__diff('a', 'b'));
  check('frames differ after typing', dTyped > 200, { changedPixels: dTyped });
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/desktop-03-typing.png` });

  // Enter returns the carriage and feeds the paper up: measured moments
  const t0 = (await state(page)).api;
  await page.evaluate(() => window.__snap('c0'));
  await page.keyboard.press('Enter');
  const samples = [];
  for (const ms of [40, 120, 240, 600]) { await wait(ms - (samples.length ? [40, 120, 240, 600][samples.length - 1] : 0)); samples.push(await page.evaluate((k) => { const s = document.querySelector('.tw-stage').__tw; window.__snap(k); const x = s.state(); return { carriageX: +x.carriageX.toFixed(3), paperBottom: +x.paperBottom.toFixed(3), line: x.line }; }, 'c' + ms)); }
  const t1 = (await state(page)).api;
  check('Enter returns the carriage to column 1', t1.col === 0 && t1.carriageX > t0.carriageX, { before: t0.carriageX, after: t1.carriageX });
  check('Enter feeds the paper up one line', t1.line === t0.line + 1 && t1.paperBottom > t0.paperBottom, { lineBefore: t0.line, lineAfter: t1.line, paperBefore: t0.paperBottom, paperAfter: t1.paperBottom });
  const dRet = await page.evaluate(() => [window.__diff('c0', 'c120'), window.__diff('c120', 'c600')]);
  check('frames differ at measured moments of the carriage return', dRet[0] > 50 && dRet[1] > 50, { samples, changedPixels_0_120ms: dRet[0], changedPixels_120_600ms: dRet[1] });

  // paper rises as lines accumulate
  const p0 = (await state(page)).api.paperBottom;
  await page.keyboard.type('Second line\nThird line\n');
  await wait(900);
  const p1 = (await state(page)).api.paperBottom;
  check('the paper rises as lines accumulate', p1 > p0, { before: p0, after: p1 });

  // Escape leaves the sheet; keys stop reaching the typewriter
  await page.keyboard.press('Escape');
  const t2 = (await state(page)).api.text; await page.keyboard.type('qq');
  check('Escape leaves the sheet, focus returns to Type, and typing stops reaching it', (await state(page)).api.text === t2 && await page.evaluate(() => document.activeElement.dataset.twAction === 'type'));

  // hover over the lever on the canvas, then click it
  const pt = (a) => page.evaluate((a) => document.querySelector('.tw-stage').__tw.partPoint(a), a);
  const near = async (a, want) => { const p = await pt(a); for (const [dx, dy] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [6, 0], [-6, 0], [0, 6], [0, -6], [6, 6], [-6, -6]]) { await page.mouse.move(p.x + dx, p.y + dy); await wait(60); if ((await page.evaluate(() => document.querySelector('.tw-stage').dataset.twHover)) === want) return { x: p.x + dx, y: p.y + dy }; } return null; };
  const hit = await near('return', 'return');
  const hoverLab = await page.evaluate(() => ({ hidden: document.querySelector('.tw-label').hidden, text: document.querySelector('.tw-label').textContent, cursor: document.querySelector('.tw-canvas').style.cursor }));
  check('hover on the lever shows "Carriage return" and a pointer cursor', hit && !hoverLab.hidden && /Carriage return/.test(hoverLab.text) && hoverLab.cursor === 'pointer', { at: hit, ...hoverLab });
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/desktop-04-hover-lever.png` });
  if (hit) {
    await wait(1500); const hit2 = (await near('return', 'return')) || hit;
    const l0 = (await state(page)).api.line; await page.mouse.click(hit2.x, hit2.y); await wait(800);
    check('clicking the lever returns the carriage', (await state(page)).api.line === l0 + 1, { before: l0, after: (await state(page)).api.line });
  }
  const knob = await near('feed', 'feed');
  const knobLab = await page.evaluate(() => document.querySelector('.tw-label').textContent);
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/desktop-05-hover-knob.png` });
  if (knob) { const s0 = (await state(page)).api; await page.mouse.click(knob.x, knob.y); await wait(800); const s1 = (await state(page)).api; check('hover on the platen knob names it; a click feeds one line and keeps the column', /Platen knob/.test(knobLab) && s1.line === s0.line + 1 && s1.col === s0.col, { label: knobLab, before: [s0.line, s0.col], after: [s1.line, s1.col] }); }
  else check('the platen knob can be found under the pointer', false);
  const spool = await near('ink', 'ink');
  if (spool) { const i0 = (await state(page)).api.ink; await page.mouse.click(spool.x, spool.y); await wait(300); check('clicking the ribbon spool switches the ink', (await state(page)).api.ink !== i0); await page.mouse.click(spool.x, spool.y); }
  else check('the ribbon spool can be found under the pointer', false);
  const c = await page.evaluate(() => { const r = document.querySelector('.tw-canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });

  // pointer gives depth: tilt follows the pointer
  await page.mouse.move(c.x + c.w * 0.95, c.y + c.h * 0.5); await wait(2500);
  const tiltR = (await state(page)).api.tilt;
  await page.mouse.move(c.x + c.w * 0.05, c.y + c.h * 0.5); await wait(2500);
  const tiltL = (await state(page)).api.tilt;
  check('the machine tilts toward the pointer, at most 4 degrees', tiltR.x > 0.01 && tiltL.x < -0.01 && Math.abs(tiltR.x) <= 0.0699 && Math.abs(tiltL.x) <= 0.0699, { right: tiltR, left: tiltL });

  // ink control and buttons
  await page.focus('[data-tw-ink="type"]'); await page.keyboard.press('ArrowRight');
  check('the ink ToggleGroup moves and selects with the arrow keys', (await state(page)).api.ink === 'cite' && await page.evaluate(() => document.activeElement.dataset.twInk === 'cite' && document.activeElement.tabIndex === 0 && document.querySelector('[data-tw-ink="type"]').tabIndex === -1));
  await page.keyboard.press('ArrowLeft'); await page.click('[data-tw-ink="cite"]');
  check('the ink control switches to vermilion', (await state(page)).api.ink === 'cite' && (await page.getAttribute('[data-tw-ink="cite"]', 'aria-pressed')) === 'true');
  const sheet0 = (await state(page)).api.sheet; await page.click('[data-tw-action="sheet"]'); await wait(600);
  check('New sheet clears the paper and counts the sheet', (await state(page)).api.sheet === sheet0 + 1 && (await state(page)).api.text === '');
  await page.click('[data-tw-action="type"]'); await page.keyboard.type('Vermilion ink.'); await page.keyboard.press('Escape');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }).catch(() => null), page.click('[data-tw-action="download"]')]);
  check('Download saves the sheet as a text file', dl && /meetscript-sheet-\d{3}\.txt/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());
  await page.click('[data-tw-action="sound"]');
  check('Sound turns on only after the visitor presses it', (await state(page)).api.sound === true && (await page.getAttribute('[data-tw-action="sound"]', 'aria-pressed')) === 'true');
  await page.click('[data-tw-action="sound"]');
  await wait(200);
  const live = await page.evaluate(() => document.querySelector('[data-tw="status"]').textContent);
  check('control changes are announced in a polite status region', /Sound off/.test(live), live);

  // off-screen and hidden tab stop the loop
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, document.body.scrollHeight); });
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twLoop === 'off', null, { timeout: 8000 }).catch(() => {});
  const off1 = await state(page); await wait(800); const off2 = await state(page);
  check('the render loop stops off-screen', off1.loop === 'off' && off1.frames === off2.frames, { loop: off1.loop, frames: [off1.frames, off2.frames] });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twLoop === 'on', null, { timeout: 8000 }).catch(() => {});
  const back = await state(page); check('the loop resumes in view', back.loop === 'on', { scrollY: await page.evaluate(() => scrollY), visible: back.api.visible, pageVisible: back.api.pageVisible, hidden: await page.evaluate(() => document.hidden) });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  check('the render loop stops in a hidden tab', (await state(page)).loop === 'off');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });

  // no horizontal overflow
  check('no horizontal overflow at 1280 px', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await idle(page);
  await page.screenshot({ path: `${OUT}/desktop-06-page.png` });

  // cleanup
  const mem = await page.evaluate(async () => { const s = document.querySelector('.tw-stage'); const r = s.__tw._three.renderer; const before = { ...r.info.memory }; s.__tw.destroy(); await new Promise((f) => setTimeout(f, 600)); return { before, after: { ...r.info.memory }, canvas: !!s.querySelector('.tw-canvas'), state: s.dataset.twState, posterOpacity: getComputedStyle(s.querySelector('.hero-poster')).opacity }; });
  check('destroy disposes every geometry and texture and removes the canvas', mem.after.geometries === 0 && mem.after.textures === 0 && !mem.canvas && mem.posterOpacity === '1', mem);
  await ctx.close();
}

// ---------- 2. frame sequence of the sample typing (evidence)
{
  const { ctx, page } = await open({ label: 'sequence' });
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'live', null, { timeout: 60000 });
  await page.evaluate(() => { const s = document.querySelector('.tw-stage').__tw; s.stopSample(); s.newSheet(); });
  const lines = ['Design crit: onboarding v3', 'Keep Stop at the top. 03:24', 'Owner: Priya Raman'];
  let i = 0; const seq = [];
  for (const L of lines) {
    for (const part of [L.slice(0, Math.ceil(L.length / 2)), L.slice(Math.ceil(L.length / 2)) + '\n']) {
      await page.evaluate((t) => document.querySelector('.tw-stage').__tw.typeText(t), part);
      await wait(700);
      const st = (await state(page)).api; seq.push({ frame: ++i, line: st.line, col: st.col, carriageX: +st.carriageX.toFixed(3), paperBottom: +st.paperBottom.toFixed(3) });
      await page.locator('.tw-frame').screenshot({ path: `${OUT}/sequence-${String(i).padStart(2, '0')}.png` });
    }
  }
  check('evidence sequence: each step changes the carriage or the paper', seq.every((f, k) => k === 0 || f.carriageX !== seq[k - 1].carriageX || f.paperBottom !== seq[k - 1].paperBottom), seq);
  await ctx.close();
}

// ---------- 3. mobile 390, light and dark
for (const dark of [false, true]) {
  const { ctx, page } = await open({ label: dark ? 'mobile-dark' : 'mobile', viewport: { width: 390, height: 844 }, dark });
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'live', null, { timeout: 60000 }).catch(() => {});
  await page.locator('.tw-stage').scrollIntoViewIfNeeded(); await wait(1500);
  check(`mobile${dark ? ' dark' : ''}: scene live`, (await state(page)).st === 'live');
  check(`mobile${dark ? ' dark' : ''}: no horizontal overflow at 390 px`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await page.evaluate(() => document.documentElement.scrollWidth));
  const small = await page.evaluate(() => [...document.querySelectorAll('.tw-controls button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
  check(`mobile${dark ? ' dark' : ''}: every typewriter control is at least 44 by 44 px`, small.length === 0, small);
  if (!dark) {
    // tap the paper to type: the field takes focus so a phone keyboard opens
    const p = await page.evaluate(() => document.querySelector('.tw-stage').__tw.partPoint('focus'));
    await page.mouse.click(p.x, p.y);
    const ok = await page.evaluate(() => document.activeElement.id === 'tw-input');
    check('mobile: tapping the paper opens typing (the field takes focus)', ok);
    await page.keyboard.type('Tap and type');
    check('mobile: text typed after the tap reaches the paper', (await state(page)).api.text.endsWith('Tap and type'));
    await page.keyboard.press('Escape');
  }
  await idle(page);
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/mobile-${dark ? 'dark' : 'light'}.png` });
  await page.screenshot({ path: `${OUT}/mobile-${dark ? 'dark' : 'light'}-hero.png` });
  await ctx.close();
}
// tablet 768
{
  const { ctx, page } = await open({ label: 'tablet', viewport: { width: 768, height: 1024 } });
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'live', null, { timeout: 60000 });
  check('tablet: no horizontal overflow at 768 px', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await idle(page); await page.screenshot({ path: `${OUT}/tablet-light.png`, fullPage: false });
  await ctx.close();
}
// desktop dark
{
  const { ctx, page } = await open({ label: 'desktop-dark', dark: true });
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'live', null, { timeout: 60000 });
  await wait(3000); await idle(page);
  await page.screenshot({ path: `${OUT}/desktop-dark.png` });
  check('desktop dark: scene live and repainted from dark tokens', await page.evaluate(() => getComputedStyle(document.querySelector('.tw-stage')).getPropertyValue('--color-scene-body').trim() === '#b4472f'));
  await ctx.close();
}

// ---------- 4. no WebGL
{
  const { ctx, page } = await open({ label: 'nowebgl', init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; } });
  await wait(2500);
  const s = await state(page);
  const vis = await page.evaluate(() => ({ canvas: !!document.querySelector('.tw-canvas'), poster: getComputedStyle(document.querySelector('.hero-poster')).opacity, note: getComputedStyle(document.querySelector('.tw-note-nowebgl')).display, controls: getComputedStyle(document.querySelector('.tw-controls')).display }));
  check('no WebGL: the poster stays, a note explains, controls hide', s.st === 'nowebgl' && !vis.canvas && vis.poster === '1' && vis.note !== 'none' && vis.controls === 'none', { state: s.st, ...vis });
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/fallback-no-webgl.png` });
  await ctx.close();
}

// ---------- 5. reduced motion
{
  const { ctx, page } = await open({ label: 'reduced', reduced: true });
  await wait(2500);
  const s = await state(page);
  const vis = await page.evaluate(() => ({ canvas: !!document.querySelector('.tw-canvas'), note: getComputedStyle(document.querySelector('.tw-note-reduced')).display }));
  check('reduced motion: poster only, no canvas, no autoplay', s.st === 'reduced' && !vis.canvas && vis.note !== 'none', { state: s.st, ...vis });
  await page.locator('.tw-stage').screenshot({ path: `${OUT}/fallback-reduced-motion.png` });
  await page.click('[data-tw-action="start"]');
  await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'live', null, { timeout: 60000 });
  await wait(1500);
  const r = (await state(page)).api;
  check('reduced motion: Start the typewriter opts in, with no autoplay and no tilt', !r.playing && r.text === '' && r.tilt.x === 0);
  await page.evaluate(() => document.querySelector('.tw-stage').__tw.typeText('No motion'));
  check('reduced motion: typing still works, moves happen at once', (await state(page)).api.text === 'No motion');
  await ctx.close();
}

// ---------- 6. the scene inside design.html (the review viewer)
{
  const { ctx, page } = await open({ label: 'viewer', file: 'design.html?ds-shot=S-1:default&ds-vp=desktop&ds-theme=light' });
  await wait(2500);
  check('design.html reference shot keeps the still poster (repeatable shots)', (await state(page)).st === 'poster');
  await ctx.close();
  const v = await open({ label: 'viewer-board', file: 'design.html' });
  await v.page.evaluate(() => { localStorage.setItem('ds-view', 'prototype'); localStorage.setItem('ds-vp', 'desktop'); });
  await v.page.reload({ waitUntil: 'load' });
  await v.page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'live', null, { timeout: 60000 });
  check('design.html prototype view: the landing artboard runs the live scene', (await state(v.page)).st === 'live');
  // typing in the viewer does not hijack the viewer's own controls
  await v.page.evaluate(() => document.querySelector('.tw-stage').__tw.stopSample());
  const before = (await state(v.page)).api.text;
  await v.page.keyboard.type('abc');
  check('design.html: keys pressed in the viewer do not reach the scene without opt-in', (await state(v.page)).api.text === before);
  await idle(v.page);
  await v.page.screenshot({ path: `${OUT}/viewer-prototype.png` });
  await v.ctx.close();
}

check('no page errors or console errors in any run', errors.length === 0, errors);
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify({ date: new Date().toISOString(), chromium: browser.version(), flags: GL, results, errors }, null, 2));
await browser.close(); srv.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
