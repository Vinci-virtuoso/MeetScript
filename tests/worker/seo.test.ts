// The shell's crawlable surface: the sitemap lists exactly the public PAGES rows, robots.txt names
// the sitemap and closes the private paths, and an unknown API path keeps the JSON error envelope.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../src/server/app.js";
import { PAGES, ROBOTS, SITE, sitemapXml } from "../../src/site.js";

const ORIGIN = "http://127.0.0.1:8787";

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const request = new Request(`${ORIGIN}${path}`, init);
  const response = await worker.fetch(request, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the sitemap", () => {
  it("lists every public PAGES row once and no private route", () => {
    const xml = sitemapXml(SITE.origin);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
    const expected = PAGES.filter((page) => page.sitemap).map((page) => `${SITE.origin}${page.path}`);
    expect(locs).toEqual(expected);
    expect(locs.length).toBeGreaterThan(0);
    for (const page of PAGES.filter((row) => !row.sitemap)) {
      expect(locs).not.toContain(`${SITE.origin}${page.path}`);
    }
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  });
});

describe("robots.txt", () => {
  it("names the sitemap and disallows the private paths", () => {
    expect(ROBOTS).toContain(`Sitemap: ${SITE.origin}/sitemap.xml`);
    for (const path of ["/app", "/account", "/api", "/auth"]) {
      expect(ROBOTS).toContain(`Disallow: ${path}`);
    }
    expect(ROBOTS).toContain("User-agent: *");
  });
});

describe("unknown paths", () => {
  it("answers an unknown API path with the JSON not_found envelope", async () => {
    const response = await call("/api/no-such-route");
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    const body = (await response.json()) as { error: string; message: string };
    expect(Object.keys(body).slice(0, 2)).toEqual(["error", "message"]);
    expect(body.error).toBe("not_found");
    expect(body.message.length).toBeGreaterThan(0);
  });
});
