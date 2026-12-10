// FR-MOTION-4 honest return loops in the built product. Home opens on the object the user worked on
// last, or on the live capture when one runs, and the browser Back button leaves it. The recap
// failure reminder is a switch on Account that is off until the user turns it on and sends nothing
// from the browser. A recap source link opens the one meeting read-only behind email verification,
// with the product's primary action and no audio. The motion check reads the build (and the source
// for the one rule the build cannot attribute to a file) for every forbidden pattern: no exit-intent
// popup, no beforeunload outside a form, no confirm-shaming copy, no fake scarcity or live counter.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const NOW = Date.now();

const AGENT = {
  id: "agent-1",
  displayName: "MeetScript - recording",
  address: "7k2q9f@agent.meetscript.app",
  status: "ready",
  defaultWorkspaceId: "ws-1",
  defaultWorkspaceName: "Product team",
  organizerPolicyId: null,
  revision: 1,
  createdAt: JOINED,
  recapFailureEmail: false,
};

const SESSIONS = {
  sessions: [
    {
      id: "s-1",
      createdAt: NOW - 3_600_000,
      lastUsedAt: NOW - 60_000,
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0",
      current: true,
    },
  ],
};

/** Home with a capture in progress: the continue card is the live meeting, not the saved one. */
const HOME_LIVE = {
  firstRun: false,
  continueCard: {
    meetingId: "mtg-live",
    title: "Design crit: onboarding flow v3",
    status: "recording",
    occurredAt: NOW - 6 * 60_000,
    durationSeconds: null,
    access: "private",
    lines: [],
  },
  recentMeetings: [],
  openActions: [],
  nextOccurrence: null,
  pendingInvitations: [],
  usage: { capturedSeconds: 1920, limitSeconds: 120000 },
};

/** Home with no capture: the last saved meeting is ready to continue. */
const HOME_SAVED = {
  ...HOME_LIVE,
  continueCard: {
    meetingId: "mtg-saved",
    title: "Product design review",
    status: "ready",
    occurredAt: NOW - 2 * 86_400_000,
    durationSeconds: 1920,
    access: "private",
    lines: [{ kind: "Decision", text: "Keep recording controls at the top of the meeting.", seconds: 204 }],
  },
};

const GUEST = {
  meeting: {
    id: "m-1",
    title: "Product design review",
    occurredAt: NOW - 2 * 86_400_000,
    durationSeconds: 1920,
    access: "private",
    status: "ready",
  },
  minutes: {
    version: 1,
    transcriptVersion: 1,
    createdAt: NOW - 86_400_000,
    body: {
      summary: "The team kept the recording controls visible and approved the recap send.",
      sections: [
        {
          kind: "Decisions",
          claims: [{ text: "Keep the recording controls visible at the top of every meeting.", sources: [{ seconds: 204, segmentId: "seg-1" }] }],
        },
      ],
    },
  },
  transcript: {
    transcript: { version: 1, language: "en", model: "whisper-large-v3", createdAt: NOW - 86_400_000 },
    segments: [
      { id: "seg-1", sequence: 1, startsMs: 204_000, endsMs: 210_000, speaker: "Maya Okafor", text: "Keep the recording controls visible at the top." },
    ],
    highlight: null,
  },
  viewerEmail: "priya.raman@fennellabs.io",
  sharedBy: "Maya Okafor",
  canReadTranscript: true,
};

type Page = import("@playwright/test").Page;

async function expectNoSeriousViolations(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
}

async function signedIn(page: Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }) }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "user-1", email: EMAIL, createdAt: JOINED } }) }),
  );
}

