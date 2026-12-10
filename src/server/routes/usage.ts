// GET /api/usage: the pilot's operational limits for the caller. The monthly window, the duration
// cap and the capture gate come from src/server/coordinator/capture.ts, so the join dialog and the
// usage settings read the same values the join route enforces. S-24 also reads the workspace name,
// the per-workspace concurrency, the scheduling horizon and the future occurrences that wait while
// the month is used. SQL stays in src/db/.
import { Hono } from "hono";
import { listScheduledOccurrences, sumCapturedSeconds, sumReservedSeconds } from "../../db/index.js";
import { MEETINGS_MONTHLY_LIMIT_SECONDS } from "../../schemas/meetings.js";
import { SCHEDULED_WINDOW_DAYS } from "../../schemas/scheduled.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import {
  ADMISSION_WAIT_MINUTES,
  CAPTURE_CONCURRENCY,
  MAX_CAPTURE_MINUTES,
  WORKSPACE_CONCURRENCY,
  isCaptureEnabled,
  usageWindow,
} from "../coordinator/capture.js";
import { jsonResponse } from "../http.js";
import { requireCan } from "../policy.js";
import { resolveWorkspaceForUser } from "../workspaces.js";

export const usageRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const DAY = 24 * 60 * 60 * 1000;

usageRoutes.get("/api/usage", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "workspace.read", { ownerId: user.id });

  const [capturedSeconds, reservedSeconds, resolved] = await Promise.all([
    sumCapturedSeconds(c.env.DB, user.id),
    sumReservedSeconds(c.env.DB, user.id),
    resolveWorkspaceForUser(c.env.DB, user),
  ]);
  const limitSeconds = MEETINGS_MONTHLY_LIMIT_SECONDS;
  const { resetsAt } = usageWindow();
  const remainingSeconds = Math.max(0, limitSeconds - capturedSeconds - reservedSeconds);

  // Occurrences that cannot start while the month is used, named so the page can list them.
  let heldOccurrences: Array<{ id: string; title: string }> = [];
  if (remainingSeconds === 0 && resolved && resolved.workspace.deletedAt === null) {
    const now = Date.now();
    const upcoming = await listScheduledOccurrences(
      c.env.DB,
      user.id,
      now,
      now + SCHEDULED_WINDOW_DAYS * DAY,
      3,
    );
    heldOccurrences = upcoming
      .filter((occurrence) => occurrence.state === "scheduled" || occurrence.state === "rescheduled")
      .map((occurrence) => ({ id: occurrence.id, title: occurrence.title }));
  }

  return jsonResponse({
    capturedSeconds,
    reservedSeconds,
    remainingSeconds,
    concurrency: CAPTURE_CONCURRENCY,
    durationCap: MAX_CAPTURE_MINUTES,
    captureEnabled: isCaptureEnabled(c.env),
    limitSeconds,
    resetsAt,
    consentVersion: (c.env as Env & { CONSENT_VERSION?: string }).CONSENT_VERSION ?? null,
    workspaceName: resolved?.workspace.name ?? null,
    workspaceConcurrency: WORKSPACE_CONCURRENCY,
    schedulingHorizonDays: SCHEDULED_WINDOW_DAYS,
    admissionWaitMinutes: ADMISSION_WAIT_MINUTES,
    heldOccurrences,
  });
});
