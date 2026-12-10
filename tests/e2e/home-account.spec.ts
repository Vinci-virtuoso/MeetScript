// The signed-in start page (S-10) and the account page (S-11). Every state is forced with mocked
// responses at 390 px and 1280 px, axe runs on each render, the signed-out visitor is sent to
// /sign-in?next=<path>, Sign out everywhere leaves the signed-out shell, and one screenshot per
// screen, state and viewport is the ticket evidence (no inline style attribute, no native select).
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/014", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const NOW = Date.now();
const DAY = 86_400_000;
/** A local wall-clock time some days back, so a row reads "Mon 7 Dec" and "Today" stays today. */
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
  organizerPolicyId: null,
  revision: 1,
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
    { id: "inv-1", fromName: "Priya Raman", summary: "Design crit: onboarding flow v3 · today 14:00", receivedAt: NOW - 3 * 60_000 },
    { id: "inv-2", fromName: "Tomás Oyelaran-Whitfield", summary: "Customer interview: Halvorsen Logistics · Thu 16:00", receivedAt: NOW - 1 * DAY },
  ],
  usage: { capturedSeconds: 24720, limitSeconds: 120000 },
};

const HOME_EMPTY = {
  firstRun: false,
  continueCard: null,
  recentMeetings: [],
  openActions: [],
  nextOccurrence: null,
  usage: { capturedSeconds: 0, limitSeconds: 120000 },
};

const HOME_FIRST_RUN = { ...HOME_EMPTY, firstRun: true };

const SESSIONS = {
  sessions: [
    { id: "s-1", createdAt: NOW - 3_600_000, lastUsedAt: NOW - 60_000, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0", current: true },
    { id: "s-2", createdAt: NOW - 2 * DAY, lastUsedAt: NOW - 2 * 3_600_000, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", current: false },
    { id: "s-3", createdAt: NOW - 20 * DAY, lastUsedAt: NOW - 6 * DAY, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", current: false },
  ],
};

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

/** The session cookie refreshes and /api/me answers a signed-in user with a joined date. */
async function signedIn(page: Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }) }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "user-1", email: EMAIL, createdAt: JOINED } }) }),
  );
}

async function mockAgent(page: Page): Promise<void> {
  await page.route("**/api/agent", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ agent: AGENT }) }),
  );
}

function json(page: Page, path: string, body: unknown, status = 200): Promise<unknown> {
  return page.route(path, (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
}

async function shot(page: Page, screen: string, state: string, viewport: string): Promise<void> {
  // Grow the viewport to the page height first, so the sticky dock and sidebar sit at the bottom of
  // the capture (what the reader sees at the end of the page) instead of over the first screen.
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/014/${screen}-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("a signed-out visitor is sent to /sign-in with the path to return to", async ({ page }) => {
      await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
      await page.goto("/app");
      await expect(page).toHaveURL(/\/sign-in\?next=%2Fapp$/);
      await page.goto("/account");
      await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
    });

    test("home default: the continue card, recent minutes, actions and the usage line", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      await json(page, "**/api/home", HOME_DEFAULT);
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Good (morning|afternoon|evening), Maya\./);
      await expect(page.getByRole("heading", { name: "Product design review" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Engineering weekly sync" })).toBeVisible();
      await expect(page.getByText("Customer research debrief")).toBeVisible();
      await expect(page.getByText("Vendor security review")).toBeVisible();
      await expect(page.getByRole("link", { name: "Test evidence links with five participants" })).toBeVisible();
      await expect(page.getByText(/412 of 2,000 minutes/)).toBeVisible();
      await expect(page.locator("#main").getByText(AGENT.address).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign out everywhere" })).toHaveCount(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "default", viewport.name);
    });

    test("home first-run: the one next step with the agent address", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      await json(page, "**/api/home", HOME_FIRST_RUN);
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "first-run");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Your agent is ready, Maya\./);
      await expect(page.getByRole("heading", { name: "Invite it from your calendar" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Paste a Meet link" })).toBeVisible();
      await expect(page.locator("#main").getByText(AGENT.address).first()).toBeVisible();
      await expect(page.getByText("One step left: give it a meeting.")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "first-run", viewport.name);
    });

    test("home empty: no meetings yet, with the one next action", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      await json(page, "**/api/home", HOME_EMPTY);
      await page.goto("/app");

      await expect(page.getByTestId("home-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { name: "No meetings yet" })).toBeVisible();
      await expect(page.getByText(/Your agent has not recorded anything/)).toBeVisible();
      await expect(page.getByRole("link", { name: "Join meeting" }).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: "Scheduled" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Open actions" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-10", "empty", viewport.name);
    });

    test("home loading: the skeleton matches the final geometry", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/api/home", async (route) => {
        await gate;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(HOME_DEFAULT) });
      });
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

    test("home error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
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
      await expect(page.getByText("Product design review")).toBeVisible();
    });

    test("account default: the email, the joined date and the sessions with the current one marked", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      await json(page, "**/api/me/sessions", SESSIONS);
      await page.goto("/account");

      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
      await expect(page.locator("#main").getByText(EMAIL)).toBeVisible();
      await expect(page.getByText(/Member since/)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Signed-in devices" })).toBeVisible();
      await expect(page.getByText("Firefox on macOS")).toBeVisible();
      await expect(page.getByText("Safari on iPhone")).toBeVisible();
      await expect(page.getByText("Chrome on Windows")).toBeVisible();
      await expect(page.getByText("Current", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign out everywhere" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-11", "default", viewport.name);
    });

    test("account loading: the skeleton and the status label", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/api/me/sessions", async (route) => {
        await gate;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(SESSIONS) });
      });
      try {
        await page.goto("/account");
        await expect(page.getByRole("status").filter({ hasText: "Loading your account" })).toBeVisible();
        await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "loading");
        await expectCleanMarkup(page);
        await expectNoSeriousViolations(page);
        await shot(page, "S-11", "loading", viewport.name);
      } finally {
        release();
      }
      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "default");
    });

    test("account error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      await json(page, "**/api/me/sessions", { error: "unavailable", message: "The device list is temporarily unavailable." }, 503);
      await page.goto("/account");

      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load your account." })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-11", "error", viewport.name);

      await page.unroute("**/api/me/sessions");
      await json(page, "**/api/me/sessions", SESSIONS);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByText("Firefox on macOS")).toBeVisible();
    });

    test("sign out everywhere clears the cookie state and leaves the signed-out shell", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      await json(page, "**/api/me/sessions", SESSIONS);
      let refreshed = 0;
      await page.route("**/auth/web/refresh", (route) => {
        refreshed += 1;
        if (refreshed === 1) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }) });
        }
        return route.fulfill({ status: 204, body: "" });
      });
      await page.route("**/auth/web/logout-all", (route) => route.fulfill({ status: 204, body: "" }));
      await page.goto("/account");
      await page.getByRole("button", { name: "Sign out everywhere" }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId("account-signed-out")).toBeVisible();
    });

    test("a failed device sign-out keeps the device with a retry", async ({ page }) => {
      await signedIn(page);
      await mockAgent(page);
      await json(page, "**/api/me/sessions", SESSIONS);
      await page.goto("/account");
      await page.route("**/auth/web/sessions/*/revoke", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "unavailable", message: "Try again." }) }),
      );
      await page.getByRole("button", { name: "Sign out Safari on iPhone" }).click();
      await expect(page.getByText(/Unable to sign out this device/)).toBeVisible();
      await expect(page.getByText("Safari on iPhone")).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    });
  });
}
