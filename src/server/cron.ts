// The cron reconciler (NFR-5 and the scheduler's missed-alarm pass). It runs the retention cleanup
// first, then marks the occurrences whose end passed and hands back the agents a missed alarm still
// has to wake. The schedule is the wrangler trigger; nothing here reads a user request or a body.
import { purgeExpiredContent, type RetentionPurge } from "../db/retention.js";
import { reconcileMissedAlarms, type ReconcileResult } from "./coordinator/scheduler.js";
import { reconcileAddresses, reconcileRetiredRules } from "./email-routing.js";
import { log } from "./log.js";

interface AudioBucket {
  delete(key: string): Promise<void>;
}

export interface CronResult {
  retention: RetentionPurge;
  reconcile: ReconcileResult;
}

/** One cron pass. Exported so the NFR test can prove the retention policy without an event object. */
export async function runCron(env: Env, at: number = Date.now()): Promise<CronResult> {
  const bucket = (env as Env & { RECORDINGS?: AudioBucket }).RECORDINGS;
  const removeAudio = bucket ? async (key: string) => { await bucket.delete(key); } : undefined;
  const retention = await purgeExpiredContent(env.DB, at, removeAudio);
  await reconcileRetiredRules(env, at);
  await reconcileAddresses(env);
  const reconcile = await reconcileMissedAlarms(env.DB, at);
  log("info", "cron_reconcile", {
    retentionAudioChunks: retention.audioChunks,
    retentionTranscripts: retention.transcripts,
    retentionMinutes: retention.minutes,
    missedOccurrences: reconcile.missed,
    dueAgents: reconcile.dueAgents.length,
  });
  return { retention, reconcile };
}

/** Keep the cron pass alive until retention and reconciliation finish. */
export function scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): void {
  ctx.waitUntil(runCron(env, event.scheduledTime));
}
