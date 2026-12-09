import { chromium } from '/home/ubuntu/Tropos/spec-factory/node_modules/playwright/index.mjs';
const page = 'file:///home/ubuntu/Tropos/MeetScript/.lavish/design.html';
const list = process.argv.slice(2); // items like S-1:default@desktop@light
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
const pg = await ctx.newPage();
for (const it of list) {
  const [shot, vp = 'desktop', theme = 'light'] = it.split('@');
  await pg.goto(`${page}?ds-shot=${shot}&ds-vp=${vp}&ds-theme=${theme}`);
  await pg.waitForSelector('html[data-ds-ready]', { timeout: 30000 });
  const el = await pg.$('.ds-shot-root');
  const out = `/tmp/msdesign/shots/${it.replace(/[:@]/g, '_')}.png`;
  const box = await el.boundingBox();
  const seg = +(process.env.SEG || 1000);
  let k = 0;
  for (let y = 0; y < box.height; y += seg) { await pg.screenshot({ path: out.replace('.png', `_${k++}.png`), fullPage: true, clip: { x: box.x, y: box.y + y, width: box.width, height: Math.min(seg, box.height - y) } }); }
  // overflow check
  const ov = await pg.evaluate(() => { const a = document.querySelector('.ds-artboard'); const w = a.clientWidth; const bad = []; a.querySelectorAll('*').forEach((n) => { const r = n.getBoundingClientRect(); const ar = a.getBoundingClientRect(); if (r.right > ar.right + 1 && r.width > 0 && getComputedStyle(n).position !== 'fixed') bad.push((n.className && n.className.baseVal === undefined ? n.className : n.tagName) + ' ' + Math.round(r.right - ar.right)); }); return [a.scrollWidth, w, bad.slice(0, 6)]; });
  console.log(it, out, JSON.stringify(ov));
}
await b.close();
