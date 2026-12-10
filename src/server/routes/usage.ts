// GET /api/usage: the pilot's operational limits for the caller. The monthly window, the duration
// cap and the capture gate come from src/server/coordinator/capture.ts, so the join dialog and the
// usage settings read the same values the join route enforces. SQL stays in src/db/.
import { Hono } from "hono";
import { sumCapturedSeconds, sumReservedSeconds } from "../../db/index.js";
import { MEETINGS_MONTHLY_LIMIT_SECONDS } from "../../schemas/meetings.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import {
  CAPTURE_CONCURRENCY,
  MAX_CAPTURE_MINUTES,
  isCaptureEnabled,
  usageWindow,
} from "../coordinator/capture.js";
import { jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";

export const usageRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

usageRoutes.get("/api/usage", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "workspace.read", { ownerId: user.id });

  const [capturedSeconds, reservedSeconds] = await Promise.all([
    sumCapturedSeconds(c.env.DB, user.id),
    sumReservedSeconds(c.env.DB, user.id),
  ]);
  const limitSeconds = MEETINGS_MONTHLY_LIMIT_SECONDS;
  const { resetsAt } = usageWindow();

  return jsonResponse({
    capturedSeconds,
    reservedSeconds,
    remainingSeconds: Math.max(0, limitSeconds - capturedSeconds - reservedSeconds),
    concurrency: CAPTURE_CONCURRENCY,
    durationCap: MAX_CAPTURE_MINUTES,
    captureEnabled: isCaptureEnabled(c.env),
    limitSeconds,
    resetsAt,
    consentVersion: (c.env as Env & { CONSENT_VERSION?: string }).CONSENT_VERSION ?? null,
  });
});
