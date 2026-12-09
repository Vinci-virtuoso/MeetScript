// FR-MAIL-3: the local mail peek. GET /api/dev/mail answers the dev transport's outbox when
// DEV_MAIL_PEEK is "1" (only the top level local config sets it) and 404 not_found in any deploy
// env, so a preview or production visitor can never read a login code from it.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../src/server/app.js";
import { clearDevOutbox } from "../../src/email/dev.js";
import { createEmailProvider } from "../../src/email/index.js";

const ORIGIN = "http://127.0.0.1:8787";

async function call(path: string, bindings: Record<string, unknown> = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`), { ...env, ...bindings } as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  clearDevOutbox();
});

describe("GET /api/dev/mail", () => {
  it("answers the last dev message locally when DEV_MAIL_PEEK is 1, without the html", async () => {
    await createEmailProvider({ EMAIL_FROM: "MeetScript <login@meetscript.local>" }).send({
      to: "Ana@Example.com",
      subject: "Your MeetScript code",
      html: "<p>123456</p>",
      text: "Your code is 123456",
    });
    const response = await call("/api/dev/mail?to=ana@example.com", { DEV_MAIL_PEEK: "1" });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { messages: { to: string; subject: string; text: string; html?: string }[] };
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0]!.to).toBe("ana@example.com");
    expect(body.messages[0]!.text).toBe("Your code is 123456");
    expect(body.messages[0]!.html).toBeUndefined();
  });

  it("answers 404 not_found in a deploy env, which does not set DEV_MAIL_PEEK", async () => {
    const response = await call("/api/dev/mail?to=ana@example.com", { DEV_MAIL_PEEK: undefined });
    expect(response.status).toBe(404);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.error).toBe("not_found");
    expect(body.messages).toBeUndefined();
  });
});
