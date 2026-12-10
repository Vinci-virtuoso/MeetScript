// The design's breakpoints are 768 px and 1200 px (architecture 8b). Tailwind emits an arbitrary
// min-[Npx] variant per source file, so at 1280 px a later md: (768 px) rule could win over the
// 1200 px one: the landing then renders its tablet type scale and gutter on a desktop. Ticket 033
// repairs that ordering and this test states the rule in the design's own tokens.
import { expect, test } from "./fixtures";

type Page = import("@playwright/test").Page;

interface Hero {
  heading: number;
  gutter: number;
  tabletType: number;
  wideType: number;
  tabletGutter: number;
  wideGutter: number;
}

/** The hero heading size, the page gutter and the token values they must equal at one width. */
async function heroAt(page: Page, width: number): Promise<Hero> {
  await page.setViewportSize({ width, height: 900 });
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  return page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const rem = Number.parseFloat(root.fontSize) || 16;
    const token = (name: string) => {
      const value = root.getPropertyValue(name).trim();
      return value.endsWith("rem") ? Number.parseFloat(value) * rem : Number.parseFloat(value);
    };
    const heading = document.querySelector<HTMLElement>("#hero-title");
    if (!heading) throw new Error("the landing has no hero heading");
    const wrap = heading.closest("section")?.firstElementChild as HTMLElement | null;
    if (!wrap) throw new Error("the hero has no wrap");
    return {
      heading: Number.parseFloat(getComputedStyle(heading).fontSize),
      gutter: Number.parseFloat(getComputedStyle(wrap).paddingLeft),
      tabletType: token("--text-display"),
      wideType: token("--text-display-xl"),
      tabletGutter: token("--space-8"),
      wideGutter: token("--space-12"),
    };
  });
}

test.describe("the landing breakpoints", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
  });

  test("768 px renders the tablet type and gutter and 1280 px the desktop ones", async ({ page }) => {
    const tablet = await heroAt(page, 768);
    expect(tablet.heading).toBe(tablet.tabletType);
    expect(tablet.gutter).toBe(tablet.tabletGutter);

    const desktop = await heroAt(page, 1280);
    expect(desktop.heading).toBe(desktop.wideType);
    expect(desktop.gutter).toBe(desktop.wideGutter);

    // The wider breakpoint never falls back to the narrower value.
    expect(desktop.heading).toBeGreaterThan(tablet.heading);
    expect(desktop.gutter).toBeGreaterThan(tablet.gutter);
  });
});
