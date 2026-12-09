import { chromium } from '/home/ubuntu/Tropos/spec-factory/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const html = fs.readFileSync('/home/ubuntu/Tropos/MeetScript/.lavish/design.html', 'utf8');
const ids = [...html.matchAll(/data-screen="(S-\d+)" data-name="[^"]*" data-state="([^"]*)"/g)].map((m) => m[1] + ':' + m[2]);
const vps = (process.env.VPS || 'mobile,tablet,desktop').split(',');
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
// load once, then iterate by moving artboards in shot mode is not possible; use shot URLs
for (const id of ids) for (const vp of vps) {
  await pg.goto(`file:///home/ubuntu/Tropos/MeetScript/.lavish/design.html?ds-shot=${id}&ds-vp=${vp}&ds-theme=light`);
  await pg.waitForSelector('html[data-ds-ready]');
  const r = await pg.evaluate(() => {
    const a = document.querySelector('.ds-artboard'); const ar = a.getBoundingClientRect(); const bad = [];
    a.querySelectorAll('*').forEach((n) => { const r = n.getBoundingClientRect(); if (r.width && (r.right > ar.right + 0.5 || r.left < ar.left - 0.5)) { const st = getComputedStyle(n); if (st.visibility !== 'hidden') bad.push((typeof n.className === 'string' ? n.className : n.tagName).slice(0, 30) + ':' + Math.round(r.right - ar.right)); } });
    // text overflow inside elements with overflow hidden is fine; check scrollWidth of artboard
    return { sw: a.scrollWidth, cw: a.clientWidth, bad: [...new Set(bad)].slice(0, 5) };
  });
  if (r.sw > r.cw || r.bad.length) console.log(id, vp, JSON.stringify(r));
}
await b.close(); console.log('sweep done');
