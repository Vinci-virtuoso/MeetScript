// The per-agent Scheduler Durable Object's alarm and the cron reconciler (S-20, FR-6). The alarm is
// the only path that starts an attendance, and it never trusts the data that scheduled it: at the
// start time it rereads the event's latest revision, the workspace membership, the organizer's
// approval, the recording disclosure and the operational quota. One conditional UPDATE on the
// occurrence is the dispatch fence, so a stale alarm, a duplicated delivery or two wakes at once can
// start at most one bot. A missed occurrence is marked and never attended late.
import {
  blockScheduledOccurrence,
  claimOccurrenceDispatch,
  createUsageReservation,
  findInvitationApprovalByEvent,
  findScheduledOccurrence,
  listDueOccurrenceAgents,
  listDueOccurrencesForAgent,
  markMissedOccurrences,
  missScheduledOccurrence,
  nextOccurrenceAtForAgent,
  releaseUsageReservations,
  resetScheduledDispatch,
  sumCapturedSeconds,
  sumReservedSeconds,
  type ScheduledOccurrence,
} from "../../db/index.js";
import { MEETINGS_MONTHLY_LIMIT_SECONDS } from "../../schemas/meetings.js";

export interface DispatchRequest {
  occurrenceId: string;
  ownerId: string;
  workspaceId: string;
  eventId: string;
  agentId: string;
  title: string;
  meetUrl: string;
  timeZone: string;
  startsAtUtc: number;
  endsAtUtc: number;
  dispatchKey: string;
  revision: number;
  eventRevision: number;
  consentVersion: string | null;
}

/** The durable alarm's own storage (a Durable Object's storage in production, a stub in tests). */
export interface SchedulerStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
}

export interface SchedulerDeps {
  db: D1Database;
  ownerId: string;
  agentId: string;
  userEmail: string;
  consentVersion: string;
  /** Only "true" may start a bot; the gate is rechecked at the alarm, not only at scheduling time. */
  captureEnabled: boolean;
  dispatch: (request: DispatchRequest) => Promise<void>;
  storage?: SchedulerStorage;
  limitSeconds?: number;
  now?: () => number;
}

export type DispatchStatus = "dispatched" | "already_dispatched" | "blocked" | "missed" | "not_due" | "not_found" | "failed";

export interface DispatchOutcome {
  status: DispatchStatus;
  reason?: string;
}

export interface AlarmResult {
  dispatched: string[];
  blocked: string[];
  missed: string[];
  already: string[];
  nextAlarmAt: number | null;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /unique constraint failed/i.test(error.message);
}

export class SchedulerAlarm {
  constructor(private readonly deps: SchedulerDeps) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  /** One wake: dispatch every due occurrence, then store the time of the next one. */
  async alarm(at: number = this.now()): Promise<AlarmResult> {
    const result: AlarmResult = { dispatched: [], blocked: [], missed: [], already: [], nextAlarmAt: null };
    const due = await listDueOccurrencesForAgent(this.deps.db, this.deps.ownerId, this.deps.agentId, at);
    for (const occurrence of due) {
      const outcome = await this.dispatchOccurrence(occurrence.id, at);
      if (outcome.status === "dispatched") result.dispatched.push(occurrence.id);
      else if (outcome.status === "blocked") result.blocked.push(occurrence.id);
      else if (outcome.status === "missed") result.missed.push(occurrence.id);
      else if (outcome.status === "already_dispatched") result.already.push(occurrence.id);
    }
    result.nextAlarmAt = await nextOccurrenceAtForAgent(this.deps.db, this.deps.ownerId, this.deps.agentId, at);
    if (this.deps.storage) {
      await this.deps.storage.put("lastAlarmAt", at);
      await this.deps.storage.put("nextAlarmAt", result.nextAlarmAt);
    }
    return result;
  }

