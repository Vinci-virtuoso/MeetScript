---
concerns: [scaffold, db, auth, authz, api, frontend, app-shell, motion, deploy, email]
---
# Platform concerns - MeetScript

The product is an existing web rebuild with a UI (`ui: screens`) and signed-in users, so the complete application is mandatory: `scaffold`, `frontend`, `app-shell`, `motion`, `auth`, `db`, `api`, `authz`, `deploy` and `email`. The owner ruled out billing, pricing, checkout and subscriptions, so `payments` is not selected.

- scaffold: the Astro 7 SSR + Hono Worker skeleton, the request log line, `/healthz` and the one `npm run verify` gate every product ticket builds on.
- db: D1 holds every user-owned row (users, agents, workspaces, meetings, occurrences, transcripts, minutes, actions, grants, recaps, deliveries) with owner-scoped repositories and append-only migrations.
- auth: loginbase email-code sign-in (6 digits, 10 minutes) with the web cookie layer; the Google and GitHub buttons stay hidden because no provider is configured yet.
- authz: `can()` at the route boundary and `owner_id` filters in every repository enforce tenant isolation for the agent, workspace, meeting, inbox and delivery data.
- api: the `/api/*` JSON surface the app islands call, with one error envelope, zod at every write, the OpenAPI registry and the origin check.
- frontend: shadcn components on Tailwind v4 mapped onto the approved design tokens, React islands inside Astro pages, 44 px controls and axe at both widths.
- app-shell: the landing, about, terms, privacy, not-found, home and account pages plus the shared shell, nav, footer, theme switch, SEO head, sitemap and robots.
- motion: the landing conversion page with the poster-first three.js typewriter, GSAP and Lenis reveals, the fixed budgets and the honest return loops.
- deploy: the `preview` and `production` Worker envs, migrations before deploy, secrets from the shell, and the live `/healthz` check.
- email: the Mailysend-first email seam for the sign-in code, the automatic recap and the owner's failure notification, with the Resend fallback and the dev transport.
