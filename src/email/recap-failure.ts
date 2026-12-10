// The owner's recap failure notification. It is the one operational email the product sends besides
// the recap itself and it exists only when the owner turned the opt-in on: one message per failed
// recap, with the cause and a link to the delivery settings where Retry lives. The idempotency key
// is the failed delivery's id, so a retried queue message inside the provider's 24 hour window
// delivers one email instead of one per attempt.
import type { EmailMessage } from "./provider.js";

export interface RecapFailureNotice {
  to: string;
  meetingTitle: string;
  recipientEmail: string;
  cause: string;
  /** The absolute origin of the app, so the link works from a mail client. */
  origin: string;
  deliveryId: string;
}

/** Where Retry lives for a failed recap. */
export const RECAP_RETRY_PATH = "/app/settings/delivery";

export function recapFailureIdempotencyKey(deliveryId: string): string {
  return `recap-failure:${deliveryId}`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The failure notification: what could not be sent, to whom, why and where to retry it. */
export function recapFailureMessage(notice: RecapFailureNotice): EmailMessage {
  const retryUrl = `${notice.origin.replace(/\/+$/, "")}${RECAP_RETRY_PATH}`;
  const subject = `A recap for ${notice.meetingTitle} could not be sent`;
  const text = [
    `The recap for ${notice.meetingTitle} could not be sent to ${notice.recipientEmail}.`,
    `The provider answered: ${notice.cause}`,
    `Open the delivery settings to retry the send: ${retryUrl}`,
    "You are receiving this because you turned on recap failure emails on your account page.",
  ].join("\n\n");
  const html = [
    "<h1>Recap not sent</h1>",
    `<p>The recap for ${escapeHtml(notice.meetingTitle)} could not be sent to ${escapeHtml(notice.recipientEmail)}.</p>`,
    `<p>The provider answered: ${escapeHtml(notice.cause)}</p>`,
    `<p><a href="${escapeHtml(retryUrl)}">Open the delivery settings to retry the send</a></p>`,
    "<p>You are receiving this because you turned on recap failure emails on your account page.</p>",
  ].join("");
  return { to: notice.to, subject, html, text, idempotencyKey: recapFailureIdempotencyKey(notice.deliveryId) };
}
