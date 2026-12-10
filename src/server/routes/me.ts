// GET /api/me: the signed-in user. The first call every page makes after the refresh.
// GET /api/me/sessions: the live devices of that user (loginbase's sessions table, read only), so
// the account page can mark the current one and Sign out everywhere.
import { Hono } from "hono";
import { listSessionsByUser } from "../../db/sessions.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { publicUser } from "../auth/login.js";
import { jsonResponse } from "../http.js";

export const meRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

meRoutes.get("/api/me", requireUser(), (c) => jsonResponse({ user: publicUser(c.get("user")) }));

meRoutes.get("/api/me/sessions", requireUser(), async (c) => {
  const user = c.get("user");
  const sessions = await listSessionsByUser(c.env.DB, user.id, c.get("sessionId"));
  return jsonResponse({ sessions });
});
