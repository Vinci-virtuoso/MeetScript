// Security regression: a code in the last 60 s of its lifetime must still count wrong attempts.
// Workers KV rejects expirationTtl below 60, so loginbase's attempt write used to throw, return
// 500 and leave the code usable. These tests seed AUTH_KV directly with an old issuedAt, then drive
// the real web routes to prove the attempts, burn, expiry and TTL invariants.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../src/server/app.js";
import { findOrCreateUser } from "../../src/db/index.js";
import { clearDevOutbox } from "../../src/email/dev.js";

const ORIGIN = "http://127.0.0.1:8787";
const CODE_TTL_SECONDS = 600;
const KV_MIN_TTL_SECONDS = 60;

let counter = 0;
let ip = "203.0.113.1";

beforeEach(() => {
  counter += 1;
  ip = `192.0.2.${counter % 250}`;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  clearDevOutbox();
});

type Bindings = Record<string, unknown>;

async function call(path: string, init: RequestInit = {}, bindings: Bindings = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (init.method && init.method !== "GET" && !headers.has("Origin")) headers.set("Origin", ORIGIN);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", ip);
  const response = await worker.fetch(
    new Request(`${ORIGIN}${path}`, { ...init, headers }),
    { ...env, ...bindings } as never,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

const post = (path: string, body: unknown, init: RequestInit = {}, bindings: Bindings = {}) =>
  call(path, { ...init, method: "POST", body: JSON.stringify(body) }, bindings);

function wrongCode(real: string): string {
  return String((Number(real) + 1) % 1000000).padStart(6, "0");
}

interface StoredCode {
  code: string;
  attempts: number;
  issuedAt: number;
}

async function seedCode(kv: KVNamespace, key: string, code: string, ageMs: number): Promise<void> {
  const record: StoredCode = { code, attempts: 0, issuedAt: Date.now() - ageMs };
  await kv.put(key, JSON.stringify(record), { expirationTtl: KV_MIN_TTL_SECONDS });
}

async function readStored(kv: KVNamespace, key: string): Promise<StoredCode | null> {
  const raw = await kv.get(key);
  return raw ? (JSON.parse(raw) as StoredCode) : null;
}

interface KvWrite {
  key: string;
  expirationTtl: number | undefined;
}

function recordingKv(
  kv: KVNamespace,
  options: { failAttemptPut?: boolean } = {},
): { kv: KVNamespace; writes: KvWrite[] } {
  const writes: KvWrite[] = [];
  const wrapped = {
    get: (key: string, opts?: unknown) => kv.get(key, opts as never),
    put: async (
      key: string,
      value: string,
      opts?: { expirationTtl?: number; expiration?: number; metadata?: unknown },
    ) => {
      writes.push({ key, expirationTtl: opts?.expirationTtl });
      if (options.failAttemptPut && key.startsWith("code:")) {
        let attempts = 0;
        try {
          attempts = Number((JSON.parse(value) as { attempts?: number }).attempts ?? 0);
        } catch {
          attempts = 0;
        }
        if (attempts > 0) throw new Error("simulated attempt-counter write failure");
      }
      return kv.put(key, value, opts);
    },
    delete: (key: string) => kv.delete(key),
    list: (opts?: unknown) => kv.list(opts as never),
    getWithMetadata: (key: string, opts?: unknown) => kv.getWithMetadata(key, opts as never),
  } as unknown as KVNamespace;
  return { kv: wrapped, writes };
}

describe("email code attempt counting in the final minute", () => {
  it("counts five wrong sign-in codes with 50 s left, burns the code and rejects the real code", async () => {
    const email = `ttl-signin-${counter}@example.com`;
    const real = "246810";
    const key = `code:${email}`;
    await seedCode(env.AUTH_KV, key, real, (CODE_TTL_SECONDS - 50) * 1000);

    const wrong = wrongCode(real);
    const answers: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const response = await post("/auth/web/code/verify", { email, code: wrong });
      answers.push(response.status);
      expect(response.status).not.toBe(500);
    }
    expect(answers.slice(0, 4)).toEqual([400, 400, 400, 400]);
    expect(answers[4]).toBe(429);

    const stored = await readStored(env.AUTH_KV, key);
    expect(stored === null || stored.attempts >= 5).toBe(true);
    expect(stored).toBeNull();

    const realAnswer = await post("/auth/web/code/verify", { email, code: real });
    expect(realAnswer.status).not.toBe(200);
    expect(((await realAnswer.json()) as { accessToken?: string }).accessToken).toBeUndefined();
  });

  it("counts five wrong delete codes with 50 s left, keeps the user row and rejects the real code", async () => {
    const email = `ttl-delete-${counter}@example.com`;
    const { user } = await findOrCreateUser(env.DB, email);
    const token = await signAccessToken(env.JWT_SECRET!, user.id, `session-${user.id}`);
    const real = "135790";
    const key = `delete_code:${email}`;
    await seedCode(env.AUTH_KV, key, real, (CODE_TTL_SECONDS - 50) * 1000);

    const wrong = wrongCode(real);
    const answers: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const response = await post(
        "/auth/account/delete",
        { code: wrong },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      answers.push(response.status);
      expect(response.status).not.toBe(500);
    }
    expect(answers.slice(0, 4)).toEqual([400, 400, 400, 400]);
    expect(answers[4]).toBe(429);
    expect(await readStored(env.AUTH_KV, key)).toBeNull();

    const realAnswer = await post(
      "/auth/account/delete",
      { code: real },
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(realAnswer.status).not.toBe(204);
    expect(realAnswer.status).not.toBe(200);
    const row = await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(user.id).first<{ id: string }>();
    expect(row?.id).toBe(user.id);
  });

  it("rejects a sign-in code whose issuedAt is 600 s or older and issues no access token", async () => {
    const email = `ttl-expired-${counter}@example.com`;
    const real = "112233";
    const key = `code:${email}`;
    await seedCode(env.AUTH_KV, key, real, CODE_TTL_SECONDS * 1000);

    const response = await post("/auth/web/code/verify", { email, code: real });
    expect(response.status).not.toBe(200);
    expect(((await response.json()) as { accessToken?: string }).accessToken).toBeUndefined();
    expect(await readStored(env.AUTH_KV, key)).toBeNull();
  });

  it("passes an expirationTtl of at least 60 to AUTH_KV.put for a code with 50 s left", async () => {
    const email = `ttl-clamp-${counter}@example.com`;
    const real = "445566";
    const key = `code:${email}`;
    const recording = recordingKv(env.AUTH_KV);
    const bindings = { AUTH_KV: recording.kv };
    await seedCode(env.AUTH_KV, key, real, (CODE_TTL_SECONDS - 50) * 1000);

    const response = await post("/auth/web/code/verify", { email, code: wrongCode(real) }, {}, bindings);
    expect(response.status).toBe(400);

    const codeWrites = recording.writes.filter((write) => write.key === key);
    expect(codeWrites).toHaveLength(1);
    expect(codeWrites[0]!.expirationTtl).toBeGreaterThanOrEqual(KV_MIN_TTL_SECONDS);
    const stored = await readStored(env.AUTH_KV, key);
    expect(stored?.attempts).toBe(1);
  });

  it("deletes the code when the attempt-counter write fails, so the real code no longer signs in", async () => {
    const email = `ttl-writefail-${counter}@example.com`;
    const real = "778899";
    const key = `code:${email}`;
    const failing = recordingKv(env.AUTH_KV, { failAttemptPut: true });
    const bindings = { AUTH_KV: failing.kv };
    await seedCode(env.AUTH_KV, key, real, (CODE_TTL_SECONDS - 50) * 1000);

    await post("/auth/web/code/verify", { email, code: wrongCode(real) }, {}, bindings);
    expect(await readStored(env.AUTH_KV, key)).toBeNull();

    const realAnswer = await post("/auth/web/code/verify", { email, code: real }, {}, bindings);
    expect(realAnswer.status).not.toBe(200);
    expect(((await realAnswer.json()) as { accessToken?: string }).accessToken).toBeUndefined();
  });

  it("still signs in with the real code after four wrong codes when 300 s remain", async () => {
    const email = `ttl-control-${counter}@example.com`;
    const real = "998877";
    const key = `code:${email}`;
    await seedCode(env.AUTH_KV, key, real, (CODE_TTL_SECONDS - 300) * 1000);

    const wrong = wrongCode(real);
    for (let i = 0; i < 4; i += 1) {
      const response = await post("/auth/web/code/verify", { email, code: wrong });
      expect(response.status).toBe(400);
    }

    const response = await post("/auth/web/code/verify", { email, code: real });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { accessToken?: string };
    expect(body.accessToken?.split(".")).toHaveLength(3);
  });
});
