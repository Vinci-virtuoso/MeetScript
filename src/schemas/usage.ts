// GET /api/usage: the honest operational limits the join dialog and the usage settings read. No
// paid plan exists; the numbers are the pilot's safety caps. captureEnabled is the same
// CAPTURE_ENABLED gate the join route enforces, so the dialog can say so before any input.
import { z } from "zod";

export const UsageResponseSchema = z.object({
  capturedSeconds: z.number(),
  reservedSeconds: z.number(),
  remainingSeconds: z.number(),
  concurrency: z.number(),
  durationCap: z.number(),
  captureEnabled: z.boolean(),
  limitSeconds: z.number(),
  resetsAt: z.number(),
  consentVersion: z.string().nullable(),
});
export type UsageResponse = z.infer<typeof UsageResponseSchema>;
