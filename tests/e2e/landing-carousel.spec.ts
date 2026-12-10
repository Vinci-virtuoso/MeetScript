// The journey carousel (What your agent handles): a Remotion Player that loads through a dynamic
// import() when the section nears the viewport, is pinned by native scroll and seeked frame by
// frame, blends the stage colour, glides a dot along the ring of four labels and slides the paper
// notes in at the corners; Previous and Next scroll to a journey, the ends disable the control and a
// status region announces "2 of 4: title". Reduced motion shows the four journeys as a static list
// with round photos and nothing is pinned or scrubbed.
//
// The suite default is reduced motion (playwright.config.js); the motion scenarios opt back in with
// test.use({ reducedMotion: "no-preference" }). The page exposes window.__journeyCarousel(), the
// carousel's diagnostics, so a test can read the frame the scroll asked for and the frame the
// Remotion Player actually shows.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

mkdirSync("evidence/032", { recursive: true });
test.setTimeout(180000);

const SECTION = "#journeys";
const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const WIDE = { width: 1280, height: 860 };
const PHONE = { width: 390, height: 844 };
const BUDGET = 150 * 1024;

const TITLES = [
  "Invitations wait for your yes",
  "It sits at the table, visibly",
  "Minutes you can check",
  "Ask across every meeting",
];

// The four CC0 photos, as the prototype holds them: the build ships byte-identical copies.
const PHOTOS: [string, string][] = [
  [".lavish/prototype-src/motion/photos/slide-1.jpg", "/landing/journey-invite.jpg"],
  [".lavish/prototype-src/motion/photos/slide-2.jpg", "/landing/meeting.jpg"],
  [".lavish/prototype-src/motion/photos/slide-3.jpg", "/landing/journey-notes.jpg"],
  [".lavish/prototype-src/motion/photos/slide-4.jpg", "/landing/journey-laptop.jpg"],
];

type Snapshot = {
  state: "static" | "enhanced";
  pinned: boolean;
  frame: number;
  playerFrame: number;
  index: number;
  snap: { inertia?: boolean; directional?: boolean } | null;
};

type Chip = { slide: number; side: string; opacity: number; x: number };
type Photo = { index: number; opacity: number; rotate: number };
type Sample = {
  snapshot: Snapshot;
  y: number;
  stageTop: number;
  color: string;
  dot: number;
  caption: string;
  captionOpacity: number;
  chips: Chip[];
  photos: Photo[];
};

declare global {
  interface Window {
    __journeyCarousel?: () => Snapshot;
  }
}

const hash = (path: string): string =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

async function open(page: Page, viewport = WIDE): Promise<void> {
  await page.setViewportSize(viewport);
  await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
  await page.goto("/");
  await expect(page.locator(SECTION)).toBeAttached();
  // The island loads on visibility (client:visible) and the section sits below the hero, the proof
  // and the pinned How it works ride, so a visitor scrolls there. Hydrating the island is what
  // starts the Player's dynamic import, so the test waits at the top first.
  await page.locator(SECTION).scrollIntoViewIfNeeded();
  await expect
    .poll(() => page.evaluate(() => Boolean(window.__journeyCarousel)), { timeout: 30000 })
    .toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
}

async function snapshot(page: Page): Promise<Snapshot> {
  const read = await page.evaluate(() => (window.__journeyCarousel ? window.__journeyCarousel() : null));
  if (!read) throw new Error("window.__journeyCarousel() is missing: the island did not mount");
  return read;
}

async function waitForState(page: Page, state: Snapshot["state"]): Promise<void> {
  await expect.poll(async () => (await snapshot(page)).state, { timeout: 20000 }).toBe(state);
}

/** The section's document offset, read before the pin starts (a pinned stage reports top 0). */
async function sectionTop(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    const section = document.querySelector(selector)!;
    return section.getBoundingClientRect().top + window.scrollY;
  }, SECTION);
}

/** Scroll in small native steps, like a wheel or a trackpad, then let the scrub and snap settle. */
async function glide(page: Page, target: number, settle = 2000): Promise<void> {
  for (let i = 0; i < 500; i++) {
    const delta = target - (await page.evaluate(() => window.scrollY));
    if (Math.abs(delta) < 45) break;
    await page.evaluate((dy) => window.scrollBy(0, dy), Math.sign(delta) * Math.min(Math.abs(delta), 90));
    await page.waitForTimeout(16);
  }
  await page.evaluate((y) => window.scrollTo(0, y), target);
  await page.waitForTimeout(settle);
}

