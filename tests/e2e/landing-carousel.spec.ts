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
// The carousel is motion, so this file opts back into motion; the reduced-motion describe below
// overrides it. playwright.config.js keeps "reduce" as the suite default.
test.use({ reducedMotion: "no-preference" });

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
  start: number;
  end: number;
  snap: { inertia?: boolean; directional?: boolean } | null;
};

// The composition and the Player's runtime, identified by strings only their own chunks carry: the
// island's chunk names the license prop, so it cannot be used as the marker.
const LAZY_MARKERS = [/data-ring-dot/, /useCurrentFrame/];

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
    .poll(() => page.evaluate(() => Boolean(window.__journeyCarousel)), { timeout: 45000 })
    .toBe(true);
  // Walk the page once, so every visible-triggered island above (the hero, the pinned How it works
  // ride) has hydrated and its pinned height is part of the layout before the carousel is measured.
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.75;
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 90));
    }
    window.scrollTo(0, 0);
  });
  const reduced = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (!reduced) {
    // The ride above adds about 2500 px of pinned travel when it enhances; wait for it so the pin
    // start below is stable, then rely on goToJourney's convergence for anything that lands late.
    await page.locator("#how").scrollIntoViewIfNeeded();
    for (let attempt = 0; attempt < 150; attempt++) {
      const state = await page.evaluate(
        () => (window as unknown as { __sceneRide?: () => { state: string } }).__sceneRide?.().state ?? "none",
      );
      if (state === "pinned" || state === "stacked") break;
      await page.waitForTimeout(100);
    }
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(700);
}

async function snapshot(page: Page): Promise<Snapshot> {
  const read = await page.evaluate(() => (window.__journeyCarousel ? window.__journeyCarousel() : null));
  if (!read) throw new Error("window.__journeyCarousel() is missing: the island did not mount");
  return read;
}

async function waitForState(page: Page, state: Snapshot["state"]): Promise<void> {
  await expect.poll(async () => (await snapshot(page)).state, { timeout: 45000 }).toBe(state);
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

/** The carousel's pin travel in frames: three transitions of 90 frames. */
const TRAVEL_FRAMES = 270;

/**
 * Glide until the Player shows `frame`. The drawn frame is the feedback, so a layout shift above
 * (the pinned How it works ride adds its travel when it enhances) cannot leave the test one journey
 * off: a pinned position is corrected from the frame it actually shows, and an unpinned one from the
 * section's live document offset.
 */
async function goToFrame(page: Page, frame: number): Promise<Snapshot> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const read = await snapshot(page);
    if (read.pinned && Math.abs(read.frame - frame) <= 3) return read;
    const travel = await page.evaluate(() => window.innerHeight * 0.95 * 3);
    const offset = await sectionTop(page);
    const position = read.pinned
      ? (await page.evaluate(() => window.scrollY)) + ((frame - read.frame) / TRAVEL_FRAMES) * travel
      : offset + (frame / TRAVEL_FRAMES) * travel + (frame >= TRAVEL_FRAMES ? -2 : 4);
    await glide(page, position, 1300);
  }
  return snapshot(page);
}

async function goToJourney(page: Page, index: number): Promise<Snapshot> {
  return goToFrame(page, index * 90);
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
  return page.evaluate(async (minimumSamples) => {
    const read = (window as unknown as { __journeyCarousel: () => Snapshot }).__journeyCarousel;
    const style = (element: Element): CSSStyleDeclaration => getComputedStyle(element);
    const number = (value: string): number => Number.parseFloat(value) || 0;
    const matrix = (element: Element): DOMMatrixReadOnly => new DOMMatrixReadOnly(style(element).transform);
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const out: Sample[] = [];
    const startY = window.scrollY;
    const travel = window.innerHeight * 0.95 * 3;
    const maxY = startY + travel * 0.9;
    let lastFrame = -1;
    let lastY = startY;

    const readSample = (): Sample => {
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
    };

    // A slow software renderer can starve the scrub's requestAnimationFrame loop while the test
    // polls. Keep a slow forward trickle of scroll events alive so the snap timer never fires
    // between samples, and read only once the island's drawn frame has actually advanced.
    const keepAlive = window.setInterval(() => {
      if (window.scrollY < maxY) window.scrollBy(0, 1);
    }, 40);
    try {
      const deadline = performance.now() + 90000;
      while (performance.now() < deadline) {
        if (out.length >= minimumSamples && lastFrame >= 75) break;
        if (out.length >= 32 || window.scrollY >= maxY) break;
        // Three small wheel steps, then read: the scroll never ends, so ScrollTrigger does not snap.
        for (let step = 0; step < 3; step++) {
          window.scrollBy(0, 20);
          await wait(24);
        }
        await wait(60);
        const until = performance.now() + 8000;
        while (performance.now() < until) {
          const state = read();
          if (state.frame > lastFrame + 0.5 && window.scrollY > lastY) break;
          await wait(16);
        }
        const sample = readSample();
        if (sample.snapshot.frame <= lastFrame || sample.y <= lastY) continue;
        out.push(sample);
        lastFrame = sample.snapshot.frame;
        lastY = sample.y;
      }
    } finally {
      window.clearInterval(keepAlive);
    }
    return out;
  }, count);
}

/**
 * The landing's static script graph: its scripts, module preloads and island entries, plus every
 * chunk they import statically. `import()` is lazy and stays out, which is the point of the budget.
 */
