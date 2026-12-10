// /api/delivery: the owner's recap delivery policy and history (S-25, FR-9). The policy names the
// approved recipient lists, the sender the email seam uses, the guest link switch and the suppressed
// addresses; the history is one row per recipient send with its observed state and cause. GET and
// PATCH answer only the caller's rows: another account's policy is never returned. SQL stays in
// src/db/ and the send itself goes through the workflow in src/server/workflows/recap.ts.
import { Hono } from "hono";
import {
  DEFAULT_SENDER_POLICY,
  addDeliverySuppression,
  findDeliverySettings,
  listDeliveryHistory,
  listDeliveryPolicyLists,
  listDeliverySuppressions,
  suppressRecipientDeliveries,
  upsertDeliverySettings,
} from "../../db/index.js";
import { parseFrom } from "../../email/index.js";
import {
  DeliveryPatchSchema,
  deliveryRetryable,
  senderStatusOf,
  type DeliveryHistoryDto,
  type DeliveryPolicyDto,
  type DeliveryPolicyListDto,
} from "../../schemas/delivery.js";
import { requireUser, type AuthVariables } from "../auth/require-user.js";
import { personName } from "../dto.js";
import { ApiError, jsonResponse } from "../http.js";
import { log } from "../log.js";
import { requireCan } from "../policy.js";
import { parseBody } from "../validate.js";

export const deliveryRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

function senderFrom(env: Env): string {
  return parseFrom((env as Env & { EMAIL_FROM?: string }).EMAIL_FROM).email;
}

/** One entry per organizer: the highest list revision names the policy the page shows. */
function recipientListsDto(lists: Awaited<ReturnType<typeof listDeliveryPolicyLists>>): DeliveryPolicyListDto[] {
  const byOrganizer = new Map<string, DeliveryPolicyListDto>();
  for (const list of lists) {
    const key = list.organizerEmail ?? list.id;
    if (byOrganizer.has(key)) continue;
    byOrganizer.set(key, {
      id: list.id,
      organizerEmail: list.organizerEmail,
      organizerName: personName(list.organizerEmail) ?? "Organizer",
      recipientCount: list.recipientCount,
      version: list.version,
      recipients: list.recipients,
    });
  }
  return [...byOrganizer.values()];
}

async function payload(db: D1Database, env: Env, ownerId: string, email: string) {
  const [settings, suppressions, lists, history] = await Promise.all([
    findDeliverySettings(db, ownerId),
    listDeliverySuppressions(db, ownerId),
    listDeliveryPolicyLists(db, ownerId),
    listDeliveryHistory(db, ownerId),
  ]);
  const senderPolicy = settings?.senderPolicy ?? DEFAULT_SENDER_POLICY;
  const policy: DeliveryPolicyDto = {
    senderPolicy,
    senderStatus: senderStatusOf(senderPolicy),
    senderFrom: senderFrom(env),
    replyTo: email,
    guestLinkAccess: settings?.guestLinkAccess ?? true,
    suppressionCount: suppressions.length,
    suppressions: suppressions.map((item) => ({ email: item.email, reason: item.reason })),
    recipientLists: recipientListsDto(lists),
    revision: settings?.revision ?? 0,
  };
  const rows: DeliveryHistoryDto[] = history.map((row) => ({
    id: row.id,
    meetingId: row.meetingId,
    meetingTitle: row.meetingTitle,
    recipientEmail: row.recipientEmail,
    status: row.status,
    attempts: row.attempts,
    lastError: row.lastError,
    sentAt: row.sentAt,
    updatedAt: row.updatedAt,
    retryable: deliveryRetryable(row.status, row.lastError),
  }));
  return { policy, history: rows };
}

deliveryRoutes.get("/api/delivery", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "delivery.read", { ownerId: user.id });
  return jsonResponse(await payload(c.env.DB, c.env, user.id, user.email));
});

deliveryRoutes.patch("/api/delivery", requireUser(), async (c) => {
  const user = c.get("user");
  requireCan(user, "delivery.write", { ownerId: user.id });
  const body = await parseBody(c.req.raw, DeliveryPatchSchema);
  if (body.senderPolicy === undefined && body.guestLinkAccess === undefined && body.suppressRecipient === undefined) {
    throw new ApiError(400, "validation_error", "Send one delivery setting to change.", {
      issues: [{ path: "guestLinkAccess", message: "Send one delivery setting to change." }],
    });
  }

  if (body.senderPolicy !== undefined || body.guestLinkAccess !== undefined) {
    await upsertDeliverySettings(c.env.DB, user.id, {
      senderPolicy: body.senderPolicy,
      guestLinkAccess: body.guestLinkAccess,
    });
  }
  if (body.suppressRecipient !== undefined) {
    const email = body.suppressRecipient.trim().toLowerCase();
    await addDeliverySuppression(c.env.DB, user.id, email);
    await suppressRecipientDeliveries(c.env.DB, user.id, email);
  }
  log("info", "delivery_settings_updated", { revision: (await findDeliverySettings(c.env.DB, user.id))?.revision ?? 0 });
  return jsonResponse(await payload(c.env.DB, c.env, user.id, user.email));
});
