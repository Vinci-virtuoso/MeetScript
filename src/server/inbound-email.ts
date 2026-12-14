import { findAgentByInboundAddress } from "../db/agents.js";
import { ingestInvitation } from "../db/inbox.js";
import { findUserById } from "../db/users.js";
import { can } from "../policy/can.js";
import { log } from "./log.js";

type InboundMessage = Pick<ForwardableEmailMessage, "to" | "rawSize" | "raw" | "setReject">;
const MAX_BYTES = 25 * 1024 * 1024;

export async function handleInboundEmail(message: InboundMessage, env: Env, _ctx: ExecutionContext): Promise<void> {
  if (message.rawSize > MAX_BYTES) {
    log("warn", "inbound_email", { outcome: "too_large" });
    message.setReject("Message too large");
    return;
  }
  try {
    // Route on the envelope recipient, never the MIME To or attendee headers.
    const agent = await findAgentByInboundAddress(env.DB, message.to.toLowerCase());
    if (!agent || !can(await findUserById(env.DB, agent.userId), "inbox.write", agent)) {
      log("warn", "inbound_email", { outcome: "unmapped" });
      message.setReject("Address does not exist");
      return;
    }
    const raw = await new Response(message.raw).text();
    const { invitation, created } = await ingestInvitation(env.DB, {
      ownerId: agent.ownerId, agentId: agent.id, raw, receivedAt: Date.now(), provenance: { kind: "unknown" },
    });
    log("info", "invitation_received", { outcome: created ? "stored" : "duplicate", agentId: agent.id, invitationId: invitation.id });
  } catch {
    // Parser and database errors may contain message content. Never log their text.
    log("error", "inbound_email", { outcome: "failed" });
    message.setReject("Unable to process message");
  }
}
