// Renders public/og.png (1200 by 630) from the design tokens and src/site.ts with Playwright's
// Chromium. The build script runs it before astro build; the generated file is committed so a
// deploy without a browser still serves the link preview image.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("../", import.meta.url));
const tokens = readFileSync(`${root}src/styles/tokens.css`, "utf8");
const { SITE } = await import(new URL("../src/site.ts", import.meta.url).href);

const fonts = [
  { family: "Instrument Serif", style: "normal", weight: "400", file: "instrument-serif-latin-400.woff2" },
  { family: "Instrument Serif", style: "italic", weight: "400", file: "instrument-serif-latin-400-italic.woff2" },
  { family: "Geist", style: "normal", weight: "100 900", file: "geist-latin.woff2" },
  { family: "Geist Mono", style: "normal", weight: "100 900", file: "geist-mono-latin.woff2" },
]
  .map((font) => {
    const data = readFileSync(`${root}public/fonts/${font.file}`).toString("base64");
    return `@font-face{font-family:"${font.family}";font-style:${font.style};font-weight:${font.weight};font-display:block;src:url(data:font/woff2;base64,${data}) format("woff2")}`;
  })
  .join("\n");

const escape = (value) =>
  String(value).replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char]);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
${tokens}
${fonts}
* { box-sizing: border-box; }
html, body { margin: 0; width: 1200px; height: 630px; }
body { display: grid; place-items: center; padding: 64px; background: var(--color-bg); color: var(--color-text); font-family: var(--font-body); }
.card { width: 100%; height: 100%; display: grid; align-content: space-between; gap: 32px; padding: 56px; border: var(--border-hairline) solid var(--color-border); border-radius: var(--radius-xl); background: var(--color-surface); box-shadow: var(--shadow-lg); }
.brand { display: inline-flex; align-items: center; gap: 14px; }
.mark { display: grid; place-items: center; width: 44px; height: 44px; border-radius: var(--radius-pill); box-shadow: inset 0 0 0 3px var(--color-text); }
.dot { width: 14px; height: 14px; border-radius: var(--radius-pill); background: var(--color-accent); }
.name { font-family: var(--font-display); font-size: 38px; line-height: 1; letter-spacing: var(--tracking-title); }
.eyebrow { margin: 0; font-family: var(--font-mono); font-size: var(--text-caption); letter-spacing: var(--tracking-eyebrow); text-transform: uppercase; color: var(--color-text-muted); }
.copy { display: grid; gap: 20px; max-width: 900px; }
h1 { margin: 0; font-family: var(--font-display); font-weight: var(--weight-regular); font-size: 96px; line-height: var(--leading-display); letter-spacing: var(--tracking-display); }
h1 em { font-style: italic; color: var(--color-accent); }
.desc { margin: 0; max-width: 760px; font-size: var(--text-lead); line-height: var(--leading-relaxed); color: var(--color-text-muted); }
.foot { display: flex; justify-content: space-between; gap: 24px; border-top: var(--border-hairline) solid var(--color-border); padding-top: 20px; font-family: var(--font-mono); font-size: var(--text-meta); letter-spacing: var(--tracking-label); color: var(--color-text-muted); }
</style>
</head>
<body>
<main class="card">
  <div class="brand"><span class="mark"><span class="dot"></span></span><span class="name">${escape(SITE.name)}</span></div>
  <div class="copy">
    <p class="eyebrow">Personal meeting agent for Google Meet</p>
    <h1>Minutes<br /><em>with receipts.</em></h1>
    <p class="desc">${escape(SITE.description)}</p>
  </div>
  <div class="foot"><span>${escape(SITE.origin.replace(/^https?:\/\//, ""))}</span><span>No paid plans</span></div>
</main>
</body>
</html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const png = await page.screenshot({ type: "png" });
  mkdirSync(`${root}public`, { recursive: true });
  writeFileSync(`${root}public/og.png`, png);
  console.log("public/og.png written (1200 by 630)");
} finally {
  await browser.close();
}
