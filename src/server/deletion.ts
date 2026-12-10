// The workspace deletion runner (S-23, FR-11). The order is the contract: the tombstone is written
// before the first cleanup step, so every read and every send is fenced from that moment even while
// a step is still running or failed. Each step records its own row, and the job reports completion
// only when all five steps are done; a failed step stays failed and a second request with the typed
// name resumes it instead of reporting success.
import {
  cancelOccurrencesForWorkspace,
  createDeletionJob,
  createDeletionJobStep,
  deleteActionItemsForWorkspace,
  deleteCaptureSessionsForWorkspace,
  deleteChatCitationsForWorkspace,
  deleteConversationsForWorkspace,
  deleteMeetingsForWorkspace,
  deleteMessagesForWorkspace,
  deleteMinutesForWorkspace,
  deleteRecapVersionsForWorkspace,
  deleteRecordingChunksForWorkspace,
  deleteTranscriptSegmentsForWorkspace,
  deleteTranscriptsForWorkspace,
  deleteUnsentRecapDeliveriesForWorkspace,
  findDeletionJobStepByKey,
  findOpenDeletionJobForWorkspace,
  listDeletionJobSteps,
  tombstoneWorkspace,
  updateDeletionJob,
  updateDeletionJobStep,
  type DeletionJob,
  type DeletionJobStep,
} from "../db/index.js";
import { DELETION_STEP_LABELS, type DeletionJobDto } from "../schemas/workspaces.js";
import { log } from "./log.js";

interface StepCopy {
  pending: string;
  running: string;
  done: string;
}

/** The message each step shows per state. The failed state uses the label plus the UI's state tag. */
const STEP_COPY: Record<string, StepCopy> = {
  access: {
    pending: "Block access for everyone",
    running: "Blocking access for everyone",
    done: "Access blocked for everyone",
  },
  scheduled: {
    pending: "Cancel scheduled joins and unsent recaps",
    running: "Cancelling scheduled joins and unsent recaps",
    done: "Scheduled joins and unsent recaps cancelled",
  },
  audio: { pending: "Remove audio", running: "Removing audio", done: "Audio removed" },
  content: {
    pending: "Remove transcripts and minutes",
    running: "Removing transcripts and minutes",
    done: "Transcripts and minutes removed",
  },
  index: {
    pending: "Remove search indexes",
    running: "Removing search indexes",
    done: "Search indexes removed",
  },
};

function labelOf(key: string): string {
  return DELETION_STEP_LABELS.find((step) => step.key === key)?.label ?? key;
}

function messageOf(key: string, state: string): string {
  const copy = STEP_COPY[key];
  if (state === "failed") return labelOf(key);
  if (state === "running") return copy?.running ?? labelOf(key);
  if (state === "done") return copy?.done ?? labelOf(key);
  return copy?.pending ?? labelOf(key);
}

/**
 * One cleanup step. Every statement is owner scoped; nothing here touches another account's rows.
 * The access step is already true (the tombstone ran first), so it has no statement of its own.
 */
async function runStep(db: D1Database, ownerId: string, workspaceId: string, key: string, at: number): Promise<void> {
  if (key === "access") return;
  if (key === "scheduled") {
    await cancelOccurrencesForWorkspace(db, ownerId, workspaceId, at);
    await deleteUnsentRecapDeliveriesForWorkspace(db, ownerId, workspaceId);
    return;
  }
  if (key === "audio") {
    await deleteRecordingChunksForWorkspace(db, ownerId, workspaceId);
    await deleteCaptureSessionsForWorkspace(db, ownerId, workspaceId);
    return;
  }
  if (key === "content") {
    await deleteTranscriptSegmentsForWorkspace(db, ownerId, workspaceId);
    await deleteTranscriptsForWorkspace(db, ownerId, workspaceId);
    await deleteMinutesForWorkspace(db, ownerId, workspaceId);
    await deleteActionItemsForWorkspace(db, ownerId, workspaceId);
    await deleteRecapVersionsForWorkspace(db, ownerId, workspaceId);
    await deleteMeetingsForWorkspace(db, ownerId, workspaceId);
    return;
  }
  if (key === "index") {
    await deleteChatCitationsForWorkspace(db, ownerId, workspaceId);
    await deleteMessagesForWorkspace(db, ownerId, workspaceId);
    await deleteConversationsForWorkspace(db, ownerId, workspaceId);
    return;
  }
  throw new Error(`Unknown deletion step: ${key}`);
}

export interface StartDeletionInput {
  db: D1Database;
  ownerId: string;
  workspaceId: string;
  requestedBy: string | null;
  now?: () => number;
}

/** Write the tombstone, then run or resume every step; never report completion before all are done. */
export async function startOrResumeDeletion(input: StartDeletionInput): Promise<DeletionJobDto> {
  const at = input.now?.() ?? Date.now();
  const { db, ownerId, workspaceId } = input;

  // The fence comes first: from here every read and send is refused, whatever happens to a step.
  await tombstoneWorkspace(db, ownerId, workspaceId, at);

  let job =
    (await findOpenDeletionJobForWorkspace(db, ownerId, workspaceId)) ??
    (await createDeletionJob(db, { ownerId, workspaceId, state: "running", requestedAt: at }));

  for (const { key } of DELETION_STEP_LABELS) {
    let step =
      (await findDeletionJobStepByKey(db, ownerId, job.id, key)) ??
      (await createDeletionJobStep(db, { ownerId, jobId: job.id, step: key, state: "pending", attempts: 0 }));
    if (step.state === "done") continue;

    step = (await updateDeletionJobStep(db, ownerId, step.id, {
      state: "running",
      attempts: step.attempts + 1,
      detail: null,
    })) as DeletionJobStep;
    try {
      await runStep(db, ownerId, workspaceId, key, at);
      await updateDeletionJobStep(db, ownerId, step.id, { state: "done", detail: null });
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 300) : "The step did not finish.";
      await updateDeletionJobStep(db, ownerId, step.id, { state: "failed", detail });
      job = (await updateDeletionJob(db, ownerId, job.id, { state: "failed" })) ?? job;
      log("warn", "workspace_deletion_step_failed", { workspaceId, step: key });
      break;
    }
  }

  const steps = await listDeletionJobSteps(db, ownerId, job.id);
  const dto = deletionJobDto(job, steps, input.requestedBy);
  if (dto.complete) {
    job = (await updateDeletionJob(db, ownerId, job.id, { state: "complete", completedAt: at })) ?? job;
    log("info", "workspace_deleted", { workspaceId });
    return { ...dto, completedAt: at };
  }
  return dto;
}

/** The DTO is computed from the steps, so a job state can never claim a completion that is not true. */
export function deletionJobDto(job: DeletionJob, steps: DeletionJobStep[], requestedBy: string | null): DeletionJobDto {
  const byKey = new Map(steps.map((step) => [step.step, step]));
  const ordered = DELETION_STEP_LABELS.map(({ key, label }) => {
    const step = byKey.get(key);
    const state = (step?.state ?? "pending") as DeletionJobDto["steps"][number]["state"];
    return {
      key,
      label,
      state,
      message: messageOf(key, state),
      detail: step?.detail ?? null,
    };
  });
  const complete = ordered.length > 0 && ordered.every((step) => step.state === "done");
  const failed = ordered.some((step) => step.state === "failed");
  const state: DeletionJobDto["state"] = complete ? "complete" : failed ? "failed" : "running";
  return {
    id: job.id,
    state,
    complete,
    startedAt: job.requestedAt,
    completedAt: complete ? job.completedAt : null,
    requestedBy,
    steps: ordered,
  };
}
