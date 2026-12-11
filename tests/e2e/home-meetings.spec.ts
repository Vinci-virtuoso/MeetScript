// S-10 Home (default, first-run, empty, loading, error, sample) and S-13 Meetings (default, empty,
// no-results, loading, error, long-list, offline). Every state is forced with mocked responses at
// 390 px and 1280 px, axe runs on each render, the filters keep their values in the URL, the public
// Sample meeting link points at /sample, and one screenshot per screen, state and viewport is the
// ticket evidence (no inline style attribute, no native select).
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/017", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const NOW = Date.now();
const DAY = 86_400_000;
const daysAgo = (days: number, hour = 10): number => {
  const value = new Date(NOW - days * DAY);
  value.setHours(hour, 0, 0, 0);
  return value.getTime();
};
const TODAY_AT_14 = (() => {
  const value = new Date(NOW);
  value.setHours(14, 0, 0, 0);
  return value.getTime();
})();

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
};

const HOME_DEFAULT = {
  firstRun: false,
  continueCard: {
    meetingId: "mtg-1",
    title: "Product design review",
    status: "ready",
    occurredAt: daysAgo(2),
    durationSeconds: 1920,
    access: "private",
    lines: [
      { kind: "Decision", text: "Keep recording controls at the top of the meeting, including on mobile.", seconds: 204 },
      { kind: "Action", text: "Share the updated recording controls prototype.", seconds: 221 },
    ],
  },
  recentMeetings: [
    { id: "m-2", title: "Engineering weekly sync", occurredAt: daysAgo(5), durationSeconds: 2820, access: "workspace", status: "partial" },
    { id: "m-3", title: "Customer research debrief", occurredAt: daysAgo(6), durationSeconds: 3480, access: "workspace", status: "ready" },
    { id: "m-4", title: "Quarterly planning with the Lisbon and Nairobi field teams: hiring, onboarding and the 2027 regional budget", occurredAt: daysAgo(7), durationSeconds: 6840, access: "workspace", status: "processing" },
    { id: "m-5", title: "Vendor security review", occurredAt: daysAgo(8), durationSeconds: null, access: "private", status: "auth_required" },
  ],
  openActions: [
    { id: "a-1", title: "Test evidence links with five participants", ownerName: "Maya Okafor", dueAt: daysAgo(-2, 17), meetingId: "m-2", seconds: 668 },
    { id: "a-2", title: "Review the partial recording recovery flow", ownerName: "Dmitri Volkov", dueAt: daysAgo(-5, 17), meetingId: "m-3", seconds: 1335 },
    { id: "a-3", title: "Share the updated recording controls prototype", ownerName: null, dueAt: null, meetingId: "mtg-1", seconds: 221 },
  ],
  nextOccurrence: { id: "occ-1", title: "Design crit: onboarding flow v3", startsAt: TODAY_AT_14, timeZone: "GMT" },
  pendingInvitations: [
    { id: "inv-1", fromName: "Priya Raman", summary: "Design crit: onboarding flow v3 - today 14:00", receivedAt: NOW - 3 * 60_000 },
    { id: "inv-2", fromName: "Tomas Oyelaran-Whitfield", summary: "Customer interview: Halvorsen Logistics - Thu 16:00", receivedAt: NOW - DAY },
  ],
  usage: { capturedSeconds: 24720, limitSeconds: 120000 },
};

const HOME_EMPTY = {
  firstRun: false,
  continueCard: null,
  recentMeetings: [],
  openActions: [],
  nextOccurrence: null,
  pendingInvitations: [],
  usage: { capturedSeconds: 0, limitSeconds: 120000 },
};

const HOME_FIRST_RUN = { ...HOME_EMPTY, firstRun: true };

const MEETING_ROWS = [
  { id: "m-1", title: "Product design review", occurredAt: daysAgo(2), durationSeconds: 1920, access: "private", status: "ready" },
  { id: "m-2", title: "Engineering weekly sync", occurredAt: daysAgo(5), durationSeconds: 2820, access: "workspace", status: "partial" },
  { id: "m-3", title: "Customer research debrief", occurredAt: daysAgo(6), durationSeconds: 3480, access: "workspace", status: "ready" },
  { id: "m-4", title: "Quarterly planning with the Lisbon and Nairobi field teams: hiring, onboarding and the 2027 regional budget", occurredAt: daysAgo(7), durationSeconds: 6840, access: "workspace", status: "processing" },
  { id: "m-5", title: "Vendor security review", occurredAt: daysAgo(8), durationSeconds: null, access: "private", status: "auth_required" },
  { id: "m-6", title: "Hiring loop calibration", occurredAt: daysAgo(9), durationSeconds: 1500, access: "private", status: "ready" },
];

