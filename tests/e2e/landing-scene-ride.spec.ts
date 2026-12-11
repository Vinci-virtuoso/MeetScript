// The How it works scene ride: GSAP ScrollTrigger pins the section from 768 px wide and 600 px
// tall, scrubs a horizontal track through three scenes, draws a progress rail and skews the track
// with the scroll velocity (capped at 7 degrees); below that size each scene scrubs vertically
// without a pin; reduced motion and no JavaScript keep the three scenes finished and stacked.
//
// The suite default is reduced motion (playwright.config.js); the motion scenarios opt back in with
// test.use({ reducedMotion: "no-preference" }). The page exposes window.__sceneRide(), the ride's
// diagnostics, so a test can read the pin state and the snap options ScrollTrigger actually got.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

mkdirSync("evidence/031", { recursive: true });
test.setTimeout(180000);

const SECTION = "#how";
const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const WIDE = { width: 1280, height: 860 };
const PHONE = { width: 390, height: 844 };

type Ride = {
  state: "static" | "pinned" | "stacked";
  progress: number;
  pinned: boolean;
  skew: number;
  snap: { inertia?: boolean; directional?: boolean } | null;
};

declare global {
  interface Window {
    __sceneRide?: () => Ride;
  }
}

async function open(page: Page, viewport = WIDE): Promise<void> {
  await page.setViewportSize(viewport);
  await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
  await page.goto("/");
  await expect(page.locator(SECTION)).toBeAttached();
  // The island loads on visibility (client:visible), so the ride exists only once the section is
  // near the viewport. Scrolling there first is what a visitor does; the ride then starts at the top.
  await page.locator(SECTION).scrollIntoViewIfNeeded();
  await expect
    .poll(() => page.evaluate(() => Boolean(window.__sceneRide)), { timeout: 60000 })
    .toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
}

async function ride(page: Page): Promise<Ride> {
  const read = await page.evaluate(() => (window.__sceneRide ? window.__sceneRide() : null));
  if (!read) throw new Error("window.__sceneRide() is missing: the island did not mount");
  return read;
}

async function waitForState(page: Page, state: Ride["state"]): Promise<void> {
  await expect.poll(async () => (await ride(page)).state, { timeout: 45000 }).toBe(state);
}

/** The section's document offset, read before the pin starts (a pinned section reports top 0). */
async function sectionTop(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    const section = document.querySelector(selector)!;
    return section.getBoundingClientRect().top + window.scrollY;
  }, SECTION);
}

/** Scroll in small native steps, like a wheel or a trackpad, then let the scrub and snap settle. */
async function glide(page: Page, target: number, settle = 1200): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const delta = target - (await page.evaluate(() => window.scrollY));
    if (Math.abs(delta) < 45) break;
    await page.evaluate((dy) => window.scrollBy(0, dy), Math.sign(delta) * Math.min(Math.abs(delta), 90));
    await page.waitForTimeout(16);
  }
  await page.evaluate((y) => window.scrollTo(0, y), target);
  await page.waitForTimeout(settle);
}

/** The horizontal ride's travel: one viewport per extra scene. */
async function rideLength(page: Page): Promise<number> {
  return page.evaluate(() => {
    const viewport = document.querySelector(".sx-viewport") as HTMLElement | null;
    return (viewport?.clientWidth ?? 0) * 2;
  });
}

/** The track's skew, in degrees, from its rendered matrix. */
async function trackSkew(page: Page): Promise<number> {
  return page.evaluate(() => {
    const track = document.querySelector(".sx-track") as HTMLElement | null;
    if (!track) return 0;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(track).transform);
    return (Math.atan2(matrix.c, matrix.d) * 180) / Math.PI;
  });
}

async function trackOffset(page: Page): Promise<number> {
  return page.evaluate(() => {
    const track = document.querySelector(".sx-track") as HTMLElement | null;
    if (!track) return 0;
    return new DOMMatrixReadOnly(getComputedStyle(track).transform).e;
  });
}

async function railFill(page: Page): Promise<number> {
  return page.evaluate(() => {
    const fill = document.querySelector(".sx-rail-fill") as HTMLElement | null;
    if (!fill) return 0;
    return new DOMMatrixReadOnly(getComputedStyle(fill).transform).a;
  });
}

async function opacity(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const element = document.querySelector(sel);
    return element ? Number.parseFloat(getComputedStyle(element).opacity) : -1;
  }, selector);
}

async function panelX(page: Page, index: number): Promise<number> {
  return page.evaluate((i) => {
    const panel = document.querySelectorAll(".sx-panel")[i] as HTMLElement | undefined;
    return panel ? panel.getBoundingClientRect().x : Number.NaN;
  }, index);
}

