// The recap delivery workflow: after a meeting is processed, render the recap artifact from the
// latest minutes and transcript, enqueue one DELIVERY_QUEUE message per organizer-approved recipient
// and send each message through the email seam with its stable send_intent_id as the
// Idempotency-Key. A retry inside the provider's 24 hour window reuses that key, so a duplicate
// queue delivery never sends a second email. The D1 row is the ledger; the queue only carries the
// intent. No mail API is called here: every send goes through createEmailProvider(env).send.
import { createEmailProvider, type EmailEnv, type EmailProvider } from "../../email/index.js";
import { recapFailureMessage } from "../../email/recap-failure.js";
import {
  createRecapDelivery,
  createRecapVersion,
  findDeliverySettings,
  findLatestMinutes,
  findLatestRecapVersion,
  findLatestTranscript,
  findMeeting,
  findRecapDelivery,
  findRecapDeliveryByIntent,
  findUserById,
  findWorkspace,
  hashAddress,
  listApprovedRecipientEmails,
  listRecapDeliveriesForMeeting,
  recapFailureEmailEnabled,
  updateRecapDelivery,
  type RecapDelivery,
} from "../../db/index.js";
import { log } from "../log.js";

/** One queued send: the row to send, its version and the key a duplicate delivery reuses. */
export interface DeliveryQueueMessage {
  deliveryId: string;
  ownerId: string;
  meetingId: string;
  recapVersion: number;
  recipientEmail: string;
  sendIntentId: string;
}

export interface DeliveryQueue {
  send(message: DeliveryQueueMessage): Promise<void>;
}

export interface RecapEnv extends EmailEnv {
  DELIVERY_QUEUE?: DeliveryQueue | null;
  APP_ORIGIN?: string;
}

export interface RecapWorkflowInput {
  db: D1Database;
  env: RecapEnv;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  /** Tests and a queue consumer pass the queue explicitly; the workflow reads the binding otherwise. */
  queue?: DeliveryQueue | null;
  /** Tests pass a recording provider; production uses the seam's transport for the env. */
  provider?: EmailProvider;
  now?: () => number;
}

export interface RecapDeliveryResult {
  version: number;
  deliveries: RecapDelivery[];
  sent: number;
  failed: number;
  /** True when a deleted workspace fenced the send before a version or a row was written. */
  fenced?: boolean;
}

/** The key one recap version and one address share across every retry. */
export function sendIntentIdFor(meetingId: string, version: number, recipientEmail: string): string {
  return `recap:${meetingId}:${version}:${hashAddress(recipientEmail.trim().toLowerCase())}`;
}

/** The latest rendered recap, or a new artifact from the latest minutes and transcript. */
async function ensureRecapVersion(input: RecapWorkflowInput): Promise<number> {
  const latest = await findLatestRecapVersion(input.db, input.ownerId, input.meetingId);
  if (latest) return latest.version;

  const minutes = await findLatestMinutes(input.db, input.ownerId, input.meetingId);
  if (!minutes) throw new Error("recap_requires_minutes");
  const transcript = await findLatestTranscript(input.db, input.ownerId, input.meetingId);
  const version = 1;
  await createRecapVersion(input.db, {
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    version,
    minutesVersion: minutes.version,
    transcriptVersion: transcript?.version ?? minutes.transcriptVersion,
    completeness: transcript ? "complete" : "partial",
    artifactHash: hashAddress(`${minutes.id}|${minutes.version}|${minutes.body}`),
    sourceExpiresAt: null,
  });
  log("info", "recap_queued", { meetingId: input.meetingId, version });
  return version;
}