/** Where journey i sits: the prototype's one innerHeight per journey, 0.95 of it per step. */
function journeyTop(start: number, height: number, index: number): number {
  return start + height * 0.95 * index + (index === 3 ? -2 : 4);
}

/** One reading of the drawn stage, its ring dot, the notes and the photos at the current frame. */
function sampleScript(): Sample {
  const read = window.__journeyCarousel!;
  const style = (element: Element): CSSStyleDeclaration => getComputedStyle(element);
  const number = (value: string): number => Number.parseFloat(value) || 0;
  const matrix = (element: Element): DOMMatrixReadOnly => new DOMMatrixReadOnly(style(element).transform);
  const stage = document.querySelector(".jc-stage") as HTMLElement;
  return {
    snapshot: read(),
    y: Math.round(window.scrollY),
    stageTop: Math.round(stage.getBoundingClientRect().top),
    color: style(document.querySelector("[data-stage]")!).backgroundColor,
    dot: number(document.querySelector("[data-ring-dot]")!.getAttribute("cx") ?? "0"),
    caption: (document.querySelector(".jc-caption h3") as HTMLElement).textContent ?? "",
    captionOpacity: number(style(document.querySelector(".jc-caption")!).opacity),
    chips: Array.from(document.querySelectorAll("[data-chip]")).map((chip) => ({
      slide: Number(chip.getAttribute("data-slide")),
      side: chip.getAttribute("data-chip") ?? "",
      opacity: number(style(chip).opacity),
      x: matrix(chip).e,
    })),
    photos: Array.from(document.querySelectorAll("[data-photo]")).map((photo) => ({
      index: Number(photo.getAttribute("data-photo")),
      opacity: number(style(photo).opacity),
      rotate: (Math.atan2(matrix(photo).b, matrix(photo).a) * 180) / Math.PI,
    })),
  };
}

async function sample(page: Page): Promise<Sample> {
  return page.evaluate(sampleScript);
}

/** Scroll in small steps and read the stage after each, inside one call so the snap cannot settle. */
async function glideAndSample(page: Page, count = 14): Promise<Sample[]> {
  return page.evaluate(async (readCount) => {
    const read = (window as unknown as { __journeyCarousel: () => Snapshot }).__journeyCarousel;
    const style = (element: Element): CSSStyleDeclaration => getComputedStyle(element);
    const number = (value: string): number => Number.parseFloat(value) || 0;
    const matrix = (element: Element): DOMMatrixReadOnly => new DOMMatrixReadOnly(style(element).transform);
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const out: Sample[] = [];
    for (let index = 0; index < readCount; index++) {
      // Three small wheel steps, then read: the scroll never ends, so ScrollTrigger does not snap.
      for (let step = 0; step < 3; step++) {
        window.scrollBy(0, 12);
        await wait(24);
      }
      await wait(70);
      const stage = document.querySelector(".jc-stage") as HTMLElement;
      out.push({
        snapshot: read(),
        y: Math.round(window.scrollY),
        stageTop: Math.round(stage.getBoundingClientRect().top),
        color: style(document.querySelector("[data-stage]")!).backgroundColor,
        dot: number(document.querySelector("[data-ring-dot]")!.getAttribute("cx") ?? "0"),
        caption: (document.querySelector(".jc-caption h3") as HTMLElement).textContent ?? "",
        captionOpacity: number(style(document.querySelector(".jc-caption")!).opacity),
        chips: Array.from(document.querySelectorAll("[data-chip]")).map((chip) => ({
          slide: Number(chip.getAttribute("data-slide")),
          side: chip.getAttribute("data-chip") ?? "",
          opacity: number(style(chip).opacity),
          x: matrix(chip).e,
        })),
        photos: Array.from(document.querySelectorAll("[data-photo]")).map((photo) => ({
          index: Number(photo.getAttribute("data-photo")),
          opacity: number(style(photo).opacity),
          rotate: (Math.atan2(matrix(photo).b, matrix(photo).a) * 180) / Math.PI,
        })),
      });
    }
    return out;
  }, count);
}

/** The landing's static script graph: the HTML's scripts, module preloads and island entries. */
async function staticGraph(request: APIRequestContext): Promise<{ url: string; body: Buffer }[]> {
  const html = await (await request.get("/")).text();
  const urls = new Set<string>();
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) urls.add(match[1]);
  for (const match of html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)) urls.add(match[1]);
  for (const match of html.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*rel="modulepreload"/g)) urls.add(match[1]);
  for (const match of html.matchAll(/\b(?:component-url|renderer-url|before-hydration-url)="([^"]+)"/g))
    urls.add(match[1]);
  const files: { url: string; body: Buffer }[] = [];
  for (const url of urls) {
    const response = await request.get(url);
    expect(response.ok(), `the landing's script ${url} answers 200`).toBe(true);
    files.push({ url, body: Buffer.from(await response.body()) });
  }
  return files;
}

