// Retention cleanup for the cron reconciler (NFR-5). Each workspace carries its own audio and
// content policy, so the cutoffs are computed per row, not from one global constant. The audio rows
// are selected before they are deleted so the caller can remove the same keys from R2; the D1
// ledger is the source of truth the test proves locally. This is a system pass with no user in
// context, not an owner-scoped read, and it deletes only rows older than the workspace policy.
import { nowMs } from "./ids.js";

const DAY = 24 * 60 * 60 * 1000;

interface PolicyRow {
  id: string;
  privacy_audio_days: number;
  privacy_content_days: number;
}

export interface RetentionPurge {
  audioChunks: number;
  transcripts: number;
  transcriptSegments: number;
  minutes: number;
  /** The R2 keys of the deleted audio rows, so the caller can remove the objects too. */
  audioKeys: string[];
}

/** Delete one workspace's expired audio and content. Returns the affected row counts. */
async function purgeWorkspace(
  db: D1Database,
  workspace: PolicyRow,
  now: number,
  onAudioKey?: (key: string) => Promise<void>,
): Promise<RetentionPurge> {
  const audioCutoff = now - workspace.privacy_audio_days * DAY;
  const contentCutoff = now - workspace.privacy_content_days * DAY;
  const result: RetentionPurge = { audioChunks: 0, transcripts: 0, transcriptSegments: 0, minutes: 0, audioKeys: [] };

  const keys = await db
    .prepare("SELECT r2_key FROM recording_chunks WHERE workspace_id = ? AND created_at < ?")
    .bind(workspace.id, audioCutoff)
    .all<{ r2_key: string }>();
  result.audioKeys = keys.results.map((row) => row.r2_key);
  if (onAudioKey) {
    for (const key of result.audioKeys) await onAudioKey(key);
  }
  const audio = await db
    .prepare("DELETE FROM recording_chunks WHERE workspace_id = ? AND created_at < ?")
    .bind(workspace.id, audioCutoff)
    .run();
  result.audioChunks = audio.meta.changes ?? 0;

  const segments = await db
    .prepare("DELETE FROM transcript_segments WHERE workspace_id = ? AND created_at < ?")
    .bind(workspace.id, contentCutoff)
    .run();
  result.transcriptSegments = segments.meta.changes ?? 0;

  const transcripts = await db
    .prepare("DELETE FROM transcripts WHERE workspace_id = ? AND created_at < ?")
    .bind(workspace.id, contentCutoff)
    .run();
  result.transcripts = transcripts.meta.changes ?? 0;

  const minutes = await db
    .prepare("DELETE FROM minutes WHERE workspace_id = ? AND created_at < ?")
    .bind(workspace.id, contentCutoff)
    .run();
  result.minutes = minutes.meta.changes ?? 0;

  return result;
}

/**
 * Purge every workspace's expired audio and transcript/minutes rows. The caller passes the cron's
 * timestamp so a test can prove a cutover without waiting days; an R2 delete callback removes the
 * audio objects before their rows.
 */
export async function purgeExpiredContent(
  db: D1Database,
  now: number = nowMs(),
  onAudioKey?: (key: string) => Promise<void>,
): Promise<RetentionPurge> {
  const { results } = await db
    .prepare("SELECT id, privacy_audio_days, privacy_content_days FROM workspaces") // @system cron retention pass, every workspace
    .all<PolicyRow>();
  const total: RetentionPurge = { audioChunks: 0, transcripts: 0, transcriptSegments: 0, minutes: 0, audioKeys: [] };
  for (const workspace of results) {
    const purged = await purgeWorkspace(db, workspace, now, onAudioKey);
    total.audioChunks += purged.audioChunks;
    total.transcripts += purged.transcripts;
    total.transcriptSegments += purged.transcriptSegments;
    total.minutes += purged.minutes;
    total.audioKeys.push(...purged.audioKeys);
  }
  return total;
}