const LONG_ROWS = Array.from({ length: 25 }, (_, index) => ({
  id: `long-${index + 1}`,
  title: `Meeting ${String(index + 1).padStart(2, "0")}`,
  occurredAt: daysAgo(index + 1),
  durationSeconds: 1800 + index * 60,
  access: index % 3 === 0 ? "workspace" : "private",
  status: index % 7 === 0 ? "failed" : index % 5 === 0 ? "processing" : "ready",
}));

type Page = import("@playwright/test").Page;

async function expectNoSeriousViolations(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
}

async function expectCleanMarkup(page: Page): Promise<void> {
  const html = await page.content();
  expect(html).not.toContain("<select");
  expect(html).not.toContain('style="');
}

async function signedIn(page: Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }) }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "user-1", email: EMAIL, createdAt: JOINED } }) }),
  );
  await page.route("**/api/agent", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ agent: AGENT }) }),
  );
}

function json(page: Page, path: string, body: unknown, status = 200, delay?: Promise<void>): Promise<unknown> {
  return page.route(path, async (route) => {
    if (delay) await delay;
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
}

async function shot(page: Page, screen: string, state: string, viewport: string): Promise<void> {
  // Grow the viewport to the page height first, so the sticky dock and sidebar sit at the bottom of
  // the capture instead of over the first screen.
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/017/${screen}-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("the public nav points Sample meeting at /sample", async ({ page }) => {
      await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
      await page.goto("/");
      const link = page.getByRole("link", { name: "Sample meeting" }).first();
      await expect(link).toHaveAttribute("href", "/sample");
    });

    test("S-10 default: the continue card, recent minutes, open actions, next occurrence and usage", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/home", HOME_DEFAULT);
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Good (morning|afternoon|evening), Maya\./);
      await expect(page.getByRole("heading", { name: "Product design review" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Engineering weekly sync" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Test evidence links with five participants" })).toBeVisible();
      await expect(page.getByText("Design crit: onboarding flow v3").first()).toBeVisible();
      await expect(page.getByText(/412 of 2,000 minutes/)).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "default", viewport.name);
    });

    test("S-10 first-run: the one next step with the agent address", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/home", HOME_FIRST_RUN);
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "first-run");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Your agent is ready, Maya\./);
      await expect(page.getByRole("heading", { name: "Invite it from your calendar" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Paste a Meet link" })).toBeVisible();
      await expect(page.locator("#main").getByText(AGENT.address).first()).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "first-run", viewport.name);
    });

    test("S-10 empty: no meetings yet, with the one next action", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/home", HOME_EMPTY);
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { name: "No meetings yet" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Scheduled" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Open actions" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "empty", viewport.name);
    });

    test("S-10 loading: the skeleton matches the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await json(page, "**/api/home", HOME_DEFAULT, 200, gate);
      try {
        await page.goto("/app");
        await expect(page.getByRole("status").filter({ hasText: "Loading your notebook" })).toBeVisible();
        await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "loading");
        await expectCleanMarkup(page);
        await expectNoSeriousViolations(page);
        await shot(page, "S-10", "loading", viewport.name);
      } finally {
        release();
      }
      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "default");
    });

    test("S-10 error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/home", { error: "unavailable", message: "The notebook is temporarily unavailable." }, 503);
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load your notebook." })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "error", viewport.name);

      await page.unroute("**/api/home");
      await json(page, "**/api/home", HOME_DEFAULT);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "default");
    });

    test("S-10 sample: the labelled sample meeting with a receipt", async ({ page }) => {
      await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
      await page.goto("/sample");

      await expect(page.getByRole("heading", { level: 1, name: "A meeting, with receipts." })).toBeVisible();
      await expect(page.getByText("Sample meeting - not a live recording.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Product design review" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Source: 03:24 in the transcript of the sample" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Sign up" }).first()).toHaveAttribute("href", /\/sign-in\?intent=signup/);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "sample", viewport.name);
    });

    test("S-13 default: the list with date, duration, status and access, 25 a page with a count", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/meetings**", { rows: MEETING_ROWS, nextCursor: "cursor-page-2", count: 48 });
      await page.goto("/app/meetings");

      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "ready");
      await expect(page.getByRole("heading", { level: 1, name: "Meetings" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Product design review" })).toHaveAttribute("href", "/app/meetings/m-1");
      await expect(page.getByText("32 min")).toBeVisible();
      await expect(page.getByText("Minutes ready").first()).toBeVisible();
      await expect(page.getByText("Showing 1-6 of 48 meetings")).toBeVisible();
      await expect(page.getByRole("link", { name: "Page 2" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-13", "default", viewport.name);
    });

    test("S-13 empty: no meetings yet, with the one next action", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/meetings**", { rows: [], nextCursor: null, count: 0 });
      await page.goto("/app/meetings");

      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { name: "No meetings yet" })).toBeVisible();
      await expect(page.getByText(/When your agent attends a meeting/)).toBeVisible();
      await expect(page.getByRole("link", { name: "Join meeting" }).first()).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-13", "empty", viewport.name);
    });

    test("S-13 no-results: the filter is named, the URL keeps it and Clear filters restores the list", async ({ page }) => {
      await signedIn(page);
      await page.route("**/api/meetings**", async (route) => {
        const url = new URL(route.request().url());
        const filtered = url.searchParams.get("q") === "Halvorsen";
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(filtered ? { rows: [], nextCursor: null, count: 48 } : { rows: MEETING_ROWS, nextCursor: null, count: 48 }),
        });
      });
      await page.goto("/app/meetings?q=Halvorsen&status=failed");

      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "no-results");
      await expect(page.getByRole("heading", { name: 'No meetings match "Halvorsen" with Failed' })).toBeVisible();
      await expect(page.getByLabel("Search meetings")).toHaveValue("Halvorsen");
      await expect(page.getByRole("button", { name: "Failed", pressed: true })).toBeVisible();
      await expect(page).toHaveURL(/q=Halvorsen/);
      await expect(page).toHaveURL(/status=failed/);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-13", "no-results", viewport.name);

      await page.getByRole("button", { name: "Clear filters" }).click();
      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "ready");
      await expect(page.getByRole("link", { name: "Product design review" })).toBeVisible();
      await expect(page).not.toHaveURL(/q=Halvorsen/);
    });

    test("S-13 loading: the skeleton rows match the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await json(page, "**/api/meetings**", { rows: MEETING_ROWS, nextCursor: null, count: 6 }, 200, gate);
      try {
        await page.goto("/app/meetings");
        await expect(page.getByRole("status").filter({ hasText: "Loading meetings" })).toBeVisible();
        await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "loading");
        await expectCleanMarkup(page);
        await expectNoSeriousViolations(page);
        await shot(page, "S-13", "loading", viewport.name);
      } finally {
        release();
      }
      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "ready");
    });

    test("S-13 error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/meetings**", { error: "unavailable", message: "The meetings are temporarily unavailable." }, 503);
      await page.goto("/app/meetings");

      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load meetings." })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-13", "error", viewport.name);

      await page.unroute("**/api/meetings**");
      await json(page, "**/api/meetings**", { rows: MEETING_ROWS, nextCursor: null, count: 6 });
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "ready");
      await expect(page.getByRole("link", { name: "Product design review" })).toBeVisible();
    });

    test("S-13 long-list: 25 rows a page, the count and the page links", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/meetings**", { rows: LONG_ROWS, nextCursor: "cursor-page-2", count: 2431 });
      await page.goto("/app/meetings");

      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "ready");
      await expect(page.getByText("Showing 1-25 of 2,431 meetings")).toBeVisible();
      await expect(page.getByRole("link", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("link", { name: "Page 2" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Page 98" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-13", "long-list", viewport.name);
    });

    test("S-13 offline: the bar above the cached rows with the time they were loaded", async ({ page }) => {
      await signedIn(page);
      let offline = false;
      await page.route("**/api/meetings**", async (route) => {
        if (offline) return route.abort("internetdisconnected");
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ rows: MEETING_ROWS, nextCursor: null, count: 6 }) });
      });
      await page.goto("/app/meetings");
      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "ready");

      offline = true;
      await page.context().setOffline(true);
      await page.getByRole("button", { name: "Partial", exact: true }).click();

      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "offline");
      await expect(page.getByText(/You are offline\. These meetings were loaded at \d{2}:\d{2}/)).toBeVisible();
      await expect(page.getByRole("link", { name: "Product design review" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-13", "offline", viewport.name);
      await page.context().setOffline(false);
    });

    test("S-13 offline with no data: the offline bar above the empty layout", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/api/meetings**", async (route) => {
        await gate;
        await route.abort("internetdisconnected");
      });
      // Go offline only once the island has hydrated and asked for the meetings: offline any
      // earlier and its own JavaScript cannot load (a slow machine under the full suite).
      const asked = page.waitForRequest("**/api/meetings**");
      await page.goto("/app/meetings");
      await asked;
      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "loading");
      await page.context().setOffline(true);
      release();

      await expect(page.getByTestId("meetings-island")).toHaveAttribute("data-state", "offline");
      await expect(page.getByText("You are offline. Meetings will load when you reconnect.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "No meetings yet" })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await page.context().setOffline(false);
    });
  });
}
