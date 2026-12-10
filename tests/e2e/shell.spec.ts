// The app shell: the SEO head, the public nav in its signed-out and signed-in states, the footer
// theme switch, the 404 page, and the crawlable surface. Every screen state is checked at 390, 768
// and 1280 px with axe; the not-found and landing screenshots are the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { PAGES, SITE } from "../../src/site";
import { expect, test } from "./fixtures";

mkdirSync("evidence/012", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 900 },
];

async function expectNoSeriousViolations(page: import("@playwright/test").Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
}

async function signedOut(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
}

async function signedIn(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }),
    }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: { id: "user-1", email: "ana@example.com" } }),
    }),
  );
}

test("every page carries one title, a description, a canonical and the Open Graph tags", async ({ page }) => {
  await signedOut(page);
  for (const path of ["/", "/about", "/privacy", "/terms", "/sample", "/this-path-does-not-exist"]) {
    const response = await page.goto(path);
    if (path === "/this-path-does-not-exist") expect(response?.status()).toBe(404);
    const head = await page.evaluate(() => {
      const get = (selector: string) => document.head.querySelector(selector)?.getAttribute("content") ?? "";
      const link = document.head.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";
      return {
        titles: document.head.querySelectorAll("title").length,
        title: document.title,
        description: get('meta[name="description"]'),
        canonical: link,
        ogTitle: get('meta[property="og:title"]'),
        ogDescription: get('meta[property="og:description"]'),
        ogImage: get('meta[property="og:image"]'),
        ogUrl: get('meta[property="og:url"]'),
      };
    });
    expect(head.titles).toBe(1);
    expect(head.title.length).toBeGreaterThan(0);
    expect(head.description.length).toBeGreaterThan(0);
    expect(head.canonical).toMatch(/^https?:\/\//);
    expect(head.ogTitle.length).toBeGreaterThan(0);
    expect(head.ogDescription.length).toBeGreaterThan(0);
    expect(head.ogImage).toBe(`${SITE.origin}/og.png`);
    expect(head.ogUrl).toMatch(/^https?:\/\//);
  }
});

for (const viewport of VIEWPORTS) {
  test.describe(`the shell at ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("skip link, public nav, theme switch and axe", async ({ page }) => {
      await signedOut(page);
      await page.goto("/");
      await expect(page.getByTestId("account-signed-out")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // The skip link is the first focusable element and moves focus to the main region.
      await page.keyboard.press("Tab");
      const skip = page.getByRole("link", { name: "Skip to content" });
      await expect(skip).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#main$/);
      await expect(page.locator("#main")).toBeFocused();
      await page.locator("#main").evaluate((element) => (element as HTMLElement).blur());

      await expect(page.getByRole("link", { name: "Sign up" })).toBeVisible();
      if (viewport.width < 1200) {
        await page.getByRole("button", { name: "Open the menu" }).click();
        await expect(page.getByRole("button", { name: "Close the menu" })).toHaveAttribute("aria-expanded", "true");
        const signIn = page.getByRole("link", { name: "Sign in", exact: true }).first();
        await expect(signIn).toBeVisible();
        if (viewport.width >= 768) await expect(signIn).toBeVisible();
        await page.getByRole("button", { name: "Close the menu" }).click();
        await expect(page.getByRole("button", { name: "Open the menu" })).toHaveAttribute("aria-expanded", "false");
      } else {
        await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "How it works" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
      }

      await expect(page.locator("select")).toHaveCount(0);
      await page.mouse.move(0, 0);
      await expectNoSeriousViolations(page);

      if (viewport.name !== "tablet") {
        await page.screenshot({ path: `evidence/012/S-1-default-${viewport.name}.png`, fullPage: true });
      }

      const theme = page.getByTestId("theme-switch");
      await expect(theme).toHaveAttribute("data-ready", "true");
      await page.getByRole("button", { name: "Dark" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expectNoSeriousViolations(page);

      // The mockup's dark state is the System choice under a dark color scheme.
      await page.getByRole("button", { name: "System" }).click();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
      expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("system");
      await page.emulateMedia({ colorScheme: "dark" });
      if (viewport.name !== "tablet") {
        await page.screenshot({ path: `evidence/012/S-1-default-${viewport.name}-dark.png`, fullPage: true });
      }
      await page.emulateMedia({ colorScheme: "light" });
    });
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`the signed-in nav at ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("shows the app links and the account menu", async ({ page }) => {
      await signedIn(page);
      await page.goto("/");
      await expect(page.getByTestId("account-signed-in")).toBeVisible();
      await expect(page.getByTestId("account-menu")).toBeVisible();
      await expect(page.getByRole("link", { name: "Sign up" })).toHaveCount(0);
      if (viewport.width >= 1200) {
        await expect(page.getByRole("link", { name: "Meetings" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Inbox" })).toBeVisible();
      } else {
        await expect(page.getByRole("link", { name: "Open your notebook" })).toBeVisible();
      }
      await page.getByTestId("account-trigger").click();
      const menu = page.getByRole("menu", { name: "Account" });
      await expect(menu.getByRole("menuitem", { name: "Account", exact: true })).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "Your agent" })).toBeVisible();
      await expectNoSeriousViolations(page);
    });
  });
}

test("the theme choice holds on the next page and System removes it", async ({ page }) => {
  await signedOut(page);
  await page.goto("/");
  const theme = page.getByTestId("theme-switch");
  await expect(theme).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/about");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // The switch only answers after its island hydrates on the new page; a click before that is lost.
  await expect(page.getByTestId("theme-switch")).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "System" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});

for (const viewport of [VIEWPORTS[0]!, VIEWPORTS[2]!]) {
  test.describe(`the not-found page at ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("answers 404 and offers the landing and sign in", async ({ page }) => {
      await signedOut(page);
      const response = await page.goto("/this-page-is-not-here");
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "This page is not here." })).toBeVisible();
      await expect(page.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
      await expect(page.getByRole("link", { name: "Sign in with a different email" })).toHaveAttribute(
        "href",
        /^\/sign-in/,
      );
      await expectNoSeriousViolations(page);
      await page.screenshot({ path: `evidence/012/S-5-default-${viewport.name}.png`, fullPage: true });
      await page.getByTestId("theme-switch").scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: "Dark" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.getByRole("button", { name: "System" }).click();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.screenshot({ path: `evidence/012/S-5-default-${viewport.name}-dark.png`, fullPage: true });
      await page.emulateMedia({ colorScheme: "light" });
    });
  });
}

test("the sitemap, robots.txt and og.png are served", async ({ request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()["content-type"]).toContain("application/xml");
  const xml = await sitemap.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
  expect(locs).toEqual(PAGES.filter((page) => page.sitemap).map((page) => `${SITE.origin}${page.path}`));

  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(robots.headers()["content-type"]).toContain("text/plain");
  const robotsText = await robots.text();
  expect(robotsText).toContain(`Sitemap: ${SITE.origin}/sitemap.xml`);
  for (const path of ["/app", "/account", "/api", "/auth"]) {
    expect(robotsText).toContain(`Disallow: ${path}`);
  }

  const og = await request.get("/og.png");
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toContain("image/png");
  expect((await og.body()).length).toBeGreaterThan(1000);

  const unknown = await request.get("/api/no-such-route");
  expect(unknown.status()).toBe(404);
  expect(await unknown.json()).toMatchObject({ error: "not_found" });
});
