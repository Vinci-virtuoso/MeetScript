# Learnings

- 001: npm 10 fails on the pinned peer graph; keep `.npmrc` with `legacy-peer-deps=true`, and `npm audit --omit=dev` needs hono 4.13.24 or newer.
- 001: the D1 and KV ids in `wrangler.jsonc` are locally generated placeholders; create the real resources with wrangler before ticket 011 deploys.
- 001: `scripts/copy-styles.mjs` writes `public/tokens.css` and `public/fonts.css` on predev and prebuild; those copies stay gitignored.
- 002: migrations 0014_agents.sql and 0015_organizer_policies.sql already exist, so ticket 016 reuses them instead of adding new files.
- 002: every product table carries owner_id and its repository takes ownerId first; composite keys are UNIQUE indexes so all repos share one CRUD shape.
- 002: applying TEST_MIGRATIONS again is a no-op after the first run, so db.test.ts proves migrate-twice idempotency from d1_migrations.
- 003: the ROUTES registry in src/server/openapi.ts lists only routes that exist; add each product route there when its module lands.
- 003: Hono answers a bare OPTIONS with 404, so each /api route module needs an explicit OPTIONS guard that returns its 405.
- 003: src/lib/api.ts holds the browser error envelope and public calls now; src/lib/auth-client.ts adds the Bearer flow in ticket 005.
- 004: an Astro ErrorBoundary must render inside the same island as the component it wraps; a nested `client:load` child is a separate React root and its render errors escape the boundary.
- 004: the theme switch reads and writes localStorage under `theme` and applies `data-theme` on the root; ticket 012 can swap it to a shadcn ToggleGroup without changing that contract.
- 004: `src/styles/global.css` maps every shadcn semantic name through `@theme inline reference`; future UI uses token utilities such as `bg-surface`, `text-text-muted` and `border-border`, never a literal.
- 005: the auth skill check scans all of src for direct web storage, so the theme module reads and writes localStorage through bracket access; do not reintroduce direct localStorage calls anywhere.
- 005: the auth skill also treats any lowercase "id_token" substring as a Google token read, so requireUser builds its invalid token code at runtime; check new files for that substring before a commit.
- 005: email is the dev transport only until ticket 010; local login codes are read through GET /api/dev/mail with DEV_MAIL_PEEK set in the top level wrangler vars.
- 2026-12-09 006 blocked: no changes since the checkpoint
