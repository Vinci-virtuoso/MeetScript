import { createExecutionContext, env } from "cloudflare:test";
import { expect, it, vi } from "vitest";
// @ts-expect-error Resolved to the freshly built Wrangler main by vitest.config.ts.
import worker from "virtual:test-built-worker";

it("exports the three Worker event handlers from the deployment entry", async () => {
  for (const name of ["fetch", "scheduled", "email"]) expect(typeof worker[name], name).toBe("function");
  const waitUntil = vi.fn();
  worker.scheduled({ scheduledTime: 0 }, env, { waitUntil });
  expect(waitUntil).toHaveBeenCalledOnce();
  await waitUntil.mock.calls[0]![0];
});

it("keeps both the API and Astro SSR request pipelines", async () => {
  // Neither path has a static asset. Let the adapter fall through to the request pipeline.
  const bindings = { ...env, ASSETS: { fetch: () => Response.json(null, { status: 404 }) } };
  const fetchPath = (path: string) => worker.fetch(new Request(`http://localhost${path}`), bindings, createExecutionContext());
  const health = await fetchPath("/api/health");
  expect(await health.json()).toMatchObject({ status: "ok" });
  const page = await fetchPath("/sign-in");
  expect(page.status).toBe(200);
  expect(await page.text()).toContain("Sign in");
});