async function resources(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => /\.m?js(\?|$)/.test(url)),
  );
}

async function firstRemotionChunk(request: APIRequestContext, urls: string[]): Promise<string | null> {
  for (const url of urls) {
    const response = await request.get(url);
    if (!response.ok()) continue;
    if (/remotion/i.test(await response.text())) return url;
  }
  return null;
}

test.describe("the landing's first route", () => {
  test("the Player is not in the static script graph, and that graph stays inside 150 KB gzip", async ({
    page,
    request,
  }) => {
    await page.setViewportSize(WIDE);
    await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
    await page.goto("/");
    await expect(page.locator("#hero-title")).toBeVisible();

    // Before the section nears the viewport the four journeys are the static list and no Player ran.
    await expect(page.locator(".jc-list > li")).toHaveCount(4);
    await expect(page.locator(".jc-player > *")).toHaveCount(0);
    await expect(page.locator("[data-stage]")).toHaveCount(0);

    const graph = await staticGraph(request);
    expect(graph.length).toBeGreaterThan(0);
    for (const file of graph) expect(file.body.toString("utf8")).not.toMatch(/remotion/i);
    const total = graph.reduce((sum, file) => sum + gzipSync(file.body, { level: 9 }).length, 0);
    console.log(`landing first-route JavaScript: ${(total / 1024).toFixed(1)} KB gzip of 150 KB`);
    expect(total).toBeLessThanOrEqual(BUDGET);

    // Nothing Remotion-shaped was fetched at the top of the page either.
    const before = await resources(page);
    expect(await firstRemotionChunk(request, before)).toBeNull();

    // Reaching the section hydrates the island and the Player arrives through a dynamic import().
    await page.locator(SECTION).scrollIntoViewIfNeeded();
    await expect
      .poll(() => page.evaluate(() => Boolean(window.__journeyCarousel)), { timeout: 30000 })
      .toBe(true);
    await expect(page.locator(".jc-player > *").first()).toBeAttached({ timeout: 30000 });
    const after = await resources(page);
    const added = after.filter((url) => !before.includes(url));
    expect(added.length).toBeGreaterThan(0);
    expect(await firstRemotionChunk(request, added)).not.toBeNull();
  });
});

