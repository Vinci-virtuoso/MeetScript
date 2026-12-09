# Learnings

- 001: npm 10 fails on the pinned peer graph; keep `.npmrc` with `legacy-peer-deps=true`, and `npm audit --omit=dev` needs hono 4.13.24 or newer.
- 001: the D1 and KV ids in `wrangler.jsonc` are locally generated placeholders; create the real resources with wrangler before ticket 011 deploys.
- 001: `scripts/copy-styles.mjs` writes `public/tokens.css` and `public/fonts.css` on predev and prebuild; those copies stay gitignored.
- 002: migrations 0014_agents.sql and 0015_organizer_policies.sql already exist, so ticket 016 reuses them instead of adding new files.
- 002: every product table carries owner_id and its repository takes ownerId first; composite keys are UNIQUE indexes so all repos share one CRUD shape.
- 002: applying TEST_MIGRATIONS again is a no-op after the first run, so db.test.ts proves migrate-twice idempotency from d1_migrations.