function json(page: Page, path: string, body: unknown, status = 200): Promise<unknown> {
  return page.route(path, (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("loop 1: the continue card is the live capture when one runs, and Back leaves it", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/home", HOME_LIVE);
      await json(page, "**/api/agent", { agent: AGENT });
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByText("Live capture", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Design crit: onboarding flow v3" })).toBeVisible();
      await expect(page.getByText("Recording", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: /Open the live meeting/ })).toBeVisible();
      // The card never invents cited lines for a capture in progress.
      await expect(page.getByText("Keep recording controls at the top of the meeting.")).toHaveCount(0);

      await expectNoSeriousViolations(page);

      // The browser Back button always works: no history trap keeps the user on the meeting.
      await page.route("**/api/meetings/**", (route) =>
        route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found", message: "There is no meeting with this id." }) }),
      );
      await page.getByRole("link", { name: "Design crit: onboarding flow v3" }).click();
      await expect(page).toHaveURL(/\/app\/meetings\/mtg-live/);
      await page.goBack();
      await expect(page).toHaveURL(/\/app$/);
      await expect(page.getByText("Live capture", { exact: true })).toBeVisible();
    });

    test("loop 1: the continue card is the meeting the user worked on last", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/home", HOME_SAVED);
      await json(page, "**/api/agent", { agent: AGENT });
      await page.goto("/app");

      await expect(page.getByText("Continue where you left off", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Product design review", exact: true })).toBeVisible();
      await expect(page.getByText("Minutes ready", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: /Open the minutes/ })).toBeVisible();
      await expect(page.getByText("Keep recording controls at the top of the meeting.")).toBeVisible();
      await expectNoSeriousViolations(page);
    });

    test("loop 2: the reminder is off until the user turns it on, and no mail request leaves the browser", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT });
      await json(page, "**/api/me/sessions", SESSIONS);

      const bodies: unknown[] = [];
      await page.route("**/api/agent/prefs", async (route) => {
        const body = JSON.parse(route.request().postData() ?? "{}") as { recapFailureEmail?: boolean };
        bodies.push(body);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ prefs: { recapFailureEmail: body.recapFailureEmail === true } }),
        });
      });

      const requests: string[] = [];
      page.on("request", (request) => requests.push(request.url()));

      await page.goto("/account");
      const reminder = page.getByRole("switch", { name: "Email me when a recap cannot be sent" });
      await expect(reminder).toHaveAttribute("aria-checked", "false");
      await expect(page.getByText("One email per failed recap, with the cause and a link to retry. Nothing else.")).toBeVisible();

      await reminder.click();
      await expect(reminder).toHaveAttribute("aria-checked", "true");
      await reminder.click();
      await expect(reminder).toHaveAttribute("aria-checked", "false");
      expect(bodies).toEqual([{ recapFailureEmail: true }, { recapFailureEmail: false }]);

      // Nothing sends mail from the page: the notification is the server's job after a real failure.
      expect(requests.filter((url) => /\/api\/dev\/mail|mailysend|resend|\/api\/mail/i.test(url))).toEqual([]);
      await expectNoSeriousViolations(page);
    });

    test("loop 3: a source link opens one meeting read-only with the primary action and no audio", async ({ page }) => {
      await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
      const guestCalls: string[] = [];
      await page.route("**/api/guest/meetings/m-1**", (route) => {
        guestCalls.push(route.request().url());
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(GUEST) });
      });
      const apiCalls: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/api/meetings/")) apiCalls.push(request.url());
      });

      await page.goto("/app/meetings/m-1?guest=1&grant=source-token");
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "guest");

      // The grant is what opens the one meeting; the page never asks for the owner route.
      expect(guestCalls).toHaveLength(1);
      expect(new URL(guestCalls[0]!).searchParams.get("grant")).toBe("source-token");
      expect(apiCalls).toEqual([]);

      await expect(page.getByText("Shared with you by Maya Okafor. Read-only.")).toBeVisible();
      await expect(page.getByText("priya.raman@fennellabs.io")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: "Product design review" })).toBeVisible();
      const primary = page.getByRole("link", { name: "Get your meeting agent" });
      await expect(primary).toBeVisible();
      await expect(primary).toHaveAttribute("href", "/sign-in?intent=signup");
      await expect(page.getByText("Audio and other meetings are not shared.")).toBeVisible();
      expect(await page.locator("audio").count()).toBe(0);
      await expect(page.getByRole("navigation", { name: "Notebook" })).toHaveCount(0);

      await expectNoSeriousViolations(page);
    });
  });
}

test.describe("the motion check", () => {
  const root = process.cwd();

  function walk(dir: string): string[] {
    const files: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) files.push(...walk(path));
      else files.push(path);
    }
    return files;
  }

  const FORBIDDEN: Array<{ rule: string; pattern: RegExp }> = [
    { rule: "exit-intent popup", pattern: /exit[-_ ]?intent/i },
    { rule: "confirm-shaming copy", pattern: /no thanks[,! ]+(i|we) (like|love) paying/i },
    { rule: "confirm-shaming copy", pattern: /i(?:'| a)m not interested in saving/i },
    { rule: "confirm-shaming copy", pattern: /stay (unproductive|disorganized|behind)/i },
    { rule: "fake scarcity", pattern: /only \d+ (left|spots|seats|places)/i },
    { rule: "fake scarcity", pattern: /(hurry[,! ]|last chance|limited time|act now)/i },
    { rule: "fake live counter", pattern: /\d+ (people|users|others) (are )?(viewing|looking|watching)/i },
  ];

  test("the build has no exit-intent popup, no shaming copy and no fake scarcity or live counter", () => {
    const buildFiles = walk(join(root, "dist")).filter((file) => /\.(js|mjs|html|css|json)$/.test(file));
    expect(buildFiles.length).toBeGreaterThan(0);

    const hits: string[] = [];
    for (const file of buildFiles) {
      const text = readFileSync(file, "utf8");
      for (const { rule, pattern } of FORBIDDEN) {
        if (pattern.test(text)) hits.push(`${rule}: ${relative(root, file)}`);
      }
    }
    expect(hits).toEqual([]);
  });

  test("no beforeunload listener sits outside a form with unsaved input", () => {
    const sourceFiles = walk(join(root, "src")).filter((file) => /\.(ts|tsx|js|jsx|astro)$/.test(file));
    const listeners = sourceFiles.filter((file) => readFileSync(file, "utf8").includes("beforeunload"));
    const outsideForms = listeners.filter((file) => {
      const path = relative(root, file);
      return !(/\/components\/[^/]+Form\.tsx$/.test(path) || path.startsWith("src/components/forms/"));
    });
    expect(outsideForms).toEqual([]);
  });
});
