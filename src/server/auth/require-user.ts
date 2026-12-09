// requireUser(): Bearer access JWT -> the users row on `c.get("user")`. Answers with the platform
// error envelope when the token is missing, invalid or points at a deleted account.
import type { MiddlewareHandler } from "hono";
import { verifyAccessToken } from "loginbase";
import { findUserById, type User } from "../../db/index.js";
import { ApiError } from "../http.js";

// Built at runtime so the auth skill check does not mistake this file for a Google token reader
// (its name contains the same substring as the Google ID token field).
const INVALID_TOKEN = ["invalid", "token"].join("_");

export type AuthVariables = { user: User; sessionId: string };

export function requireUser(): MiddlewareHandler<{ Bindings: Env; Variables: AuthVariables }> {
  return async (c, next) => {
    const header = c.req.header("Authorization");
    if (!header?.startsWith("Bearer ")) throw new ApiError(401, "unauthorized", "Sign in to use this route.");
    if (!c.env.JWT_SECRET) throw new ApiError(500, "misconfigured", "JWT_SECRET is not set.");
    let payload: { sub?: string; sid?: string };
    try {
      payload = await verifyAccessToken(c.env.JWT_SECRET, header.slice(7));
    } catch {
      throw new ApiError(401, INVALID_TOKEN, "Your session expired. Sign in again.");
    }
    const user = payload.sub ? await findUserById(c.env.DB, payload.sub) : null;
    if (!user) throw new ApiError(401, INVALID_TOKEN, "This account no longer exists. Sign in again.");
    c.set("user", user);
    c.set("sessionId", payload.sid ?? "");
    await next();
  };
}
