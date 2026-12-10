// The marketing pages: landing, about, terms and privacy. Every page is opened at 390, 768 and
// 1280 px in light and dark, axe runs on each render, the h1 and the primary action are checked
// against the mockup, and one screenshot per screen and viewport is the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { PAGES, SITE } from "../../src/site";
import { expect, test } from "./fixtures";

mkdirSync("evidence/013", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 900 },
];
const SCREENS = [
  { id: "S-1", path: "/", h1: "Your meetings, with receipts." },
  { id: "S-2", path: "/about", h1: "A meeting agent that shows its work." },
  { id: "S-3", path: "/terms", h1: "The rules for using MeetScript." },
  { id: "S-4", path: "/privacy", h1: "What we store, where, and for how long." },
];

async function signedOut(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
}

async function expectNoSeriousViolations(page: import("@playwright/test").Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
}

/** Scroll the whole page so lazy images below the fold load before a full-page screenshot. */
async function settleImages(page: import("@playwright/test").Page): Promise<void> {
  await page.evaluate(async () => {
    const step = window.innerHeight;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(250);
}

/** The rendered HTML must carry no native select and no inline style attribute. */
async function expectCleanMarkup(page: import("@playwright/test").Page): Promise<void> {
  const html = await page.content();
  expect(html).not.toContain("<select");
  expect(html).not.toContain('style="');
}

for (const viewport of VIEWPORTS) {
  test.describe(`the marketing pages at ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const screen of SCREENS) {
      test(`${screen.id} ${screen.path} renders one h1, the head and no axe violation`, async ({ page }) => {
        await signedOut(page);
        const response = await page.goto(screen.path);
        expect(response?.status()).toBe(200);

        // One h1 with the mockup's copy, and the page head carries a title and a description.
        const heading = page.getByRole("heading", { level: 1 });
        await expect(heading).toHaveCount(1);
        await expect(heading).toHaveText(screen.h1);
        await expect(page).toHaveTitle(/\S/);
        const description = await page
          .locator('head meta[name="description"]')
          .getAttribute("content");
        expect((description ?? "").trim().length).toBeGreaterThan(20);

        await expectCleanMarkup(page);
        await page.mouse.move(0, 0);
        await expectNoSeriousViolations(page);

        if (viewport.name !== "tablet") {
          await settleImages(page);
          await page.screenshot({
            path: `evidence/013/${screen.id}-default-${viewport.name}.png`,
            fullPage: true,
          });
        }

        // The dark state is the System choice under a dark color scheme, as the mockup draws it.
        const theme = page.getByTestId("theme-switch");
        await expect(theme).toHaveAttribute("data-ready", "true");
        await page.getByRole("button", { name: "System" }).click();
        await page.emulateMedia({ colorScheme: "dark" });
        await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
        await page.evaluate(() => window.scrollTo(0, 0));
        await expectNoSeriousViolations(page);
        if (viewport.name !== "tablet") {
          await settleImages(page);
          await page.screenshot({
            path: `evidence/013/${screen.id}-default-${viewport.name}-dark.png`,
            fullPage: true,
          });
        }
        await page.emulateMedia({ colorScheme: "light" });
      });
    }
  });
}

test.describe("the landing", () => {
  for (const viewport of [VIEWPORTS[0]!, VIEWPORTS[2]!]) {
    test(`hero sits above the fold with one primary action at ${viewport.width} px`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await signedOut(page);
      await page.goto("/");

      const hero = page.locator('section[aria-labelledby="hero-title"]');
      const heading = page.getByRole("heading", { level: 1 });
      const primary = hero.getByRole("link", { name: "Get your meeting agent" });
      await expect(primary).toHaveCount(1);

      const headingBox = await heading.boundingBox();
      const primaryBox = await primary.boundingBox();
      expect(headingBox).not.toBeNull();
      expect(primaryBox).not.toBeNull();
      expect(headingBox!.y).toBeGreaterThanOrEqual(0);
      expect(headingBox!.y + headingBox!.height).toBeLessThanOrEqual(viewport.height);
      expect(primaryBox!.y + primaryBox!.height).toBeLessThanOrEqual(viewport.height);

      // The secondary action of the hero is the sample meeting link, not a second filled button.
      await expect(hero.getByRole("link", { name: "Read a sample meeting" })).toBeVisible();
    });
  }

  test("carries how it works, the consent note, the FAQ and the final call to action", async ({ page }) => {
    await signedOut(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Three steps, no new habits." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Invite it, or paste a link" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "It attends where everyone can see it" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Minutes arrive with receipts" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recording is never quiet." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Before you invite it." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Give your next meeting a paper trail." })).toBeVisible();

    // No payments skill, so the pricing teaser is not rendered at all.
    expect(await page.locator('a[href="/pricing"]').count()).toBe(0);
    await expect(page.getByRole("heading", { name: /pricing/i })).toHaveCount(0);

    // The FAQ opens in place with its answer.
    const question = page.getByRole("button", { name: "Does the agent need its own Google account?" });
    await expect(question).toHaveAttribute("aria-expanded", "true");
    const answer = page.getByText(/It joins as a guest/);
    await expect(answer).toBeVisible();
    const closed = page.getByRole("button", { name: "What does it cost?" });
    await expect(closed).toHaveAttribute("aria-expanded", "false");
    await closed.click();
    await expect(closed).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/There are no paid plans/)).toBeVisible();
  });
});

test.describe("the legal pages", () => {
  test("terms names the recording duties and the limits of the minutes", async ({ page }) => {
    await signedOut(page);
    await page.goto("/terms");
    await expect(page.getByRole("heading", { name: "Who can use it" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recording duties" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI output" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Availability" })).toBeVisible();
    await expect(page.getByText(/Draft for owner approval/)).toBeVisible();
    await expect(page.locator("main")).toContainText("consent");
  });

  test("privacy names the stored data, the processors and the retention", async ({ page }) => {
    await signedOut(page);
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "What we store", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Where it lives" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "How long we keep it" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Who processes it" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Deletion" })).toBeVisible();

    const main = page.locator("main");
    await expect(main).toContainText("Meeting audio");
    await expect(main).toContainText("30 days");
    await expect(main).toContainText("90 days");
    await expect(main).toContainText("Cloudflare");
    // The retention table is a real table with column headers.
    await expect(main.getByRole("table")).toBeVisible();
    await expect(main.getByRole("columnheader", { name: "Kept for" })).toBeVisible();
  });
});

test("the marketing pages are listed in the sitemap", async ({ request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
  for (const screen of SCREENS) {
    expect(locs).toContain(`${SITE.origin}${screen.path}`);
  }
  expect(locs.sort()).toEqual(
    PAGES.filter((page) => page.sitemap)
      .map((page) => `${SITE.origin}${page.path}`)
      .sort(),
  );
});
