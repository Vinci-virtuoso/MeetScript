// The email seam. Until the email skill is selected the dev transport is the only transport: it
// writes the login code to the log and keeps it for GET /api/dev/mail locally. No mail key is read
// here yet, so no local or test run can send a real message.
import { createDevEmail } from "./dev.js";
import type { EmailProvider } from "./provider.js";

export type { EmailMessage, EmailProvider } from "./provider.js";

export type EmailTransport = "dev";

export interface EmailEnv {
  EMAIL_FROM?: string;
}

/** `"Name <addr>"` or `"addr"` into the adapter's from shape. */
export function parseFrom(value: string | undefined): { email: string; name: string } {
  const raw = (value ?? "").trim();
  const match = /^(.*?)\s*<([^>]+)>$/.exec(raw);
  if (match) return { name: match[1]!.trim().replace(/^"|"$/g, ""), email: match[2]!.trim() };
  return { name: "", email: raw || "login@meetscript.local" };
}

export function emailTransport(_env: EmailEnv): EmailTransport {
  return "dev";
}

export function createEmailProvider(env: EmailEnv): EmailProvider {
  return createDevEmail(parseFrom(env.EMAIL_FROM));
}