  /** The whole recheck for one occurrence. Safe to call twice: the second call starts no bot. */
  async dispatchOccurrence(id: string, at: number = this.now()): Promise<DispatchOutcome> {
    const occurrence = await findScheduledOccurrence(this.deps.db, this.deps.ownerId, id);
    if (!occurrence) return { status: "not_found" };
    if (occurrence.dispatchKey !== null) return { status: "already_dispatched" };
    if (occurrence.cancelledAt !== null || occurrence.state === "cancelled") {
      return { status: "blocked", reason: "You cancelled this occurrence." };
    }
    if (at >= occurrence.endsAtUtc) {
      await missScheduledOccurrence(this.deps.db, this.deps.ownerId, id, occurrence.revision, at);
      return { status: "missed", reason: "The start passed before the agent could join, so it did not attend late." };
    }
    if (at < occurrence.startsAtUtc) return { status: "not_due" };

    const authority = await this.authorityBlocker(occurrence);
    if (authority) {
      await blockScheduledOccurrence(this.deps.db, this.deps.ownerId, id, occurrence.revision, authority, at);
      return { status: "blocked", reason: authority };
    }

    const transient = await this.transientBlocker(occurrence);
    if (transient) return { status: "blocked", reason: transient };

    const dispatchKey = `${occurrence.id}:${occurrence.revision}`;
    const reservedSeconds = Math.max(1, Math.ceil((occurrence.endsAtUtc - occurrence.startsAtUtc) / 1000));
    try {
      await createUsageReservation(this.deps.db, {
        ownerId: this.deps.ownerId,
        workspaceId: occurrence.workspaceId,
        dispatchKey,
        reservedSeconds,
        state: "reserved",
        expiresAt: occurrence.endsAtUtc,
      });
    } catch (error) {
      // The unique dispatch key is the second fence: two wakes cannot reserve the same dispatch.
      if (isUniqueViolation(error)) return { status: "already_dispatched" };
      throw error;
    }

    const claimed = await claimOccurrenceDispatch(this.deps.db, this.deps.ownerId, id, occurrence.revision, dispatchKey, at);
    if (!claimed) {
      await releaseUsageReservations(this.deps.db, this.deps.ownerId, dispatchKey, occurrence.id, at);
      return { status: "already_dispatched" };
    }

    try {
      await this.deps.dispatch({
        occurrenceId: occurrence.id,
        ownerId: this.deps.ownerId,
        workspaceId: occurrence.workspaceId,
        eventId: occurrence.eventId,
        agentId: occurrence.agentId,
        title: occurrence.title,
        meetUrl: occurrence.meetUrl ?? "",
        timeZone: occurrence.eventTimezone,
        startsAtUtc: occurrence.startsAtUtc,
        endsAtUtc: occurrence.endsAtUtc,
        dispatchKey,
        revision: occurrence.revision,
        eventRevision: occurrence.eventRevision,
        consentVersion: occurrence.consentVersion,
      });
    } catch {
      // A capture lane that does not accept the dispatch gives the reservation back and lets the
      // reconciler wake the occurrence again; nothing claims the bot started.
      await releaseUsageReservations(this.deps.db, this.deps.ownerId, dispatchKey, occurrence.id, at);
      await resetScheduledDispatch(this.deps.db, this.deps.ownerId, id, dispatchKey, at);
      return { status: "failed", reason: "The capture lane did not accept the dispatch." };
    }
    return { status: "dispatched" };
  }

  /** Authority that must still hold: revision, cancellation, agent, workspace, approval, disclosure. */
  private async authorityBlocker(occurrence: ScheduledOccurrence): Promise<string | null> {
    if (occurrence.eventCancelledAt !== null) return "The organizer cancelled this meeting.";
    if (occurrence.eventLatestRevision !== occurrence.eventRevision) {
      return "The organizer changed this event after you approved it. Approve the new version in the Inbox.";
    }
    if (occurrence.agentStatus !== "ready") return "Your agent is suspended, so it joins nothing.";
    if (occurrence.workspaceDeletedAt !== null) return "The workspace was deleted, so the occurrence cannot run.";
    if (!occurrence.meetUrl) return "This occurrence has no Google Meet link the agent can join.";
    if (occurrence.consentVersion !== null && occurrence.consentVersion !== this.deps.consentVersion) {
      return "The recording disclosure changed. Approve the new version before the agent joins.";
    }
    if (occurrence.source === "inbox") {
      const approval = await findInvitationApprovalByEvent(this.deps.db, this.deps.ownerId, occurrence.eventId);
      if (!approval) return "This invitation is not approved any more. Approve it in the Inbox.";
      if (approval.workspaceId !== occurrence.workspaceId) return "You no longer belong to the workspace this meeting was approved in.";
      if (approval.eventRevision !== occurrence.eventRevision) {
        return "The organizer changed this event after you approved it. Approve the new version in the Inbox.";
      }
    }
    return null;
  }

  /** State that can pass again on its own: the capture gate and the operational quota. */
  private async transientBlocker(occurrence: ScheduledOccurrence): Promise<string | null> {
    if (!this.deps.captureEnabled) {
      return "Live capture is not open yet. Your agent cannot join meetings until the private pilot ends.";
    }
    const [capturedSeconds, reservedSeconds] = await Promise.all([
      sumCapturedSeconds(this.deps.db, this.deps.ownerId),
      sumReservedSeconds(this.deps.db, this.deps.ownerId),
    ]);
    const limitSeconds = this.deps.limitSeconds ?? MEETINGS_MONTHLY_LIMIT_SECONDS;
    const requiredSeconds = Math.max(1, Math.ceil((occurrence.endsAtUtc - occurrence.startsAtUtc) / 1000));
    if (requiredSeconds > Math.max(0, limitSeconds - capturedSeconds - reservedSeconds)) {
      return "The monthly limit of operational minutes is used. The agent cannot reserve this meeting.";
    }
    return null;
  }
}

export interface ReconcileResult {
  missed: number;
  dueAgents: Array<{ ownerId: string; agentId: string }>;
}

/** The cron trigger's reconciler: mark the wakes that passed, then hand back the agents to wake. */
export async function reconcileMissedAlarms(db: D1Database, at: number = Date.now()): Promise<ReconcileResult> {
  const missed = await markMissedOccurrences(db, at);
  const dueAgents = await listDueOccurrenceAgents(db, at);
  return { missed, dueAgents };
}
