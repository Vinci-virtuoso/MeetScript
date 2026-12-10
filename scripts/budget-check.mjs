#!/usr/bin/env bash
# NFR-8 budget check on the production build: the prerendered landing's JavaScript before the lazy
# three.js chunk is at most 150 KB gzip, and three.js is a separate lazy chunk outside that graph.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

node --input-type=module - <<'NODE'
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const BUDGET = 150 * 1024;
const html = ["dist/client/index.html", "dist/index.html"].find((file) => fs.existsSync(file));
if (!html) {
  console.error("budget-check: dist/client/index.html is missing; run npm run build first");
  process.exit(1);
}
const root = path.dirname(html);
const text = fs.readFileSync(html, "utf8");
const urls = new Set();
for (const match of text.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) urls.add(match[1]);
for (const match of text.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)) urls.add(match[1]);
for (const match of text.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*rel="modulepreload"/g)) urls.add(match[1]);
for (const match of text.matchAll(/\b(?:component-url|renderer-url|before-hydration-url)="([^"]+)"/g)) urls.add(match[1]);
for (const match of text.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
  for (const imported of match[1].matchAll(/(?:^|[^.\w])import\s*(?:[\w*{}\s,]+from\s*)?["']([^"']+\.m?js)["']/g)) urls.add(imported[1]);
}

const seen = new Set();
const queue = [];
const local = (url, from) => {
  if (/^(https?:)?\/\//.test(url)) return null;
  const file = url.startsWith("/") ? path.join(root, url) : path.join(from ? path.dirname(from) : root, url);
  return fs.existsSync(file) ? path.normalize(file) : null;
};
for (const url of urls) {
  const file = local(url, null);
  if (file) queue.push(file);
}

let total = 0;
const threeInGraph = [];
while (queue.length > 0) {
  const file = queue.shift();
  if (seen.has(file)) continue;
  seen.add(file);
  const source = fs.readFileSync(file);
  const body = source.toString("utf8");
  if (body.includes("__THREE__")) threeInGraph.push(path.relative(".", file));
  total += zlib.gzipSync(source, { level: 9 }).length;
  for (const match of body.matchAll(/(?:\bimport|\bexport)\s*(?:[\w*{}\s,$]+?\s*from\s*)?["']([^"']+\.m?js)["']/g)) {
    const next = local(match[1], file);
    if (next && !seen.has(next)) queue.push(next);
  }
}

const lazyThree = [];
const astroDir = path.join(root, "_astro");
if (fs.existsSync(astroDir)) {
  for (const name of fs.readdirSync(astroDir)) {
    if (!name.endsWith(".js")) continue;
    const file = path.join(astroDir, name);
    if (fs.readFileSync(file, "utf8").includes("__THREE__")) lazyThree.push(file);
  }
}

const kb = (bytes) => (bytes / 1024).toFixed(1);
console.log(`budget-check: landing JavaScript before three.js ${kb(total)} KB gzip of ${kb(BUDGET)} KB (${seen.size} files)`);
console.log(`budget-check: three.js lazy chunk(s): ${lazyThree.map((file) => path.relative(".", file)).join(", ") || "none"}`);

let failed = false;
if (total > BUDGET) {
  console.error(`budget-check: the landing loads ${kb(total)} KB gzip, over the ${kb(BUDGET)} KB budget`);
  failed = true;
}
if (threeInGraph.length > 0) {
  console.error(`budget-check: three.js is in the landing static graph: ${threeInGraph.join(", ")}`);
  failed = true;
}
if (lazyThree.length === 0) {
  console.error("budget-check: no separate lazy three.js chunk was found in the build output");
  failed = true;
}
if (failed) process.exit(1);
console.log("budget-check: NFR-8 landing budget and the lazy three.js chunk pass");
NODE
