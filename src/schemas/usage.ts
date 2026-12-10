// GET /api/usage: the honest operational limits the join dialog and the usage settings read. No
// paid plan exists; the numbers are the pilot's safety caps. captureEnabled is the same
// CAPTURE_ENABLED gate the join route enforces, so the dialog can say so before any input. The
// workspace name, the per-workspace concurrency, the scheduling horizon and the on-hold occurrences
// are the usage page's operational facts; heldOccurrences is only ever filled when the month is used.
import { z } from "zod";

export const HeldOccurrenceSchema = z.object({ id: z.string(), title: z.string() });
export type HeldOccurrence = z.infer<typeof HeldOccurrenceSchema>;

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
  workspaceName: z.string().nullable(),
  workspaceConcurrency: z.number(),
  schedulingHorizonDays: z.number(),
  admissionWaitMinutes: z.number(),
  heldOccurrences: z.array(HeldOccurrenceSchema),
});
export type UsageResponse = z.infer<typeof UsageResponseSchema>;
