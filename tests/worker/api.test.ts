// The API shell: the one error envelope, parseBody with zod, the CORS allowlist and origin check,
// POST /api/client-errors, and GET /api/openapi.json built from the ROUTES registry.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createAgent, findAgentByUserId, findOrCreateUser } from "../../src/db/index.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";

interface CallOptions {
  bindings?: Record<string, unknown>;
  /** null sends no Origin header. */
  origin?: string | null;
  /** Set the Origin even on a GET. */
  forceOrigin?: boolean;
}

async function call(path: string, init: RequestInit = {}, options: CallOptions = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  const method = init.method ?? "GET";
  const stateChanging = !["GET", "HEAD", "OPTIONS"].includes(method);
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  if (origin && (stateChanging || options.forceOrigin) && !headers.has("Origin")) headers.set("Origin", origin);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const request = new Request(`${ORIGIN}${path}`, { ...init, method, headers });
  const response = await worker.fetch(request, { ...env, ...options.bindings } as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const json = async <T>(response: Response) => (await response.json()) as T;

function expectEnvelope(body: Record<string, unknown>, code: string): void {
  expect(Object.keys(body).slice(0, 2)).toEqual(["error", "message"]);
  expect(body.error).toBe(code);
  expect(typeof body.message).toBe("string");
  expect((body.message as string).length).toBeGreaterThan(0);
}

let warnSpy: MockInstance<typeof console.warn>;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the one error envelope", () => {
  it("answers an unknown API path with 404 not_found and a message", async () => {
    const response = await call("/api/nothing");
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expectEnvelope(await json<Record<string, unknown>>(response), "not_found");
  });

  it("answers a wrong method with 405 method_not_allowed and Allow", async () => {
    const response = await call("/api/health", { method: "POST" });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
    expectEnvelope(await json<Record<string, unknown>>(response), "method_not_allowed");
  });

  it("answers a bare OPTIONS request with the route's 405, not a preflight", async () => {
    const health = await call("/api/health", { method: "OPTIONS" });
    expect(health.status).toBe(405);
    expect(health.headers.get("Allow")).toBe("GET");
    expectEnvelope(await json<Record<string, unknown>>(health), "method_not_allowed");

    const reports = await call("/api/client-errors", { method: "OPTIONS" });
    expect(reports.status).toBe(405);
    expect(reports.headers.get("Allow")).toBe("POST");

    const unknown = await call("/api/nothing", { method: "OPTIONS" });
    expect(unknown.status).toBe(404);
    expectEnvelope(await json<Record<string, unknown>>(unknown), "not_found");
  });

  it("answers a real preflight with 204 and the allowlist headers", async () => {
    const response = await call("/api/client-errors", {
      method: "OPTIONS",
      headers: {
        Origin: ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain("Content-Type");
    expect(response.headers.get("Access-Control-Allow-Credentials")).toBeNull();
    expect(response.headers.get("Access-Control-Allow-Origin")).not.toBe("*");
  });
});

describe("parseBody with zod", () => {
  it("answers 400 validation_error with the failing paths and writes nothing", async () => {
    const response = await call("/api/client-errors", {
      method: "POST",
      body: JSON.stringify({ message: "" }),
    });
    expect(response.status).toBe(400);
    const body = await json<Record<string, unknown> & { issues: { path: string; message: string }[] }>(response);
    expectEnvelope(body, "validation_error");
    expect(body.issues.map((issue) => issue.path)).toEqual(["message"]);
    expect(typeof body.issues[0]!.message).toBe("string");
    expect(warnSpy.mock.calls.some((entry) => String(entry[0]).includes("client_error"))).toBe(false);
  });

  it("answers 400 validation_error for a body that is not JSON", async () => {
    const response = await call("/api/client-errors", { method: "POST", body: "{" });
    expect(response.status).toBe(400);
    const body = await json<Record<string, unknown> & { issues: unknown[] }>(response);
    expectEnvelope(body, "validation_error");
    expect(body.issues).toEqual([]);
  });

  it("accepts a valid report and logs one warn line", async () => {
    const response = await call("/api/client-errors", {
      method: "POST",
      body: JSON.stringify({
        message: "boom",
        stack: "x".repeat(3000),
        url: `${ORIGIN}/app/meetings/1?tab=minutes`,
        component: "MeetingDetail",
      }),
    });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    const line = warnSpy.mock.calls.map((entry) => JSON.parse(String(entry[0]))).find((entry) => entry.msg === "client_error");
    expect(line).toMatchObject({
      level: "warn",
      msg: "client_error",
      message: "boom",
      url: "/app/meetings/1",
      component: "MeetingDetail",
    });
    expect(line.stack).toHaveLength(2000);
  });
});

describe("the origin check", () => {
  it("rejects a state-changing request with a foreign Origin", async () => {
    const response = await call(
      "/api/client-errors",
      { method: "POST", body: JSON.stringify({ message: "boom" }) },
      { origin: "https://another-site.example" },
    );
    expect(response.status).toBe(403);
    expectEnvelope(await json<Record<string, unknown>>(response), "forbidden_origin");
  });

  it("accepts a state-changing request with no Origin (curl sends none)", async () => {
    const response = await call(
      "/api/client-errors",
      { method: "POST", body: JSON.stringify({ message: "boom" }) },
      { origin: null },
    );
    expect(response.status).toBe(204);
  });

  it("rejects a cross-site fetch that carries no Origin header", async () => {
    const response = await call(
      "/api/client-errors",
      {
        method: "POST",
        headers: { "Sec-Fetch-Site": "cross-site" },
        body: JSON.stringify({ message: "boom" }),
      },
      { origin: null },
    );
    expect(response.status).toBe(403);
    expectEnvelope(await json<Record<string, unknown>>(response), "forbidden_origin");
  });
});

describe("GET /api/openapi.json", () => {
  it("serves OpenAPI 3.0 for every /api route in the registry with its schemas", async () => {
    const response = await call("/api/openapi.json");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    const doc = await json<{
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, Record<string, { requestBody?: unknown; responses?: unknown; security?: unknown }>>;
      components: { schemas: { Error: unknown } };
    }>(response);

    expect(doc.openapi).toBe("3.0.3");
    expect(doc.info.title).toBe("MeetScript API");
    expect(doc.info.version).toBe(env.APP_VERSION);
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(["/healthz", "/api/health", "/api/client-errors", "/api/openapi.json"]),
    );

    const report = doc.paths["/api/client-errors"]!.post!;
    expect(report.requestBody).toBeDefined();
    expect(report.security).toBeUndefined();
    expect(Object.keys(report.responses as Record<string, unknown>)).toEqual(
      expect.arrayContaining(["204", "400", "429"]),
    );

    expect(doc.paths["/api/health"]!.get!.responses).toBeDefined();
    expect(doc.paths["/api/openapi.json"]!.get!.responses).toBeDefined();
    expect(doc.components.schemas.Error).toBeDefined();
  });

  it("does not list the /api catch-all", async () => {
    const doc = await json<{ paths: Record<string, unknown> }>(await call("/api/openapi.json"));
    expect(doc.paths["/api/*"]).toBeUndefined();
  });
});

describe("authorization at the route boundary", () => {
  it("answers 404 not_found for a row another user owns and leaves the row unchanged", async () => {
    const { user: owner } = await findOrCreateUser(env.DB, "ana-owner@example.com");
    const { user: other } = await findOrCreateUser(env.DB, "bo-other@example.com");
    const agent = await createAgent(env.DB, {
      ownerId: owner.id,
      userId: owner.id,
      displayName: "Ana's agent",
      address: "ana@agent.meetscript.test",
      status: "active",
      revision: 1,
    });

    const ownerToken = await signAccessToken(env.JWT_SECRET!, owner.id, "session-owner");
    const owned = await call("/api/agent", { headers: { Authorization: `Bearer ${ownerToken}` } });
    expect(owned.status).toBe(200);
    expect(((await json<{ agent: { id: string } }>(owned)).agent.id)).toBe(agent.id);

    const otherToken = await signAccessToken(env.JWT_SECRET!, other.id, "session-other");
    const refused = await call("/api/agent", { headers: { Authorization: `Bearer ${otherToken}` } });
    expect(refused.status).toBe(404);
    expectEnvelope(await json<Record<string, unknown>>(refused), "not_found");

    expect(await findAgentByUserId(env.DB, owner.id, owner.id)).toEqual(agent);
  });

  it("answers 401 without a valid Bearer token", async () => {
    const response = await call("/api/agent");
    expect(response.status).toBe(401);
    expectEnvelope(await json<Record<string, unknown>>(response), "unauthorized");
  });
});
