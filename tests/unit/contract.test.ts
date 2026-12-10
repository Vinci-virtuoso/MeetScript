// The frozen API contract: GET /api/openapi.json must list every route of architecture section 3,
// with its request schema on a write and its response schema on a read. This is the one list the
// product freezes; a route added without a ROUTES entry fails here before it ships.
import { describe, expect, it } from "vitest";
import { buildOpenApi } from "../../src/server/openapi.js";

type Operation = {
  requestBody?: { content?: Record<string, { schema?: unknown }> };
  responses?: Record<string, { description?: string; content?: Record<string, { schema?: unknown }> }>;
  security?: unknown;
};

interface RequiredRoute {
  method: "get" | "post" | "patch" | "delete";
  path: string;
  request?: boolean;
  response: number;
  body?: boolean;
}

// Architecture section 3, the platform routes (the static sitemap, robots and og.png are assets,
// not JSON API routes) and then the frozen product routes.
const REQUIRED: RequiredRoute[] = [
  { method: "post", path: "/auth/web/code/send", request: true, response: 200, body: true },
  { method: "post", path: "/auth/web/code/verify", request: true, response: 200, body: true },
  { method: "post", path: "/auth/web/refresh", response: 200, body: true },
  { method: "post", path: "/auth/web/logout", response: 204 },
  { method: "post", path: "/auth/web/logout-all", response: 204 },
  { method: "get", path: "/auth/web/github/start", response: 302 },
  { method: "get", path: "/auth/web/github/done", response: 302 },
  { method: "get", path: "/auth/web/google/start", response: 302 },
  { method: "get", path: "/auth/web/google/done", response: 302 },
  { method: "get", path: "/api/me", response: 200, body: true },
  { method: "get", path: "/api/me/sessions", response: 200, body: true },
  { method: "post", path: "/api/client-errors", request: true, response: 204 },
  { method: "get", path: "/api/openapi.json", response: 200, body: true },
  { method: "get", path: "/healthz", response: 200, body: true },
  { method: "get", path: "/api/agent", response: 200, body: true },
  { method: "patch", path: "/api/agent", request: true, response: 200, body: true },
  { method: "post", path: "/api/onboarding", request: true, response: 201, body: true },
  { method: "get", path: "/api/home", response: 200, body: true },
  { method: "get", path: "/api/meetings", response: 200, body: true },
  { method: "post", path: "/api/meetings", request: true, response: 201, body: true },
  { method: "get", path: "/api/meetings/{id}", response: 200, body: true },
  { method: "get", path: "/api/meetings/{id}/transcript", response: 200, body: true },
  { method: "get", path: "/api/meetings/{id}/recaps", response: 200, body: true },
  { method: "post", path: "/api/meetings/{id}/recaps", request: true, response: 200, body: true },
  { method: "get", path: "/api/actions", response: 200, body: true },
  { method: "patch", path: "/api/actions/{id}", request: true, response: 200, body: true },
  { method: "get", path: "/api/chat/conversations", response: 200, body: true },
  { method: "post", path: "/api/chat/conversations", request: true, response: 201, body: true },
  { method: "post", path: "/api/chat", request: true, response: 200, body: true },
  { method: "get", path: "/api/inbox", response: 200, body: true },
  { method: "post", path: "/api/inbox/{id}/approve", request: true, response: 200, body: true },
  { method: "get", path: "/api/scheduled", response: 200, body: true },
  { method: "post", path: "/api/scheduled/{id}/cancel", request: true, response: 204 },
  { method: "get", path: "/api/delivery", response: 200, body: true },
  { method: "patch", path: "/api/delivery", request: true, response: 200, body: true },
  { method: "get", path: "/api/workspaces", response: 200, body: true },
  { method: "patch", path: "/api/workspaces", request: true, response: 200, body: true },
  { method: "get", path: "/api/workspaces/members", response: 200, body: true },
  { method: "post", path: "/api/workspaces/members", request: true, response: 200, body: true },
  { method: "get", path: "/api/workspaces/privacy", response: 200, body: true },
  { method: "patch", path: "/api/workspaces/privacy", request: true, response: 200, body: true },
  { method: "post", path: "/api/workspaces/delete", request: true, response: 202, body: true },
  { method: "get", path: "/api/usage", response: 200, body: true },
  { method: "get", path: "/api/guest/meetings/{id}", response: 200, body: true },
  { method: "patch", path: "/api/agent/prefs", request: true, response: 200, body: true },
];

describe("the frozen API contract", () => {
  const doc = buildOpenApi("0.2.0", "https://meetscript.divineweb.co") as {
    openapi: string;
    info: { title: string };
    paths: Record<string, Record<string, Operation>>;
    components: { schemas: Record<string, unknown> };
  };

  it("is an OpenAPI 3.0 document for MeetScript", () => {
    expect(doc.openapi).toBe("3.0.3");
    expect(doc.info.title).toBe("MeetScript API");
    expect(doc.components.schemas.Error).toBeDefined();
  });

  for (const route of REQUIRED) {
    it(`lists ${route.method.toUpperCase()} ${route.path} with its schemas`, () => {
      const operation = doc.paths[route.path]?.[route.method];
      expect(operation, `${route.method.toUpperCase()} ${route.path} is missing from ROUTES`).toBeDefined();

      if (route.request) {
        const schema = operation?.requestBody?.content?.["application/json"]?.schema;
        expect(schema, `${route.method.toUpperCase()} ${route.path} has no request schema`).toBeDefined();
      }

      const response = operation?.responses?.[String(route.response)];
      expect(response, `${route.method.toUpperCase()} ${route.path} has no ${route.response} response`).toBeDefined();
      if (route.body) {
        const schema = response?.content?.["application/json"]?.schema;
        expect(schema, `${route.method.toUpperCase()} ${route.path} has no ${route.response} response schema`).toBeDefined();
      } else {
        expect(response?.description).toBeTruthy();
      }
    });
  }
});
