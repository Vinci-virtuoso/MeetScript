// The measurable NFR checks: every fast query of architecture section 4 uses an index (NFR-4), a
// row another owner holds answers 404 and a foreign-origin write answers 403 (NFR-6), and the cron
// retention pass removes audio and content on each workspace's own policy (NFR-5). The route calls
// run against the real D1 schema with migrations applied in tests/setup.ts.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { signAccessToken } from "loginbase";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAgent,
  createMinutes,
  createRecordingChunk,
  createTranscript,
  createTranscriptSegment,
  createWorkspace,
  findOrCreateUser,
} from "../../src/db/index.js";
import { purgeExpiredContent } from "../../src/db/retention.js";
import { runCron } from "../../src/server/cron.js";
import worker from "../../src/server/app.js";

const ORIGIN = "http://127.0.0.1:8787";
const DAY = 24 * 60 * 60 * 1000;

interface PlanRow {
  detail: string;
}

interface FastQuery {
  name: string;
  sql: string;
  binds: Array<string | number>;
  index: string;
}

// Architecture section 4: the queries that must stay fast at 100x, each with the index that carries it.
const FAST_QUERIES: FastQuery[] = [
  {
    name: "agent by user",
    sql: "SELECT * FROM agents WHERE user_id = ? AND owner_id = ? LIMIT 1",
    binds: ["user-1", "user-1"],
    index: "idx_agents_user_id",
  },
  {
    name: "meetings by workspace newest first",
    sql: "SELECT * FROM meetings WHERE workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
    binds: ["workspace-1", 25],
    index: "idx_meetings_cursor",
  },
  {
    name: "active meet-code dedupe",
    sql: "SELECT * FROM meetings WHERE meet_code = ? AND owner_id = ? ORDER BY created_at DESC, id DESC LIMIT 1",
    binds: ["abc-defg-hij", "user-1"],
    index: "idx_meetings_meet_code",
  },
  {
    name: "due occurrences",
    sql: "SELECT * FROM meeting_occurrences WHERE state IN ('scheduled', 'rescheduled') AND starts_at_utc <= ? ORDER BY starts_at_utc ASC LIMIT ?",
    binds: [Date.now(), 50],
    index: "idx_occurrences_due",
  },
  {
    name: "deliveries to retry",
    sql: "SELECT * FROM recap_deliveries WHERE owner_id = ? AND status = 'queued' AND available_at <= ? ORDER BY available_at ASC LIMIT ?",
    binds: ["user-1", Date.now(), 20],
    index: "idx_deliveries_retry",
  },
  {
    name: "guest grant by token hash",
    sql: "SELECT * FROM meeting_guest_grants WHERE grant_token_hash = ? LIMIT 1",
    binds: ["token-hash"],
    index: "idx_guest_grants_token",
  },
  {
    name: "transcript by meeting and version",
    sql: "SELECT * FROM transcripts WHERE workspace_id = ? AND meeting_id = ? AND version = ? LIMIT 1",
    binds: ["workspace-1", "meeting-1", 1],
    index: "idx_transcripts_meeting_version",
  },
];

