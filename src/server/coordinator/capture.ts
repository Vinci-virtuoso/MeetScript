// The capture lifecycle and the CAPTURE_ENABLED gate. The state machine is the only place that says
// which transition is legal; the coordinator, the routes and the status strip read it instead of
// repeating the order. A stage is shown only when the server observed it (FR-MOTION-4 honesty).
export const CAPTURE_STATES = [
  "scheduled",
  "joining",
  "waiting",
  "recording",
  "stopping",
  "processing",
  "ready",
  "partial",
  "auth_required",
  "failed",
  "cancelled",
] as const;

export type CaptureState = (typeof CAPTURE_STATES)[number];

/** The pilot recording cap in minutes (PRD FR-A03). Longer requests are refused before any write. */
export const MAX_CAPTURE_MINUTES = 120;

/** One capture at a time per agent while the pilot runs on the single Container lane. */
export const CAPTURE_CONCURRENCY = 1;

/** How many captures one workspace may hold at once; the usage page's second concurrency line. */
export const WORKSPACE_CONCURRENCY = 2;

/** How long the agent waits for admission before it gives up (PRD FR-A03). */
export const ADMISSION_WAIT_MINUTES = 10;

const CAPTURE_TRANSITIONS: Readonly<Record<CaptureState, readonly CaptureState[]>> = {
  scheduled: ["joining", "cancelled", "failed"],
  joining: ["waiting", "auth_required", "stopping", "failed"],
  waiting: ["recording", "auth_required", "stopping", "failed"],
  recording: ["stopping", "partial", "failed"],
  stopping: ["processing", "partial", "failed"],
  processing: ["ready", "partial", "failed"],
  ready: [],
  partial: [],
  auth_required: ["failed", "cancelled"],
  failed: [],
  cancelled: [],
};

export function isCaptureState(value: string): value is CaptureState {
  return (CAPTURE_STATES as readonly string[]).includes(value);
}

/** True only when the domain defines this edge. Unknown states never transition. */
export function canTransition(from: string, to: string): boolean {
  if (!isCaptureState(from) || !isCaptureState(to)) return false;
  return CAPTURE_TRANSITIONS[from].includes(to);
}

/** The next states from a state, for a UI that offers only legal actions. */
export function nextCaptureStates(from: string): readonly CaptureState[] {
  return isCaptureState(from) ? CAPTURE_TRANSITIONS[from] : [];
}

export interface CaptureGateEnv {
  CAPTURE_ENABLED?: string;
}

/** Capture is on only for the exact string "true"; everything else keeps the honest off state. */
export function isCaptureEnabled(env: CaptureGateEnv | null | undefined): boolean {
  return env?.CAPTURE_ENABLED === "true";
}

/** The monthly usage window in UTC: the first of this month and the first of the next. */
export function usageWindow(now: number = Date.now()): { startsAt: number; resetsAt: number } {
  const date = new Date(now);
  const startsAt = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0);
  const resetsAt = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 0, 0, 0, 0);
  return { startsAt, resetsAt };
}
