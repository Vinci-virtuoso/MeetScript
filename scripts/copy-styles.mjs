// Copies the canonical style sources into public/ so the pages can load /tokens.css and /fonts.css
// with a plain <link>. The generated files are gitignored and never edited.
import { copyFileSync, mkdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const out = new URL("public/", root);
mkdirSync(out, { recursive: true });
copyFileSync(new URL("src/styles/tokens.css", root), new URL("tokens.css", out));
copyFileSync(new URL("src/styles/font.css", root), new URL("fonts.css", out));
console.log("public/tokens.css and public/fonts.css copied");
