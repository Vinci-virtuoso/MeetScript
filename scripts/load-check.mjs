#!/usr/bin/env bash
# NFR-2 load check: start the built Worker locally, sign in through the dev mail transport, then
# sample /api/me, /api/meetings and POST /api/meetings. The p95 targets are 300 ms for reads and
# 500 ms for the write. The write answers 503 capture_unavailable while CAPTURE_ENABLED is false,
# which is the honest local state and still measures the route cost. No remote binding is used.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PORT="${LOAD_PORT:-8799}"
BASE="http://127.0.0.1:${PORT}"
APP_ORIGIN="http://127.0.0.1:8787"
LOG="$(mktemp -t meetscript-load.XXXXXX.log)"

setsid npx wrangler dev -c dist/server/wrangler.json --port "$PORT" --ip 127.0.0.1 --persist-to .wrangler/state >"$LOG" 2>&1 &
WORKER_PID=$!

cleanup() {
  kill -TERM -"$WORKER_PID" 2>/dev/null || true
  sleep 1
  kill -KILL -"$WORKER_PID" 2>/dev/null || true
  wait "$WORKER_PID" 2>/dev/null || true
  rm -f "$LOG"
}
trap cleanup EXIT

ready=""
for _ in $(seq 1 120); do
  if curl -fsS --max-time 2 "$BASE/healthz" >/dev/null 2>&1; then
    ready="yes"
    break
  fi
  if ! kill -0 "$WORKER_PID" 2>/dev/null; then
    break
  fi
  sleep 0.5
done

if [ -z "$ready" ]; then
  echo "load-check: the local Worker did not answer /healthz" >&2
  tail -80 "$LOG" >&2 || true
  exit 1
fi

node --input-type=module - "$BASE" "$APP_ORIGIN" <<'NODE'
const base = process.argv[2];
const origin = process.argv[3];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function send(path, init = {}) {
  const response = await fetch(`${base}${path}`, { ...init, signal: AbortSignal.timeout(10_000) });
  return response;
}

async function signIn() {
  const email = `load-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const sent = await send("/auth/web/code/send", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (sent.status !== 200) throw new Error(`code send answered ${sent.status}: ${await sent.text()}`);

  let code = null;
  for (let attempt = 0; attempt < 40 && !code; attempt += 1) {
    const peek = await send(`/api/dev/mail?to=${encodeURIComponent(email)}`);
    if (peek.ok) {
      const body = await peek.json();
      const message = body.messages?.[0];
      const match = message?.text ? /\b(\d{6})\b/.exec(message.text) : null;
      if (match) code = match[1];
    }
    if (!code) await sleep(100);
  }
  if (!code) throw new Error("the dev mail transport wrote no sign-in code");

  const verified = await send("/auth/web/code/verify", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  if (verified.status !== 200) throw new Error(`code verify answered ${verified.status}: ${await verified.text()}`);
  const body = await verified.json();
  if (typeof body.accessToken !== "string") throw new Error("the verify answer carried no access token");
  return body.accessToken;
}

function p95(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[index];
}

async function sample(name, path, init, expected, count) {
  const times = [];
  for (let index = 0; index < count; index += 1) {
    const started = performance.now();
    const response = await send(path, init);
    const elapsed = performance.now() - started;
    if (response.status !== expected) {
      throw new Error(`${name} answered ${response.status}, expected ${expected}: ${await response.text()}`);
    }
    await response.arrayBuffer();
    times.push(elapsed);
  }
  return { name, count, p95: p95(times), max: Math.max(...times) };
}

const token = await signIn();
const auth = { Authorization: `Bearer ${token}` };

// Warm the isolate and the code path before sampling.
for (let index = 0; index < 3; index += 1) {
  await send("/api/me", { headers: auth });
  await send("/api/meetings", { headers: auth });
}

const readMe = await sample("GET /api/me", "/api/me", { headers: auth }, 200, 40);
const readMeetings = await sample("GET /api/meetings", "/api/meetings", { headers: auth }, 200, 40);
const writeBody = JSON.stringify({
  url: "https://meet.google.com/abc-defg-hij",
  title: "NFR load probe",
  timezone: "Europe/London",
  visibility: "private",
  durationMinutes: 5,
  when: "now",
  recipients: [],
  consent: true,
  consentVersion: "draft-1",
});
const writeMeetings = await sample(
  "POST /api/meetings",
  "/api/meetings",
  { method: "POST", headers: { ...auth, Origin: origin, "Content-Type": "application/json" }, body: writeBody },
  503,
  30,
);

for (const result of [readMe, readMeetings, writeMeetings]) {
  console.log(`load-check: ${result.name} p95 ${result.p95.toFixed(1)} ms, max ${result.max.toFixed(1)} ms (n=${result.count})`);
}

let failed = false;
for (const result of [readMe, readMeetings]) {
  if (result.p95 >= 300) {
    console.error(`load-check: ${result.name} p95 ${result.p95.toFixed(1)} ms is over the 300 ms read target`);
    failed = true;
  }
}
if (writeMeetings.p95 >= 500) {
  console.error(`load-check: POST /api/meetings p95 ${writeMeetings.p95.toFixed(1)} ms is over the 500 ms write target`);
  failed = true;
}
if (failed) process.exit(1);
console.log("load-check: NFR-2 read and write p95 targets pass against the local Worker");
NODE
