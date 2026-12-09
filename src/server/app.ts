// The Hono server: every /api, /auth and /healthz route. src/fetch.ts mounts this in front of the
// Astro pages; tests call `app.fetch(request, env, ctx)` directly (no Astro needed under vitest).
import { Hono, type MiddlewareHandler } from "hono";
import { ApiError, errorResponse } from "./http.js";
import { errorFields, log } from "./log.js";
import { requestMiddleware, type RequestVariables } from "./middleware/request.js";
import { healthRoutes } from "./routes/health.js";

export type AppEnv = { Bindings: Env; Variables: RequestVariables };

export interface CreateAppOptions {
  /**
   * Bindings to use when Hono's fetch is called without an env. Astro calls the fetch entry as
   * `fetch(request)` (no env, no ExecutionContext), so src/fetch.ts passes the `cloudflare:workers`
   * env here. Tests and a plain Worker entry pass env to `app.fetch` and never need it.
   */
  fallbackEnv?: () => Env;
  /** Middleware run right after the request middleware (src/fetch.ts uses it to expose waitUntil). */
  prepare?: MiddlewareHandler<AppEnv>;
}

export function createApp(options: CreateAppOptions = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use(async (c, next) => {
    if (!c.env && options.fallbackEnv) c.env = options.fallbackEnv();
    await next();
  });
  app.use(requestMiddleware());
  if (options.prepare) app.use(options.prepare);

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return errorResponse(err.code, err.message, err.status, err.fields, err.headers);
    }
    log("error", "route_error", {
      rid: c.get("rid"),
      path: new URL(c.req.url).pathname,
      ...errorFields(err),
    });
    return errorResponse("internal", "Something went wrong on the server.", 500);
  });

  app.route("/", healthRoutes);

  app.all("/api/*", () => {
    throw new ApiError(404, "not_found", "There is no API route at this path.");
  });
  app.all("/auth/*", () => {
    throw new ApiError(404, "not_found", "There is no auth route at this path.");
  });
  return app;
}

const app = createApp();
export default { fetch: app.fetch };