async function staticGraph(request: APIRequestContext): Promise<{ url: string; body: Buffer }[]> {
  const html = await (await request.get("/")).text();
  const queue: string[] = [];
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) queue.push(match[1]);
  for (const match of html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)) queue.push(match[1]);
  for (const match of html.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*rel="modulepreload"/g)) queue.push(match[1]);
  for (const match of html.matchAll(/\b(?:component-url|renderer-url|before-hydration-url)="([^"]+)"/g))
    queue.push(match[1]);

  const files = new Map<string, Buffer>();
  while (queue.length > 0) {
    const url = queue.shift()!;
    if (files.has(url)) continue;
    const response = await request.get(url);
    expect(response.ok(), `the landing's script ${url} answers 200`).toBe(true);
    const body = Buffer.from(await response.body());
    files.set(url, body);
    for (const match of body
      .toString("utf8")
      .matchAll(/(?:\bimport|\bexport)\s*(?:[\w*{}\s,$]+?\s*from\s*)?["']([^"']+\.m?js)["']/g)) {
      if (/^https?:/.test(match[1])) continue;
      const next = new URL(match[1], new URL(url, "http://landing.local")).pathname;
      if (!files.has(next)) queue.push(next);
    }
  }
  return [...files].map(([url, body]) => ({ url, body }));
}

async function resources(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => /\.m?js(\?|$)/.test(url)),
  );
}

/** The first chunk in `urls` whose body carries a Player-only marker, or null. */
async function firstPlayerChunk(request: APIRequestContext, urls: string[]): Promise<string | null> {
  for (const url of urls) {
    const response = await request.get(url);
    if (!response.ok()) continue;
    const body = await response.text();
    if (LAZY_MARKERS.some((marker) => marker.test(body))) return url;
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
    for (const file of graph) {
      const body = file.body.toString("utf8");
      for (const marker of LAZY_MARKERS) expect(body).not.toMatch(marker);
    }
    const total = graph.reduce((sum, file) => sum + gzipSync(file.body, { level: 9 }).length, 0);
    console.log(`landing first-route JavaScript: ${(total / 1024).toFixed(1)} KB gzip of 150 KB`);
    expect(total).toBeLessThanOrEqual(BUDGET);

    // Nothing Remotion-shaped was fetched at the top of the page either.
    const before = await resources(page);
    expect(await firstPlayerChunk(request, before)).toBeNull();

    // Reaching the section hydrates the island and the Player arrives through a dynamic import().
    await page.locator(SECTION).scrollIntoViewIfNeeded();
    await expect
      .poll(() => page.evaluate(() => Boolean(window.__journeyCarousel)), { timeout: 30000 })
      .toBe(true);
    await expect(page.locator(".jc-player > *").first()).toBeAttached({ timeout: 30000 });
    const after = await resources(page);
    const added = after.filter((url) => !before.includes(url));
    expect(added.length).toBeGreaterThan(0);
    expect(await firstPlayerChunk(request, added)).not.toBeNull();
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
    expect(await firstPlayerChunk(await page.context().request, loaded)).toBeNull();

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
    await goToJourney(page, 0);

    const first = await sample(page);
    expect(first.snapshot.pinned).toBe(true);
    expect(first.stageTop).toBe(0);
    expect(first.snapshot.index).toBe(0);
    expect(first.snapshot.frame).toBeLessThan(8);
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
    const snap = (await snapshot(page)).snap;
    expect(snap).not.toBeNull();
    expect(snap!.inertia).toBe(false);
    expect(snap!.directional).toBe(false);

    for (let index = 0; index < TITLES.length; index++) {
      await goToJourney(page, index);
      await expect(page.locator("[data-jc-count]")).toHaveText(`0${index + 1} / 04`);
      await expect(page.locator(".jc-caption h3")).toHaveText(TITLES[index]);
      await expect(page.locator(".jc-caption")).toHaveCSS("opacity", "1");
      const read = await snapshot(page);
      expect(read.index).toBe(index);
      expect(read.frame / 90).toBeCloseTo(index, 0);
      expect(read.pinned).toBe(true);
      // The stage is sticky in the section; the last journey sits at the very end of the travel.
      const stageTop = await page.evaluate(() => Math.round(document.querySelector(".jc-stage")!.getBoundingClientRect().top));
      expect(Math.abs(stageTop)).toBeLessThanOrEqual(8);
      await expect(page.locator(".jc-player img").first()).toBeAttached();
    }

    // Between journeys the carousel lands on the nearer one, forwards and backwards.
    await goToFrame(page, 126);
    await expect(page.locator("[data-jc-count]")).toHaveText("02 / 04");
    expect((await snapshot(page)).index).toBe(1);

    // From journey 4 back to a position closer to journey 3: the snap is not directional.
    await goToFrame(page, 210);
    await expect(page.locator("[data-jc-count]")).toHaveText("03 / 04");
    expect((await snapshot(page)).index).toBe(2);
  });

  test("Previous and Next scroll to a journey and the ends disable the control", async ({ page }) => {
    await open(page);
    await waitForState(page, "enhanced");
    await goToJourney(page, 0);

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
    const stageTop = await page.evaluate(() => Math.round(document.querySelector(".jc-stage")!.getBoundingClientRect().top));
    expect(Math.abs(stageTop)).toBeLessThanOrEqual(1);
  });

  test("the section at 1280 px is captured as evidence in the default state", async ({ page }) => {
    await open(page);
    await waitForState(page, "enhanced");
    await goToJourney(page, 1);
    await page.locator(".jc-stage").screenshot({ path: "evidence/032/S-1-default-desktop.png" });
  });

  test("the section at 390 px is captured as evidence in the default state", async ({ page }) => {
    await open(page, PHONE);
    await waitForState(page, "enhanced");
    await goToJourney(page, 1);
    const stageTop = await page.evaluate(() => Math.round(document.querySelector(".jc-stage")!.getBoundingClientRect().top));
    expect(Math.abs(stageTop)).toBeLessThanOrEqual(1);
    await page.locator(".jc-stage").screenshot({ path: "evidence/032/S-1-default-mobile.png" });
  });
});
