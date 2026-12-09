// The seam's choice of transport and its one contract: app code sends through
// createEmailProvider(env) and the env picks Mailysend, Resend or the dev log.
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearDevOutbox, devOutbox } from "./dev.js";
import { createEmailProvider, emailTransport, parseFrom } from "./index.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  clearDevOutbox();
});

describe("email seam", () => {
  it("parses the from header", () => {
    expect(parseFrom("MeetScript <noreply@mail.divineweb.co>")).toEqual({
      name: "MeetScript",
      email: "noreply@mail.divineweb.co",
    });
    expect(parseFrom("login@meetscript.local")).toEqual({ name: "", email: "login@meetscript.local" });
    expect(parseFrom(undefined).email).toBe("login@meetscript.local");
  });

  it("picks mailysend only with a key and an https url, then resend, then dev", () => {
    expect(emailTransport({ MAILYSEND_API_KEY: "k", MAILYSEND_API_URL: "https://m.example.com" })).toBe("mailysend");
    expect(emailTransport({ MAILYSEND_API_KEY: "k", MAILYSEND_API_URL: "http://m.example.com" })).toBe("dev");
    expect(emailTransport({ MAILYSEND_API_URL: "https://m.example.com" })).toBe("dev");
    expect(emailTransport({ RESEND_API_KEY: "r" })).toBe("resend");
    expect(emailTransport({})).toBe("dev");
  });

  it("createEmailProvider posts to <url>/v1/emails with the Bearer key and the idempotency key", async () => {
    const fetchMock = vi.fn(async () => new Response('{"id":"em_1"}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = createEmailProvider({
      EMAIL_FROM: "MeetScript <noreply@mail.divineweb.co>",
      MAILYSEND_API_KEY: "ms_key",
      MAILYSEND_API_URL: "https://sei-mailysend.tropos.workers.dev/",
    });
    await provider.send({
      to: "ana@example.com",
      subject: "Your minutes are ready",
      html: "<p>Minutes</p>",
      text: "Minutes",
      idempotencyKey: "recap/1",
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://sei-mailysend.tropos.workers.dev/v1/emails");
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer ms_key");
    expect(headers["idempotency-key"]).toBe("recap/1");
    expect(JSON.parse(init.body as string)).toMatchObject({ to: ["ana@example.com"], subject: "Your minutes are ready" });
  });

  it("createEmailProvider falls back to Resend when only RESEND_API_KEY is set", async () => {
    const fetchMock = vi.fn(async () => new Response('{"id":"em_1"}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = createEmailProvider({
      EMAIL_FROM: "MeetScript <noreply@mail.divineweb.co>",
      RESEND_API_KEY: "rs_key",
    });
    await provider.send({ to: "ana@example.com", subject: "Your code", html: "<p>1</p>", text: "1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer rs_key");
    // A login code has no idempotency key: every send must be a new message.
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBeUndefined();
  });

  it("dev transport logs one line without the body and keeps the message", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    await createEmailProvider({ EMAIL_FROM: "MeetScript <login@meetscript.local>" }).send({
      to: "Ana@Example.com",
      subject: "Your code",
      html: "<p>123456</p>",
      text: "Your code is 123456\nIt expires in 10 minutes.",
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(spy.mock.calls[0]![0]));
    expect(line.msg).toBe("email_dev");
    expect(line.to).toBe("ana@example.com");
    expect(line.firstLine).toBe("Your code is 123456");
    expect(line.html).toBeUndefined();
    expect(devOutbox("ana@example.com")).toHaveLength(1);
    expect(devOutbox("ben@example.com")).toHaveLength(0);
  });
});
