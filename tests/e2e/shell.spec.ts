// The frontend foundation: the shell, its controls, the theme switch and the error boundary.
// Every state is checked at 390 and 1280 px with axe, and each viewport gets a light and a dark
// screenshot under evidence/004. The error boundary is forced with the shell probe island.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/004", { recursive: true });

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
];

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function expectNoSeriousViolations(page: import("@playwright/test").Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
}

for (const viewport of VIEWPORTS) {
  test.describe(`shell at ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("skip link, theme switch and accessible shell", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // The skip link is the first focusable element and moves focus to the main region.
      await page.keyboard.press("Tab");
      const skip = page.getByRole("link", { name: "Skip to content" });
      await expect(skip).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#main$/);
      await expect(page.locator("#main")).toBeFocused();

      const theme = page.getByTestId("theme-switch");
      await expect(theme).toHaveAttribute("data-ready", "true");
      await page.getByRole("button", { name: "Light" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

      const light = await page.evaluate(() => ({
        token: getComputedStyle(document.documentElement).getPropertyValue("--color-bg").trim(),
        body: getComputedStyle(document.body).backgroundColor,
        htmlClass: document.documentElement.className,
      }));
      expect(light.token).toBe("#f4efe6");
      expect(light.htmlClass).not.toContain("dark");

      await expectNoSeriousViolations(page);
      await page.screenshot({ path: `evidence/004/shell-default-${viewport.name}.png`, fullPage: true });

      if (viewport.name === "mobile") {
        // Every interactive control on the phone layout is at least 44 px tall.
        const controls = await page.evaluate(() => {
          const nodes = document.querySelectorAll<HTMLElement>(
            "header a[href], header button, main a[href], main button, main input, main select, main textarea, footer a[href], footer button",
          );
          return Array.from(nodes)
            .filter((node) => {
              const style = getComputedStyle(node);
              const rect = node.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden";
            })
            .map((node) => ({
              label: (node.getAttribute("aria-label") || node.textContent || node.tagName).trim().slice(0, 40),
              height: Math.round(node.getBoundingClientRect().height),
            }));
        });
        expect(controls.length).toBeGreaterThan(0);
        expect(controls.filter((control) => control.height < 44)).toEqual([]);
      }

      await page.getByRole("button", { name: "Dark" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      const dark = await page.evaluate(() => ({
        token: getComputedStyle(document.documentElement).getPropertyValue("--color-bg").trim(),
        body: getComputedStyle(document.body).backgroundColor,
        htmlClass: document.documentElement.className,
      }));
      expect(dark.token).toBe("#15120f");
      expect(dark.body).not.toBe(light.body);
      expect(dark.htmlClass).not.toContain("dark");

      await expectNoSeriousViolations(page);
      await page.screenshot({ path: `evidence/004/shell-default-${viewport.name}-dark.png`, fullPage: true });

      // System removes the explicit theme again.
      await page.getByRole("button", { name: "System" }).click();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
      expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("system");
    });
  });
}

test("an island that throws reports once and leaves the page working", async ({ page }) => {
  const reports: Array<Record<string, unknown>> = [];
  await page.route("**/api/client-errors", async (route) => {
    reports.push((await route.request().postDataJSON()) as Record<string, unknown>);
    await route.fulfill({ status: 204, body: "" });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?probe=throw");

  await expect(page.getByText("This part of the page stopped working.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect.poll(() => reports.length, { timeout: 5000 }).toBe(1);
  expect(reports[0]).toMatchObject({ component: "ShellProbe" });

  // The rest of the page still works: the heading stays and the theme switch still reacts.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const theme = page.getByTestId("theme-switch");
  await expect(theme).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoSeriousViolations(page);
});