for (const width of [390, 768, 1280]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`the scene ride at ${width} px has no serious axe violation in ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme });
      await open(page, { width, height: width === 390 ? 844 : 900 });
      await page.locator(SECTION).scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const results = await new AxeBuilder({ page }).include(SECTION).withTags(TAGS).analyze();
      expect(results.violations).toEqual([]);
      for (const visual of await page.locator(".sx-visual").all()) {
        await expect(visual).toHaveAttribute("aria-hidden", "true");
      }
    });
  }
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the three scenes are finished and stacked, with no pin, skew or scrub", async ({ page }) => {
    await open(page);
    await expect(page.locator(SECTION)).toHaveAttribute("data-sx-state", "static");
    await expect(page.locator(SECTION)).not.toHaveClass(/is-horizontal/);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    await expect(page.locator(".sx-rail")).toBeHidden();

    const started = await page.evaluate(
      () => (window as unknown as { __lenisStarted?: boolean }).__lenisStarted ?? false,
    );
    expect(started).toBe(false);

    for (const selector of [".sx-invite", ".sx-stamp", ".sx-call", ".sx-ring", ".sx-sheet", ".sx-mail"]) {
      expect(await opacity(page, selector)).toBe(1);
    }
    expect(await trackSkew(page)).toBe(0);
    expect(await trackOffset(page)).toBe(0);
    expect(await page.locator(".sx-link path").first().evaluate((path) => (path as SVGPathElement).style.strokeDasharray)).toBe("");

    // The copy is an ordered list of three steps, each with a real heading.
    const track = page.locator(".sx-track");
    await expect(track).toHaveJSProperty("tagName", "OL");
    await expect(track.locator(":scope > li")).toHaveCount(3);
    const headings = await page.locator(".sx-panel h3").allInnerTexts();
    expect(headings).toEqual([
      "Invite it, or paste a link",
      "It attends where everyone can see it",
      "Minutes arrive with receipts",
    ]);
  });

  test("the section at 1280 px is captured as evidence with reduced motion", async ({ page }) => {
    await open(page);
    await page.locator(SECTION).scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.locator(SECTION).screenshot({ path: "evidence/031/S-1-reduced-desktop.png" });
  });

  test("the section at 390 px is captured as evidence with reduced motion", async ({ page }) => {
    await open(page, PHONE);
    await page.locator(SECTION).scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.locator(SECTION).screenshot({ path: "evidence/031/S-1-reduced-mobile.png" });
  });
});

test.describe("no JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the three scenes render finished and the copy stays an ordered list", async ({ page }) => {
    await page.setViewportSize(WIDE);
    await page.goto("/");
    await expect(page.locator(SECTION)).toHaveAttribute("data-sx-state", "static");
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    for (const selector of [".sx-invite", ".sx-stamp", ".sx-meet", ".sx-sheet", ".sx-mail"]) {
      expect(await opacity(page, selector)).toBe(1);
    }
    await expect(page.locator(".sx-track")).toHaveJSProperty("tagName", "OL");
    await expect(page.locator(".sx-panel")).toHaveCount(3);
    await expect(page.locator(".sx-panel h3")).toHaveCount(3);
  });
});

test.describe("the ride", () => {
  test.use({ reducedMotion: "no-preference" });

  test("pins the section and scrubs the track through three scenes with a progress rail", async ({ page }) => {
    await open(page);
    await waitForState(page, "pinned");
    const start = await sectionTop(page);
    const rideRange = await rideLength(page);

    await glide(page, start + 4, 800);
    expect(await page.evaluate(() => Math.round(document.querySelector(".sx-pin")!.getBoundingClientRect().top))).toBe(0);
    expect((await ride(page)).pinned).toBe(true);
    expect(await trackOffset(page)).toBeGreaterThan(-8);
    expect(await railFill(page)).toBeLessThan(0.05);
    await expect(page.locator(".sx-rail-mark.is-on")).toHaveCount(1);

    // The section stays pinned while the page keeps scrolling and the track moves left. The scrub
    // lags the scroll and the snap then takes the page back to the start of the ride, so sample the
    // furthest offset the track reaches over a 400 px scroll instead of one fixed moment: a single
    // sample 600 ms later races the snap and reads whatever the return animation happens to show.
    let furthest = 0;
    for (let step = 0; step < 8; step += 1) {
      await page.evaluate(() => window.scrollBy(0, 50));
      await page.waitForTimeout(70);
      furthest = Math.min(furthest, await trackOffset(page));
    }
    await page.waitForTimeout(300);
    furthest = Math.min(furthest, await trackOffset(page));
    expect(await page.evaluate(() => Math.round(document.querySelector(".sx-pin")!.getBoundingClientRect().top))).toBe(0);
    expect(furthest).toBeLessThan(-80);

    // Scene 2: the middle of the ride, the second panel centered.
    await glide(page, start + rideRange * 0.625);
    expect((await ride(page)).progress).toBeCloseTo(0.5, 1);
    expect(Math.abs(await panelX(page, 1))).toBeLessThan(12);
    await expect(page.locator(".sx-rail-mark.is-on")).toHaveCount(2);
    expect(await railFill(page)).toBeGreaterThan(0.4);
    expect(await railFill(page)).toBeLessThan(0.6);

    // Scene 3: the end of the ride, the third panel centered and the rail full.
    await glide(page, start + rideRange * 1.25 - 4);
    expect((await ride(page)).progress).toBeCloseTo(1, 1);
    expect(Math.abs(await panelX(page, 2))).toBeLessThan(12);
    await expect(page.locator(".sx-rail-mark.is-on")).toHaveCount(3);
    expect(await railFill(page)).toBeGreaterThan(0.95);
  });

  test("scrubs each scene to its finished state", async ({ page }) => {
    await open(page);
    await waitForState(page, "pinned");
    const start = await sectionTop(page);
    const rideRange = await rideLength(page);

    // Scene 1 arrives before the track moves: its stamp is still landing a third of the way in.
    await glide(page, start - WIDE.height * 0.5, 700);
    expect(await opacity(page, ".sx-stamp")).toBeLessThan(0.95);
    await glide(page, start + 4, 900);
    expect(await opacity(page, ".sx-invite")).toBe(1);
    expect(await opacity(page, ".sx-stamp")).toBe(1);
    expect(await opacity(page, ".sx-agent-chip")).toBe(1);
    const stampAngle = await page.evaluate(() => {
      const stamp = document.querySelector(".sx-stamp") as HTMLElement;
      const matrix = new DOMMatrixReadOnly(getComputedStyle(stamp).transform);
      return { angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI, x: matrix.e, y: matrix.f };
    });
    expect(stampAngle.angle).toBeCloseTo(-9, 0);
    expect(Math.round(stampAngle.x)).toBe(0);
    expect(Math.round(stampAngle.y)).toBe(0);

    // Scene 2 is the frosted-glass Meet call: the glass top bar with Stop recording, four tiles,
    // the agent tile ringed and glowing, and the Meet-style control dock.
    await glide(page, start + rideRange * 0.625);
    expect(await opacity(page, ".sx-meet")).toBe(1);
    const call = page.locator('[data-sx="attend"]');
    const stop = call.getByText("Stop recording");
    await expect(stop).toBeVisible();
    const stopBar = await stop.evaluate((element) => {
      const bar = element.closest(".sx-stopbar")!;
      return { top: bar.getBoundingClientRect().top, meet: bar.closest(".sx-meet")!.getBoundingClientRect().top };
    });
    expect(stopBar.top - stopBar.meet).toBeLessThan(80);
    await expect(call.locator(".sx-tile")).toHaveCount(4);
    await expect(call.locator(".sx-tile.is-agent .sx-ring")).toHaveCount(1);
    expect(await opacity(page, ".sx-ring")).toBe(1);
    await expect(call.locator(".sx-dock .sx-dock-btn")).toHaveCount(5);
    const glass = await page.evaluate(() => {
      const meet = document.querySelector(".sx-meet") as HTMLElement;
      const style = getComputedStyle(meet);
      const rules: string[] = [];
      const walk = (rule: CSSRule): void => {
        rules.push(rule.cssText);
        const media = rule as CSSMediaRule;
        if (media.cssRules) for (const inner of Array.from(media.cssRules)) walk(inner);
      };
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          for (const rule of Array.from(sheet.cssRules)) walk(rule);
        } catch {
          // A stylesheet from another origin cannot be read; the landing's own ones can.
        }
      }
      const css = rules.join("\n");
      return {
        supports: CSS.supports("backdrop-filter", "blur(1px)"),
        backdrop: style.backdropFilter,
        fallback: /prefers-reduced-transparency/.test(css),
        fallbackRule: /prefers-reduced-transparency[\s\S]{0,200}backdrop-filter:\s*none/.test(css),
        band: /--color-band/.test(css),
      };
    });
    if (glass.supports) expect(glass.backdrop).toContain("blur");
    expect(glass.fallback).toBe(true);
    expect(glass.fallbackRule).toBe(true);
    expect(glass.band).toBe(true);

    // Scene 3: transcript lines, the connector path drawn to the receipt stubs, the mails fanned out.
    await glide(page, start + rideRange * 1.25 - 4);
    await expect(page.locator('[data-sx="receive"] .sx-line')).toHaveCount(3);
    expect(await opacity(page, ".sx-sheet")).toBe(1);
    const links = await page.locator(".sx-link path").evaluateAll((paths) =>
      paths.map((path) => {
        const element = path as SVGPathElement;
        return {
          drawn: Number.parseFloat(getComputedStyle(element).strokeDashoffset || "0"),
          length: element.getTotalLength(),
        };
      }),
    );
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.length).toBeGreaterThan(10);
      expect(Math.abs(link.drawn)).toBeLessThan(1);
    }
    await expect(page.locator(".sx-stub")).toHaveCount(2);
    await expect(page.locator(".sx-mail")).toHaveCount(4);
    for (const mail of await page.locator(".sx-mail").all()) await expect(mail).toBeVisible();
  });

  test("snaps to each scene with inertia and directional off", async ({ page }) => {
    await open(page);
    await waitForState(page, "pinned");
    const snap = (await ride(page)).snap;
    expect(snap).not.toBeNull();
    expect(snap!.inertia).toBe(false);
    expect(snap!.directional).toBe(false);

    const start = await sectionTop(page);
    const rideRange = await rideLength(page);

    // A scroll that stops between two scenes lands on the nearer one.
    await glide(page, start + rideRange * 0.78, 1600);
    const forward = (await ride(page)).progress;
    expect(Math.abs(forward * 2 - Math.round(forward * 2))).toBeLessThan(0.02);
    expect(forward).toBeCloseTo(0.5, 1);

    // Snapping is not directional: scrolling backwards between scenes lands on the nearer one too.
    await glide(page, start + rideRange * 1.25 - 4, 900);
    await glide(page, start + rideRange * 1.06, 1600);
    const backward = (await ride(page)).progress;
    expect(Math.abs(backward * 2 - Math.round(backward * 2))).toBeLessThan(0.02);
    expect(backward).toBeCloseTo(1, 1);
  });

  test("caps the velocity skew at 7 degrees", async ({ page }) => {
    await open(page);
    await waitForState(page, "pinned");
    const start = await sectionTop(page);
    const rideRange = await rideLength(page);
    let max = 0;
    for (let i = 1; i <= 10; i++) {
      await page.evaluate((y) => window.scrollTo(0, y), start + (rideRange * i) / 10);
      await page.waitForTimeout(40);
      max = Math.max(max, Math.abs(await trackSkew(page)));
      max = Math.max(max, Math.abs((await ride(page)).skew));
      // A software renderer under a loaded suite can starve one evaluate for seconds; the cap is
      // still asserted on every sample, only the deadline is generous.
      await expect.poll(async () => Math.abs(await trackSkew(page)), { timeout: 15000 }).toBeLessThanOrEqual(7.05);
    }
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(7.05);
  });

  test("the section at 1280 px is captured as evidence in the default state", async ({ page }) => {
    await open(page);
    await waitForState(page, "pinned");
    const start = await sectionTop(page);
    const rideRange = await rideLength(page);
    await glide(page, start + rideRange * 0.625);
    await page.locator(".sx-pin").screenshot({ path: "evidence/031/S-1-default-desktop.png" });
  });

  test("the section at 390 px is captured as evidence in the default state", async ({ page }) => {
    await open(page, PHONE);
    await waitForState(page, "stacked");
    for (const panel of await page.locator(".sx-panel").all()) {
      await panel.evaluate((element) => {
        window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.3);
      });
      await page.waitForTimeout(500);
    }
    await page.locator(SECTION).screenshot({ path: "evidence/031/S-1-default-mobile.png" });
  });
});

test.describe("smaller viewports", () => {
  test.use({ reducedMotion: "no-preference" });

  test("below 768 px wide each scene scrubs vertically without a pin", async ({ page }) => {
    await open(page, PHONE);
    await waitForState(page, "stacked");
    await expect(page.locator(SECTION)).not.toHaveClass(/is-horizontal/);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);

    for (const [index, panel] of (await page.locator(".sx-panel").all()).entries()) {
      await panel.evaluate((element) => {
        window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.3);
      });
      await page.waitForTimeout(900);
      expect(await panel.locator(".sx-copy h3").evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
      expect(await panel.locator(".sx-visual > *").first().evaluate((element) => getComputedStyle(element).opacity)).toBe(
        "1",
      );
      if (index === 1) expect(await opacity(page, ".sx-meet")).toBe(1);
      if (index === 2) expect(await opacity(page, ".sx-sheet")).toBe(1);
    }

    // Scrolling past the section moves it up; nothing holds it at the top of the viewport.
    await page.evaluate(() => window.scrollTo(0, document.querySelector("#how")!.getBoundingClientRect().top + window.scrollY + 700));
    await page.waitForTimeout(300);
    const top = await page.evaluate(() => document.querySelector("#how")!.getBoundingClientRect().top);
    expect(top).toBeLessThan(-100);
  });

  test("below 600 px tall the ride stacks its scenes without a pin", async ({ page }) => {
    await open(page, { width: 1024, height: 520 });
    await waitForState(page, "stacked");
    await expect(page.locator(SECTION)).not.toHaveClass(/is-horizontal/);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    await page.locator(SECTION).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await opacity(page, ".sx-invite")).toBe(1);
  });
});
