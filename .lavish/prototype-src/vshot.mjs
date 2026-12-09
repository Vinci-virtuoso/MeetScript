// usage: node vshot.mjs <path under .lavish> <out.png> [w] [h]; env WAIT ms, INIT js, THEME
import { chromium } from '/home/ubuntu/Tropos/spec-factory/node_modules/playwright/index.mjs';
import { serve } from './srv.mjs';
export const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.GLX ? process.env.GLX.split(' ') : ['--disable-gpu-vsync'])];
const { srv, url } = serve();
const [,, u, out, w = 1280, h = 800] = process.argv;
const b = await chromium.launch({ args: GL });
const pg = await b.newPage({ viewport: { width: +w, height: +h }, colorScheme: process.env.THEME || 'light' });
pg.on('pageerror', e => console.log('pageerror', e.message));
pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.type(), m.text()); });
if (process.env.INIT) await pg.addInitScript(process.env.INIT);
await pg.goto(url(u), { waitUntil: 'load' });
await pg.waitForTimeout(+(process.env.WAIT || 1500));
if (process.env.EVAL) console.log(await pg.evaluate(process.env.EVAL));
await pg.screenshot({ path: out });
await b.close(); srv.close();
