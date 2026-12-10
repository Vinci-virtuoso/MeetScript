// S-11 Account with the product content of FR-12: the agent card (name, address, status and the
// default workspace) beside the profile, and the recap failure email opt-in. Every state is forced
// with mocked responses at 390 px and 1280 px, axe runs on each render, the rendered page carries no
// inline style attribute and no native select, and one screenshot per state is the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/027", { recursive: true });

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
  revision: 3,
  recapFailureEmail: true,
};

/** A new account: the opt-in has never been stored, so the server answers false. */
const AGENT_NEW = { ...AGENT, revision: 1, recapFailureEmail: false };

const SESSIONS = {
  sessions: [
    { id: "s-1", createdAt: NOW - 3_600_000, lastUsedAt: NOW - 60_000, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0", current: true },
    { id: "s-2", createdAt: NOW - 2 * 86_400_000, lastUsedAt: NOW - 2 * 3_600_000, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", current: false },
    { id: "s-3", createdAt: NOW - 20 * 86_400_000, lastUsedAt: NOW - 6 * 86_400_000, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", current: false },
  ],
};

type Page = import("@playwright/test").Page;

async function expectNoSeriousViolations(page: Page): Promise<void> {
  // A bottom pass first: a target inside the sticky phone dock is not reachable from the top.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(60);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(0, 0);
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

function json(page: Page, path: string, body: unknown, status = 200): Promise<unknown> {
  return page.route(path, (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  // Grow the viewport to the page height first, so the sticky dock and sidebar sit at the bottom of
  // the capture instead of over the first screen, and scroll back to the top for the header.
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/027/S-11-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("default: the agent card with its name, address and status, and the recap failure opt-in", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT });
      await json(page, "**/api/me/sessions", SESSIONS);
      await page.goto("/account");

      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();

      // The agent card sits beside the profile and carries the name, the address and the status.
      const card = page.getByTestId("agent-card");
      await expect(card.getByRole("heading", { name: "Your agent" })).toBeVisible();
      await expect(card.getByText(AGENT.displayName)).toBeVisible();
      await expect(card.getByText(AGENT.address)).toBeVisible();
      await expect(card.getByText("Ready", { exact: true })).toBeVisible();
      await expect(card.getByText("Default workspace")).toBeVisible();
      await expect(card.getByText("Product team")).toBeVisible();
      await expect(card.getByRole("link", { name: /Manage your agent/ })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();

      // The switch is the opt-in and its name describes the on state.
      const toggleSwitch = page.getByRole("switch", { name: "Email me when a recap cannot be sent" });
      await expect(toggleSwitch).toHaveAttribute("aria-checked", "true");
      await expect(page.getByText("One email per failed recap, with the cause and a link to retry. Nothing else.")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "default", viewport.name);
    });

    test("the recap failure opt-in starts off for a new account and PATCH stores it", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT_NEW });
      await json(page, "**/api/me/sessions", SESSIONS);

      const bodies: unknown[] = [];
      let stored = false;
      await page.route("**/api/agent/prefs", async (route) => {
        bodies.push(JSON.parse(route.request().postData() ?? "{}"));
        stored = true;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prefs: { recapFailureEmail: true } }) });
      });

      await page.goto("/account");
      const toggleSwitch = page.getByRole("switch", { name: "Email me when a recap cannot be sent" });
      await expect(toggleSwitch).toHaveAttribute("aria-checked", "false");
      await shot(page, "prefs-off", viewport.name);

      await toggleSwitch.click();
      await expect(toggleSwitch).toHaveAttribute("aria-checked", "true");
      expect(stored).toBe(true);
      expect(bodies).toEqual([{ recapFailureEmail: true }]);

      // The stored value survives a reload, because the page reads it back from GET /api/agent.
      await page.unroute("**/api/agent");
      await json(page, "**/api/agent", { agent: { ...AGENT_NEW, recapFailureEmail: true, revision: 2 } });
      await page.reload();
      await expect(page.getByRole("switch", { name: "Email me when a recap cannot be sent" })).toHaveAttribute("aria-checked", "true");
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
    });

    test("a failed prefs write keeps the switch off and offers Try again", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT_NEW });
      await json(page, "**/api/me/sessions", SESSIONS);
      await json(page, "**/api/agent/prefs", { error: "unavailable", message: "The setting is temporarily unavailable." }, 503);

      await page.goto("/account");
      const toggleSwitch = page.getByRole("switch", { name: "Email me when a recap cannot be sent" });
      await expect(toggleSwitch).toHaveAttribute("aria-checked", "false");
      await toggleSwitch.click();

      await expect(page.getByRole("alert").filter({ hasText: "Unable to save the email notification setting" })).toBeVisible();
      await expect(toggleSwitch).toHaveAttribute("aria-checked", "false");

      await page.unroute("**/api/agent/prefs");
      await page.route("**/api/agent/prefs", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prefs: { recapFailureEmail: true } }) }),
      );
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(toggleSwitch).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("alert").filter({ hasText: "Unable to save the email notification setting" })).toHaveCount(0);
    });

    test("loading: the skeleton and the status label", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT });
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
        await shot(page, "loading", viewport.name);
      } finally {
        release();
      }
      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "default");
    });

    test("error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT });
      await json(page, "**/api/me/sessions", { error: "unavailable", message: "The device list is temporarily unavailable." }, 503);
      await page.goto("/account");

      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load your account." })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);

      await page.unroute("**/api/me/sessions");
      await json(page, "**/api/me/sessions", SESSIONS);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("account-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByText("Firefox on macOS")).toBeVisible();
    });
  });
}