for (const width of [390, 768, 1280]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`the carousel at ${width} px has no axe violation in ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme });
      await open(page, { width, height: width === 390 ? 844 : 900 });
      await page.locator(SECTION).scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);

      // The four journeys are a real list for screen readers, with a heading and a description each.
      await expect(page.locator(".jc-list")).toHaveJSProperty("tagName", "OL");
      await expect(page.locator(".jc-list > li")).toHaveCount(4);
      await expect(page.locator(".jc-list > li h3")).toHaveCount(4);
      expect(await page.locator(".jc-list > li h3").allInnerTexts()).toEqual(TITLES);
      for (const image of await page.locator(".jc-list > li img").all()) {
        expect((await image.getAttribute("alt"))?.length ?? 0).toBeGreaterThan(10);
      }

      const results = await new AxeBuilder({ page }).include(SECTION).withTags(TAGS).analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

test("the drawn stage is aria-hidden and the photos are the prototype's CC0 files", async ({ page }) => {
  await open(page);
  await waitForState(page, "enhanced");
  await expect(page.locator(".jc-player")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".jc-caption")).toHaveAttribute("aria-hidden", "true");

  const sources = await page
    .locator(".jc-list > li img")
    .evaluateAll((images) => images.map((image) => new URL((image as HTMLImageElement).src).pathname));
  expect(sources).toEqual(PHOTOS.map(([, shipped]) => shipped));
  for (const [prototype, shipped] of PHOTOS) expect(hash(`public${shipped}`)).toBe(hash(prototype));

  // Round photos: the list shows them as circles, as the mockup draws them.
  const radius = await page
    .locator(".jc-list > li img")
    .first()
    .evaluate((image) => getComputedStyle(image).borderRadius);
  expect(Number.parseFloat(radius)).toBeGreaterThan(100);

  // The names, the license and the sources are in THIRD-PARTY.md.
  const thirdParty = readFileSync("THIRD-PARTY.md", "utf8");
  expect(thirdParty).toMatch(/Remotion/);
  expect(thirdParty).toMatch(/Free License/);
  for (const source of [
    "rawpixel.com/image/3303840",
    "stocksnap.io/photo/team-meeting-69TMH4ITIE",
    "rawpixel.com/image/3303949",
    "stocksnap.io/photo/office-work-42H3JH8QI5",
  ]) {
    expect(thirdParty).toContain(source);
  }
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the four journeys are a static list with round photos and nothing is pinned or scrubbed", async ({
    page,
  }) => {
    await open(page);
    await waitForState(page, "static");
    await expect(page.locator(SECTION)).not.toHaveClass(/is-enhanced/);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    await expect(page.locator(".jc-list")).toBeVisible();
    await expect(page.locator(".jc-list > li")).toHaveCount(4);
    await expect(page.locator(".jc-list > li h3")).toHaveCount(4);
    await expect(page.locator(".jc-player")).toBeHidden();
    await expect(page.locator(".jc-player > *")).toHaveCount(0);
    await expect(page.locator("[data-stage]")).toHaveCount(0);
    await expect(page.locator(".jc-controls")).toBeHidden();
    await expect(page.locator(".jc-caption")).toBeHidden();

    const read = await snapshot(page);
    expect(read.pinned).toBe(false);
    expect(read.snap).toBeNull();
    expect(read.frame).toBe(0);

    // The Player's chunk is never fetched when motion is reduced: nothing was imported.
    const loaded = await resources(page);
    expect(await firstRemotionChunk(await page.context().request, loaded)).toBeNull();

    // Scrolling the whole section never pins it.
    const start = await sectionTop(page);
    await glide(page, start + 400, 400);
    const top = await page.evaluate(() => document.querySelector(".jc-stage")!.getBoundingClientRect().top);
    expect(top).toBeLessThan(-100);
  });

  test("the section at 1280 px is captured as evidence with reduced motion", async ({ page }) => {
    await open(page);
    await waitForState(page, "static");
    await page.locator(SECTION).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.locator(".jc").screenshot({ path: "evidence/032/S-1-reduced-desktop.png" });
  });

  test("the section at 390 px is captured as evidence with reduced motion", async ({ page }) => {
    await open(page, PHONE);
    await waitForState(page, "static");
    await page.locator(SECTION).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.locator(".jc").screenshot({ path: "evidence/032/S-1-reduced-mobile.png" });
  });
});

test.describe("the carousel", () => {
  test.use({ reducedMotion: "no-preference" });

  test("pins the stage and seeks the Player frame by frame in small scroll steps", async ({ page }) => {
    await open(page);
    await waitForState(page, "enhanced");
    const start = await sectionTop(page);
    const height = WIDE.height;
    await glide(page, journeyTop(start, height, 0), 900);

    const first = await sample(page);
    expect(first.snapshot.pinned).toBe(true);
    expect(first.stageTop).toBe(0);
    expect(first.snapshot.index).toBe(0);
    expect(first.snapshot.frame).toBeLessThan(2);
    expect(Math.abs(first.snapshot.playerFrame - first.snapshot.frame)).toBeLessThanOrEqual(2);

    // Small steps: the scroll seeks the Player to the frame it asks for, and the stage stays pinned.
    const samples = await glideAndSample(page);
    for (let index = 1; index < samples.length; index++) {
      expect(samples[index].snapshot.frame).toBeGreaterThan(samples[index - 1].snapshot.frame);
      expect(Math.abs(samples[index].snapshot.playerFrame - samples[index].snapshot.frame)).toBeLessThanOrEqual(2);
      expect(samples[index].stageTop).toBe(0);
      expect(samples[index].y).toBeGreaterThan(samples[index - 1].y);
    }
    expect(samples.at(-1)!.snapshot.frame).toBeGreaterThan(10);

    // The stage colour blends between the journey colours.
    const colours = new Set(samples.map((entry) => entry.color));
    expect(colours.size).toBeGreaterThan(1);
    expect([...colours].join(" ")).not.toBe(first.color);

    // A dot glides along the ring of four labels.
    const dots = samples.map((entry) => entry.dot);
    expect(Math.max(...dots) - Math.min(...dots)).toBeGreaterThan(3);

    // The paper notes slide in at the corners: some sample shows one in transit, offset and faded.
    const sliding = samples.flatMap((entry) => entry.chips).some((chip) => chip.opacity > 0.05 && chip.opacity < 0.95 && Math.abs(chip.x) > 2);
    expect(sliding).toBe(true);

    // The round photo turns and swaps into the next journey.
    const turning = samples
      .flatMap((entry) => entry.photos)
      .some((photo) => Math.abs(photo.rotate) > 1 && photo.opacity > 0.5);
    expect(turning).toBe(true);
    const fading = samples
      .flatMap((entry) => entry.photos)
      .some((photo) => photo.opacity > 0.05 && photo.opacity < 0.95);
    expect(fading).toBe(true);

    // The title and description cross-fade above the stage as the journeys change.
    const captions = new Set(samples.map((entry) => entry.caption));
    expect(captions.size).toBeGreaterThan(1);
    for (const caption of captions) expect(TITLES).toContain(caption);
    expect(samples.some((entry) => entry.captionOpacity > 0.05 && entry.captionOpacity < 0.99)).toBe(true);
  });

  test("snaps to each journey, in both directions", async ({ page }) => {
    await open(page);
    await waitForState(page, "enhanced");
    const start = await sectionTop(page);
    const height = WIDE.height;
    const snap = (await snapshot(page)).snap;
    expect(snap).not.toBeNull();
    expect(snap!.inertia).toBe(false);
    expect(snap!.directional).toBe(false);

    for (let index = 0; index < TITLES.length; index++) {
      await glide(page, journeyTop(start, height, index));
      await expect(page.locator("[data-jc-count]")).toHaveText(`0${index + 1} / 04`);
      await expect(page.locator(".jc-caption h3")).toHaveText(TITLES[index]);
      await expect(page.locator(".jc-caption")).toHaveCSS("opacity", "1");
      const read = await snapshot(page);
      expect(read.index).toBe(index);
      expect(read.frame / 90).toBeCloseTo(index, 0);
      expect(read.stageTop).toBe(0);
      await expect(page.locator(".jc-player img").first()).toBeAttached();
    }

    // Between journeys the carousel lands on the nearer one, forwards and backwards.
    await glide(page, start + height * 0.95 * 1.4);
    await expect(page.locator("[data-jc-count]")).toHaveText("02 / 04");
    expect((await snapshot(page)).index).toBe(1);

    await glide(page, start + height * 0.95 * 2.6);
    await expect(page.locator("[data-jc-count]")).toHaveText("03 / 04");
    expect((await snapshot(page)).index).toBe(2);
  });

  test("Previous and Next scroll to a journey and the ends disable the control", async ({ page }) => {
    await open(page);
    await waitForState(page, "enhanced");
    const start = await sectionTop(page);
    await glide(page, journeyTop(start, WIDE.height, 0), 900);

    const previous = page.getByRole("button", { name: "Previous journey" });
    const next = page.getByRole("button", { name: "Next journey" });
    const live = page.locator(".jc-live");

    await expect(page.locator("[data-jc-count]")).toHaveText("01 / 04");
    await expect(previous).toBeDisabled();
    await expect(next).toBeEnabled();
    await expect(live).toHaveText(`1 of 4: ${TITLES[0]}`);
    await expect(live).toHaveJSProperty("tagName", "P");
    await expect(live).toHaveAttribute("role", "status");

    await next.click();
    await expect(page.locator("[data-jc-count]")).toHaveText("02 / 04", { timeout: 15000 });
    await expect(live).toHaveText(`2 of 4: ${TITLES[1]}`);
    await expect(page.locator(".jc-caption h3")).toHaveText(TITLES[1]);
    await expect(previous).toBeEnabled();

    await next.click();
    await expect(page.locator("[data-jc-count]")).toHaveText("03 / 04", { timeout: 15000 });
    await expect(live).toHaveText(`3 of 4: ${TITLES[2]}`);

    await next.click();
    await expect(page.locator("[data-jc-count]")).toHaveText("04 / 04", { timeout: 15000 });
    await expect(live).toHaveText(`4 of 4: ${TITLES[3]}`);
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();

    await previous.click();
    await expect(page.locator("[data-jc-count]")).toHaveText("03 / 04", { timeout: 15000 });
    await expect(live).toHaveText(`3 of 4: ${TITLES[2]}`);
    expect((await snapshot(page)).stageTop).toBe(0);
  });

  test("the section at 1280 px is captured as evidence in the default state", async ({ page }) => {
    await open(page);
    await waitForState(page, "enhanced");
    const start = await sectionTop(page);
    await glide(page, journeyTop(start, WIDE.height, 1));
    await page.locator(".jc-stage").screenshot({ path: "evidence/032/S-1-default-desktop.png" });
  });

  test("the section at 390 px is captured as evidence in the default state", async ({ page }) => {
    await open(page, PHONE);
    await waitForState(page, "enhanced");
    const start = await sectionTop(page);
    await glide(page, journeyTop(start, PHONE.height, 1));
    expect((await snapshot(page)).stageTop).toBe(0);
    await page.locator(".jc-stage").screenshot({ path: "evidence/032/S-1-default-mobile.png" });
  });
});
