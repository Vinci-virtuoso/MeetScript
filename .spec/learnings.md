# Learnings

- 001: npm 10 fails on the pinned peer graph; keep `.npmrc` with `legacy-peer-deps=true`, and `npm audit --omit=dev` needs hono 4.13.24 or newer.
- 001: the D1 and KV ids in `wrangler.jsonc` are locally generated placeholders; create the real resources with wrangler before ticket 011 deploys.
- 001: `scripts/copy-styles.mjs` writes `public/tokens.css` and `public/fonts.css` on predev and prebuild; those copies stay gitignored.