async function plan(query: FastQuery): Promise<string[]> {
  const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${query.sql}`).bind(...query.binds).all<PlanRow>();
  return results.map((row) => row.detail);
}

async function call(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const method = init.method ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    if (!headers.has("Origin")) headers.set("Origin", ORIGIN);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, { ...init, method, headers }), env as never, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function count(sql: string, ...binds: Array<string | number>): Promise<number> {
  const row = await env.DB.prepare(sql).bind(...binds).first<{ n: number }>();
  return row?.n ?? 0;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("NFR-4: the section 4 fast queries use an index and never a full scan", () => {
  for (const query of FAST_QUERIES) {
    it(`${query.name} searches ${query.index}`, async () => {
      const details = await plan(query);
      expect(details.length).toBeGreaterThan(0);
      expect(details.some((detail) => /^\s*SCAN\b/i.test(detail))).toBe(false);
      expect(details.some((detail) => detail.includes(query.index))).toBe(true);
      expect(details.every((detail) => !/^\s*SCAN\b/i.test(detail))).toBe(true);
    });
  }
});

describe("NFR-6: owner scoping and the origin check at the route boundary", () => {
  it("answers 404 for a row another user owns and never leaks the row", async () => {
    const { user: owner } = await findOrCreateUser(env.DB, `nfr-owner-${Date.now()}@example.com`);
    const { user: other } = await findOrCreateUser(env.DB, `nfr-other-${Date.now()}@example.com`);
    const agent = await createAgent(env.DB, {
      ownerId: owner.id,
      userId: owner.id,
      displayName: "Owner agent",
      address: `nfr-${owner.id}@agent.meetscript.test`,
      status: "active",
      revision: 1,
    });

    const ownerToken = await signAccessToken(env.JWT_SECRET!, owner.id, `session-${owner.id}`);
    const own = await call("/api/agent", {}, ownerToken);
    expect(own.status).toBe(200);
    expect(((await own.json()) as { agent: { id: string } }).agent.id).toBe(agent.id);

    const otherToken = await signAccessToken(env.JWT_SECRET!, other.id, `session-${other.id}`);
    const refused = await call("/api/agent", {}, otherToken);
    expect(refused.status).toBe(404);
    expect(((await refused.json()) as { error: string }).error).toBe("not_found");
  });

  it("rejects a foreign-origin write with 403 forbidden_origin", async () => {
    const response = await call(
      "/api/client-errors",
      {
        method: "POST",
        headers: { Origin: "https://another-site.example" },
        body: JSON.stringify({ message: "cross-site write" }),
      },
    );
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: string }).error).toBe("forbidden_origin");
  });
});

describe("NFR-5: retention cleanup follows each workspace policy", () => {
  it("deletes old audio and old transcript content but keeps rows inside the policy", async () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const { user } = await findOrCreateUser(env.DB, `nfr-retention-${Date.now()}@example.com`);
    const workspace = await createWorkspace(env.DB, {
      ownerId: user.id,
      name: "Retention workspace",
      privacyAudioDays: 30,
      privacyContentDays: 90,
    });
    const custom = await createWorkspace(env.DB, {
      ownerId: user.id,
      name: "Short retention workspace",
      privacyAudioDays: 7,
      privacyContentDays: 14,
    });

    const oldAudio = await createRecordingChunk(env.DB, {
      ownerId: user.id,
      workspaceId: workspace.id,
      meetingId: "meeting-old-audio",
      sequence: 1,
      r2Key: `recordings/${workspace.id}/old.webm`,
      bytes: 100,
      durationMs: 1000,
    });
    const recentAudio = await createRecordingChunk(env.DB, {
      ownerId: user.id,
      workspaceId: workspace.id,
      meetingId: "meeting-recent-audio",
      sequence: 1,
      r2Key: `recordings/${workspace.id}/recent.webm`,
      bytes: 100,
      durationMs: 1000,
    });
    const shortAudio = await createRecordingChunk(env.DB, {
      ownerId: user.id,
      workspaceId: custom.id,
      meetingId: "meeting-short-audio",
      sequence: 1,
      r2Key: `recordings/${custom.id}/short.webm`,
      bytes: 100,
      durationMs: 1000,
    });

    const oldTranscript = await createTranscript(env.DB, {
      ownerId: user.id,
      workspaceId: workspace.id,
      meetingId: "meeting-old-content",
      version: 1,
      language: "en",
      model: "test",
    });
    await createTranscriptSegment(env.DB, {
      ownerId: user.id,
      workspaceId: workspace.id,
      meetingId: "meeting-old-content",
      version: 1,
      sequence: 1,
      startsMs: 0,
      endsMs: 1000,
      speaker: "Ana",
      text: "The old transcript line.",
    });
    const recentTranscript = await createTranscript(env.DB, {
      ownerId: user.id,
      workspaceId: workspace.id,
      meetingId: "meeting-recent-content",
      version: 1,
      language: "en",
      model: "test",
    });
    const oldMinutes = await createMinutes(env.DB, {
      ownerId: user.id,
      workspaceId: workspace.id,
      meetingId: "meeting-old-content",
      version: 1,
      transcriptVersion: 1,
      body: JSON.stringify({ summary: "Old minutes", lines: [] }),
    });
    const recentMinutes = await createMinutes(env.DB, {
      ownerId: user.id,
      workspaceId: workspace.id,
      meetingId: "meeting-recent-content",
      version: 1,
      transcriptVersion: 1,
      body: JSON.stringify({ summary: "Recent minutes", lines: [] }),
    });

    const age = async (table: string, id: string, createdAt: number) => {
      await env.DB.prepare(`UPDATE ${table} SET created_at = ?, updated_at = ? WHERE id = ?`).bind(createdAt, createdAt, id).run();
    };
    await age("recording_chunks", oldAudio.id, now - 31 * DAY);
    await age("recording_chunks", recentAudio.id, now - 1 * DAY);
    await age("recording_chunks", shortAudio.id, now - 8 * DAY);
    await age("transcripts", oldTranscript.id, now - 91 * DAY);
    await age("transcripts", recentTranscript.id, now - 10 * DAY);
    await age("minutes", oldMinutes.id, now - 91 * DAY);
    await age("minutes", recentMinutes.id, now - 10 * DAY);
    await env.DB.prepare("UPDATE transcript_segments SET created_at = ?, updated_at = ? WHERE meeting_id = ?")
      .bind(now - 91 * DAY, now - 91 * DAY, "meeting-old-content")
      .run();

    const result = await runCron(env as never, now);
    expect(result.retention.audioChunks).toBeGreaterThanOrEqual(2);
    expect(result.retention.transcripts).toBeGreaterThanOrEqual(1);
    expect(result.retention.minutes).toBeGreaterThanOrEqual(1);

    expect(await count("SELECT COUNT(*) AS n FROM recording_chunks WHERE id = ?", oldAudio.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM recording_chunks WHERE id = ?", recentAudio.id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM recording_chunks WHERE id = ?", shortAudio.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM transcripts WHERE id = ?", oldTranscript.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM transcripts WHERE id = ?", recentTranscript.id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM transcript_segments WHERE meeting_id = ?", "meeting-old-content")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM minutes WHERE id = ?", oldMinutes.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM minutes WHERE id = ?", recentMinutes.id)).toBe(1);

    const again = await purgeExpiredContent(env.DB, now);
    expect(again.audioChunks).toBe(0);
    expect(again.transcripts).toBe(0);
    expect(again.minutes).toBe(0);
  });
});