/** The recap email body. It names the meeting, the minutes and the way to read the sources. */
function recapMail(meetingTitle: string, guestLinkAccess: boolean, meetingId: string): { subject: string; html: string; text: string } {
  const subject = `Recap: ${meetingTitle}`;
  const lines = [
    `Your minutes for ${meetingTitle} are ready.`,
    "Every line of the minutes ends in a source that opens the exact transcript segment it came from.",
    guestLinkAccess
      ? "Open the meeting read-only with the email code sent to this address."
      : "Ask the organizer for access to the meeting and its sources.",
  ];
  const text = lines.join("\n\n");
  const html = [
    "<h1>Recap</h1>",
    `<p>Your minutes for ${escapeHtml(meetingTitle)} are ready.</p>`,
    "<p>Every line of the minutes ends in a source that opens the exact transcript segment it came from.</p>",
    `<p>${guestLinkAccess ? "Open the meeting read-only with the email code sent to this address." : "Ask the organizer for access to the meeting and its sources."}</p>`,
    `<p data-meeting="${escapeHtml(meetingId)}">MeetScript</p>`,
  ].join("");
  return { subject, html, text };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * The owner's failure notification. It goes through the same email seam as every other message, only
 * when the owner turned the opt-in on, and it never changes the delivery row: a refused notification
 * is logged and the failure stands as the server observed it.
 */
async function notifyRecapFailure(input: {
  db: D1Database;
  env: RecapEnv;
  ownerId: string;
  delivery: RecapDelivery;
  meetingTitle: string;
  cause: string;
  provider: EmailProvider;
}): Promise<boolean> {
  const enabled = await recapFailureEmailEnabled(input.db, input.ownerId);
  if (!enabled) return false;
  const owner = await findUserById(input.db, input.ownerId);
  if (!owner) return false;
  try {
    await input.provider.send(
      recapFailureMessage({
        to: owner.email,
        meetingTitle: input.meetingTitle,
        recipientEmail: input.delivery.recipientEmail,
        cause: input.cause,
        origin: input.env.APP_ORIGIN || "http://127.0.0.1:8787",
        deliveryId: input.delivery.id,
      }),
    );
    log("info", "recap_failure_notified", { deliveryId: input.delivery.id, meetingId: input.delivery.meetingId });
    return true;
  } catch (error) {
    log("error", "recap_failure_notify_failed", {
      deliveryId: input.delivery.id,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    });
    return false;
  }
}

/** Send one delivery row through the seam, then record the observed outcome. */
export async function sendDelivery(input: {
  db: D1Database;
  env: RecapEnv;
  ownerId: string;
  delivery: RecapDelivery;
  provider?: EmailProvider;
  /** The owner's guest link switch; the settings row decides it when a caller does not pass one. */
  guestLinkAccess?: boolean;
}): Promise<RecapDelivery | null> {
  const { delivery } = input;
  if (delivery.status === "accepted" || delivery.status === "delivered" || delivery.status === "suppressed") return delivery;

  const meeting = await findMeeting(input.db, input.ownerId, delivery.meetingId);
  const provider = input.provider ?? createEmailProvider(input.env);
  const settings = input.guestLinkAccess === undefined ? await findDeliverySettings(input.db, input.ownerId) : null;
  const guestLinkAccess = input.guestLinkAccess ?? settings?.guestLinkAccess ?? true;
  const mail = recapMail(meeting?.title ?? "Meeting", guestLinkAccess, delivery.meetingId);
  const now = Date.now();

  try {
    await provider.send({
      to: delivery.recipientEmail,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      idempotencyKey: delivery.sendIntentId,
    });
    const updated = await updateRecapDelivery(input.db, input.ownerId, delivery.id, {
      status: "accepted",
      attempts: delivery.attempts + 1,
      availableAt: now,
      providerKey: "provider-accepted",
      lastError: null,
    });
    log("info", "recap_delivered", { deliveryId: delivery.id, meetingId: delivery.meetingId });
    return updated;
  } catch (error) {
    const message = error instanceof Error ? error.message : "The provider refused the message.";
    const updated = await updateRecapDelivery(input.db, input.ownerId, delivery.id, {
      status: "failed",
      attempts: delivery.attempts + 1,
      availableAt: now + 15 * 60_000,
      providerKey: null,
      lastError: message.slice(0, 500),
    });
    log("error", "recap_failed", { deliveryId: delivery.id, meetingId: delivery.meetingId });
    await notifyRecapFailure({
      db: input.db,
      env: input.env,
      ownerId: input.ownerId,
      delivery,
      meetingTitle: meeting?.title ?? "Meeting",
      cause: message.slice(0, 500),
      provider,
    });
    return updated;
  }
}

/** Retry one failed row. The send intent id is unchanged, so the provider delivers it once. */
export async function retryDelivery(input: {
  db: D1Database;
  env: RecapEnv;
  ownerId: string;
  deliveryId: string;
  provider?: EmailProvider;
}): Promise<RecapDelivery | null> {
  const delivery = await findRecapDelivery(input.db, input.ownerId, input.deliveryId);
  if (!delivery) return null;
  if (delivery.status === "delivered" || delivery.status === "suppressed") return delivery;
  const queued = await updateRecapDelivery(input.db, input.ownerId, delivery.id, { status: "queued", availableAt: Date.now() });
  return sendDelivery({ ...input, delivery: queued ?? delivery });
}

async function enqueue(queue: DeliveryQueue | null | undefined, message: DeliveryQueueMessage): Promise<void> {
  if (!queue) return;
  try {
    await queue.send(message);
  } catch (error) {
    // The D1 row stays queued, so the next delivery run picks it up.
    log("error", "delivery_enqueue_failed", {
      deliveryId: message.deliveryId,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    });
  }
}

/**
 * Run the post-processing delivery: render the recap, create one row per approved recipient, enqueue
 * every row and send it. A second run reuses the recap version, the rows and their keys.
 */
export async function runRecapDelivery(input: RecapWorkflowInput): Promise<RecapDeliveryResult> {
  // A deletion tombstones the workspace before any step; a recap never sends for a deleted workspace.
  const workspace = await findWorkspace(input.db, input.ownerId, input.workspaceId);
  if (!workspace || workspace.deletedAt !== null) {
    log("info", "recap_fenced", { meetingId: input.meetingId });
    return { version: 0, deliveries: [], sent: 0, failed: 0, fenced: true };
  }
  const version = await ensureRecapVersion(input);
  const approved = await listApprovedRecipientEmails(input.db, input.ownerId, input.meetingId);
  const owner = approved.length === 0 ? await findUserById(input.db, input.ownerId) : null;
  const recipients = approved.length > 0 ? approved : owner ? [owner.email] : [];
  const queue = input.queue ?? input.env.DELIVERY_QUEUE ?? null;
  const now = input.now?.() ?? Date.now();

  const queued: RecapDelivery[] = [];
  for (const recipientEmail of recipients) {
    const sendIntentId = sendIntentIdFor(input.meetingId, version, recipientEmail);
    const existing = await findRecapDeliveryByIntent(input.db, input.ownerId, input.meetingId, version, recipientEmail, sendIntentId);
    const row =
      existing ??
      (await createRecapDelivery(input.db, {
        ownerId: input.ownerId,
        workspaceId: input.workspaceId,
        meetingId: input.meetingId,
        recapVersion: version,
        recipientEmail: recipientEmail.trim().toLowerCase(),
        sendIntentId,
        status: "queued",
        attempts: 0,
        availableAt: now,
      }));
    queued.push(row);
    await enqueue(queue, {
      deliveryId: row.id,
      ownerId: input.ownerId,
      meetingId: input.meetingId,
      recapVersion: version,
      recipientEmail: row.recipientEmail,
      sendIntentId: row.sendIntentId,
    });
  }

  let sent = 0;
  let failed = 0;
  const deliveries: RecapDelivery[] = [];
  for (const row of queued) {
    const updated = await sendDelivery({ db: input.db, env: input.env, ownerId: input.ownerId, delivery: row, provider: input.provider });
    if (updated) deliveries.push(updated);
    if (updated?.status === "accepted" || updated?.status === "delivered") sent += 1;
    else if (updated?.status === "failed") failed += 1;
  }
  log("info", "recap_dispatch", { meetingId: input.meetingId, version, count: deliveries.length });
  return { version, deliveries, sent, failed };
}

/** The deliveries of one meeting, owner scoped, for a caller that shows the recap tab. */
export async function meetingDeliveries(db: D1Database, ownerId: string, meetingId: string): Promise<RecapDelivery[]> {
  return listRecapDeliveriesForMeeting(db, ownerId, meetingId);
}
