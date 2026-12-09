// GET /sitemap.xml lists every public PAGES row and nothing else. The document builder lives in
// src/site.ts so the endpoint and its tests share one source.
import type { APIRoute } from "astro";
import { SITE, sitemapXml } from "../site.js";

export const prerender = false;

export const GET: APIRoute = () =>
  new Response(sitemapXml(SITE.origin), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
