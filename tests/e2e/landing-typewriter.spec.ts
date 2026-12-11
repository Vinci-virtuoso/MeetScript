// The hero typewriter island: the poster is the LCP image, three.js arrives only after the first
// paint, the sample types itself once and every stop rule holds, the visitor can type, the machine
// names its parts, it turns toward a fine pointer, and the loop stops off-screen, in a hidden tab
// and on unmount.
//
// The suite default is reduced motion (playwright.config.js); the motion scenarios opt back in with
// test.use({ reducedMotion: "no-preference" }). Reading a scene value goes through window.__hero,
// the diagnostics that astro.config.mjs injects into every build outside a Cloudflare environment.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// Software WebGL (SwiftShader) renders the scene's shaded pixels on the CPU, so one frame can take
// over a second here. The scene catches up in real time and holds a key down for one frame, so the
// assertions below read the same states a phone shows, only more slowly.
test.setTimeout(180000);

const STAGE = '[data-motion="Hero scene"]';
const CONTROLS = '[aria-label="Typewriter controls"]';
const SHEET = "#tw-input";

type Snapshot = {
  ready: boolean;
  live: boolean;
  visible: boolean;
  pageVisible: boolean;
  playing: boolean;
  sampleAt: number;
  sampleLength: number;
  text: string;
  inked: string[];
  line: number;
  col: number;
  sheet: number;
  words: number;
  counter: string;
  ink: string;
  sound: boolean;
  carriageX: number;
  paperBottom: number;
  keyY: Record<string, number>;
  keyBaseY: Record<string, number>;
  keyPresses: number;
  tilt: { x: number; y: number };
  halo: string;
  hover: string;
  label: string;
  frames: number;
  running: boolean;
  tweening: number;
  reduced: boolean;
  destroyed: boolean;
  timings: { key: number; carriage: number };
  memory: { geometries: number; textures: number };
  created: { geometries: number; materials: number; textures: number };
  disposed: {
    geometries: number;
    materials: number;
    textures: number;
    shadow: boolean;
    environment: boolean;
    renderer: boolean;
  };
};

const degrees = (radians: number) => (radians * 180) / Math.PI;

async function state(page: Page): Promise<Snapshot> {
  return page.evaluate(() => (window as unknown as { __hero: { state: () => Snapshot } }).__hero.state());
}

async function partPoint(page: Page, part: string) {
  return page.evaluate(
    (name) =>
      (window as unknown as { __hero: { partPoint: (p: string) => { x: number; y: number } | null } }).__hero.partPoint(name),
    part,
  );
}

/** Sample the scene on a 16 ms timer, independent of the render loop's rate. */
async function record(page: Page, milliseconds: number): Promise<Snapshot[]> {
  return page.evaluate(async (ms) => {
    const api = (window as unknown as { __hero: { state: () => Snapshot } }).__hero;
    const out: Snapshot[] = [];
    const start = performance.now();
    while (performance.now() - start < ms) {
      out.push(api.state());
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return out;
  }, milliseconds);
}

async function open(page: Page, width = 1280) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.goto("/");
  await expect(page.locator(STAGE)).toBeVisible();
}

async function live(page: Page, width = 1280) {
  await open(page, width);
  const canvas = page.locator('canvas[data-ready="true"]');
  await expect(canvas).toBeAttached({ timeout: 90000 });
  await expect(canvas).toHaveCSS("opacity", "1");
}

test.beforeEach(async ({ page }) => {
  await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204 }));
});

test.describe("poster first", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the hero poster is the largest contentful paint before 2.5 s and three.js loads after the first paint", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 40,
      downloadThroughput: 1_250_000,
      uploadThroughput: 375_000,
    });
    await page.addInitScript(() => {
      const w = window as unknown as { lcp?: { time: number; url: string; tag: string }; cls?: number };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { url?: string; element?: Element })[]) {
          w.lcp = { time: entry.startTime, url: entry.url ?? "", tag: entry.element?.tagName ?? "" };
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { hadRecentInput?: boolean; value?: number })[]) {
          if (!entry.hadRecentInput) w.cls = (w.cls ?? 0) + (entry.value ?? 0);
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    await open(page, 390);
    await expect(page.locator('canvas[data-ready="true"]')).toBeAttached({ timeout: 90000 });

    const metrics = await page.evaluate(() => {
      const w = window as unknown as { lcp?: { time: number; url: string; tag: string }; cls?: number };
      const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      const lazy = resources.find((entry) => /typewriter|three/.test(entry.name));
      return {
        lcp: w.lcp,
        cls: w.cls ?? 0,
        firstPaint: performance.getEntriesByName("first-paint")[0]?.startTime ?? 0,
        lazy: lazy ? { name: lazy.name, start: lazy.startTime } : null,
      };
    });

    expect(metrics.lcp?.tag).toBe("IMG");
    expect(metrics.lcp?.url).toContain("hero-poster");
    expect(metrics.lcp?.time ?? Infinity).toBeLessThan(2500);
    expect(metrics.cls).toBeLessThan(0.1);
    expect(metrics.lazy, "the lazy three.js chunk must load at all").not.toBeNull();
    expect(metrics.lazy!.start).toBeGreaterThanOrEqual(metrics.firstPaint);
  });
});

test.describe("live scene", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the control bar carries the two ink swatches, Type, Carriage return, Line feed, New sheet and Sound only", async ({
    page,
  }) => {
    await live(page);
    const bar = page.locator(CONTROLS);
    await expect(bar).toBeVisible();
    for (const name of [
      "Black ink",
      "Vermilion ink",
      "Stop the sample and type",
      "Carriage return",
      "Line feed",
      "New sheet",
      "Sound",
    ]) {
      await expect(bar.getByRole("button", { name, exact: true })).toBeVisible();
    }
    const names = await bar
      .getByRole("button")
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent ?? ""));
    for (const banned of ["Pause", "Play", "Replay", "Download"]) {
      expect(names.join(" | ")).not.toContain(banned);
    }
    // Type keeps the visible label while its accessible name says what selecting it stops.
    await expect(bar.getByRole("button", { name: "Stop the sample and type" })).toHaveText("Type");
    await expect(bar.getByRole("button", { name: "Black ink" })).toHaveAttribute("aria-pressed", "true");
    await expect(bar.getByRole("button", { name: "Sound" })).toHaveAttribute("aria-pressed", "false");
  });

  test("the sample is still running once the scene reports live, even after a slow first render", async ({ page }) => {
    await live(page);
    const now = await state(page);
    // The sample starts on the first rendered frame; a slow shader warm-up must stretch it, not skip it.
    expect(now.playing).toBe(true);
    expect(now.sampleAt).toBeLessThan(now.sampleLength);
  });

  test("the sample presses its keys, prints on the sheet, moves and returns the carriage, feeds the paper and counts", async ({
    page,
  }) => {
    await live(page);
    // Software WebGL can drop under 1 fps on a loaded 2-core suite, so the sample needs enough
    // wall time to reach a line end; the assertions below stay the same.
    const frames = await record(page, 60000);
    const first = frames[0]!;
    const last = frames[frames.length - 1]!;

    expect(first.playing).toBe(true);
    expect(last.sampleAt).toBeGreaterThan(first.sampleAt);
    expect(last.text.length).toBeGreaterThan(first.text.length);
    // Every typed character presses a key on the machine.
    expect(last.keyPresses).toBeGreaterThan(first.keyPresses);
    expect(last.keyPresses).toBeGreaterThan(0);
    // The carriage moves one column at a time.
    expect(frames.some((frame) => Math.abs(frame.carriageX - first.carriageX) > 0.05)).toBe(true);
    // A line end returns the carriage and feeds the paper up one line.
    const lineEnd = frames.findIndex((frame, index) => index > 0 && frame.line > frames[index - 1]!.line);
    expect(lineEnd, "the sample must reach a line end").toBeGreaterThan(0);
    const before = frames[lineEnd - 1]!;
    const after = frames[lineEnd]!;
    expect(after.col).toBeLessThan(before.col);
    // The carriage runs left along the line and comes back right at the line end. The return eases
    // over the carriage duration, so on a sub-1 fps renderer the sampled line-end frame can still
    // hold the last printed column; at least one frame at or after it must show the travel back.
    expect(Math.min(...frames.map((frame) => frame.carriageX))).toBeLessThan(first.carriageX - 0.3);
    expect(Math.max(...frames.slice(lineEnd).map((frame) => frame.carriageX))).toBeGreaterThan(before.carriageX);
    // The paper feeds up as the lines build: the sheet sits higher at the end than at the start.
    expect(last.paperBottom).toBeGreaterThan(first.paperBottom);
    // The sheet counter follows the sheet and the column.
    expect(last.counter).not.toBe(first.counter);
    expect(last.counter).toMatch(/Sheet 001/);
    // Stop the sample before reading the live counter, or it advances past the recorded line while
    // a slow renderer is still typing.
    await page.locator(CONTROLS).getByRole("button", { name: "Stop the sample and type" }).click();
    const stopped = await state(page);
    expect(stopped.playing).toBe(false);
    await expect(page.locator('[data-tw="counter"]')).toContainText("Sheet 001");
    await expect(page.locator('[data-tw="counter"]')).toContainText(`Ln ${String(stopped.line).padStart(2, "0")}`);
  });

  test("Type stops the sample at once and focuses the sheet", async ({ page }) => {
    await live(page);
    expect((await state(page)).playing).toBe(true);
    await page.locator(CONTROLS).getByRole("button", { name: "Stop the sample and type" }).click();
    const stopped = await state(page);
    expect(stopped.playing).toBe(false);
    await expect(page.locator(SHEET)).toBeFocused();
    const frozen = (await state(page)).text.length;
    await page.waitForTimeout(500);
    expect((await state(page)).text.length).toBe(frozen);
    await expect(page.locator(STAGE)).toHaveClass(/is-typing/);
  });

  test("the paper stops the sample at once", async ({ page }) => {
    await live(page);
    expect((await state(page)).playing).toBe(true);
    const point = await partPoint(page, "focus");
    expect(point).not.toBeNull();
    await page.mouse.click(point!.x, point!.y);
    expect((await state(page)).playing).toBe(false);
    await expect(page.locator(SHEET)).toBeFocused();
  });

  test("any control stops the sample at once", async ({ page }) => {
    await live(page);
    expect((await state(page)).playing).toBe(true);
    await page.locator(CONTROLS).getByRole("button", { name: "Line feed" }).click();
    expect((await state(page)).playing).toBe(false);
    const frozen = (await state(page)).sampleAt;
    await page.waitForTimeout(400);
    expect((await state(page)).sampleAt).toBe(frozen);
  });

  test("the sample stops off-screen and in a hidden tab", async ({ page }) => {
    await live(page);
    expect((await state(page)).playing).toBe(true);
    await page.locator("#final-title").scrollIntoViewIfNeeded();
    await expect.poll(async () => (await state(page)).playing).toBe(false);
    await page.locator(STAGE).scrollIntoViewIfNeeded();
    const resumed = (await state(page)).sampleAt;
    await page.waitForTimeout(300);
    expect((await state(page)).sampleAt).toBe(resumed);

    await page.reload();
    await expect(page.locator('canvas[data-ready="true"]')).toBeAttached({ timeout: 20000 });
    expect((await state(page)).playing).toBe(true);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(async () => (await state(page)).playing).toBe(false);
  });

  test("typing prints in the chosen ink, moves the carriage, backspaces, returns and feeds lines", async ({ page }) => {
    await live(page);
    const bar = page.locator(CONTROLS);
    await bar.getByRole("button", { name: "Stop the sample and type" }).click();
    await bar.getByRole("button", { name: "New sheet" }).click();
    await expect.poll(async () => (await state(page)).text).toBe("");

    await bar.getByRole("button", { name: "Stop the sample and type" }).click();
    await expect(page.locator(SHEET)).toBeFocused();
    await page.keyboard.type("abc");
    let now = await state(page);
    expect(now.text).toBe("abc");
    expect(now.col).toBe(4);
    expect(now.inked.at(-1)).toBe("type");

    // A key travels down on the machine while typing, and comes back up.
    await page.keyboard.press("d");
    await expect
      .poll(
        async () => {
          const now = await state(page);
          return now.keyTravel.key === "D" ? now.keyTravel.depth : 0;
        },
        { timeout: 20000 },
      )
      .toBeGreaterThan(0.5);
    await expect
      .poll(
        async () => {
          const now = await state(page);
          return now.keyBaseY.D! - now.keyY.D!;
        },
        { timeout: 20000 },
      )
      .toBe(0);

    await page.keyboard.press("Backspace");
    now = await state(page);
    expect(now.text).toBe("abc");

    // Enter returns the carriage and feeds the paper.
    const beforeReturn = await state(page);
    await page.keyboard.press("Enter");
    now = await state(page);
    expect(now.line).toBe(beforeReturn.line + 1);
    expect(now.col).toBe(1);
    expect(now.paperBottom).toBeGreaterThan(beforeReturn.paperBottom);
    expect(now.carriageX).toBeGreaterThan(beforeReturn.carriageX);

    // Line feed keeps the column.
    await page.keyboard.type("xy");
    const beforeFeed = await state(page);
    expect(beforeFeed.col).toBe(3);
    await bar.getByRole("button", { name: "Line feed" }).click();
    now = await state(page);
    expect(now.line).toBe(beforeFeed.line + 1);
    expect(now.col).toBe(3);

    // Ink: the chosen swatch decides the ink the next character prints in.
    await bar.getByRole("button", { name: "Vermilion ink" }).click();
    await expect(bar.getByRole("button", { name: "Vermilion ink" })).toHaveAttribute("aria-pressed", "true");
    await bar.getByRole("button", { name: "Stop the sample and type" }).click();
    await page.keyboard.type("z");
    now = await state(page);
    expect(now.text.endsWith("z")).toBe(true);
    expect(now.inked.at(-1)).toBe("cite");

    // The Carriage return control returns the carriage.
    const beforeControl = await state(page);
    await bar.getByRole("button", { name: "Carriage return" }).click();
    now = await state(page);
    expect(now.line).toBe(beforeControl.line + 1);
    expect(now.col).toBe(1);

    // Escape leaves the sheet and puts focus back on Type.
    await bar.getByRole("button", { name: "Stop the sample and type" }).click();
    await expect(page.locator(SHEET)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(bar.getByRole("button", { name: "Stop the sample and type" })).toBeFocused();
  });

  test("a full sheet starts a new one", async ({ page }) => {
    await live(page);
    const bar = page.locator(CONTROLS);
    await bar.getByRole("button", { name: "Stop the sample and type" }).click();
    await bar.getByRole("button", { name: "New sheet" }).click();
    await expect.poll(async () => (await state(page)).text).toBe("");
    await expect(page.locator('[data-tw="counter"]')).toContainText("Sheet 002");
    await bar.getByRole("button", { name: "Stop the sample and type" }).click();
    await expect(page.locator(SHEET)).toBeFocused();
    // 21 lines of 30 columns fill one sheet; the next character starts the next sheet. One input
    // event carries the characters through the same sheet field path a paste or autofill uses.
    await page.locator(SHEET).evaluate((element, text) => {
      const field = element as HTMLTextAreaElement;
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }, "a".repeat(640));
    const now = await state(page);
    expect(now.sheet).toBe(3);
    expect(now.line).toBe(1);
    expect(now.text.length).toBe(10);
    expect(now.text).toBe("a".repeat(10));
  });

  test("a physical part names itself in an ink label with a focus halo on hover and on focus", async ({ page }) => {
    await live(page);
    const bar = page.locator(CONTROLS);
    const label = page.locator(`${STAGE} .tw-label`);

    await bar.getByRole("button", { name: "Carriage return" }).focus();
    await expect(label).toBeVisible();
    await expect(label).toHaveText("Carriage return \u21b5");
    await expect.poll(async () => (await state(page)).halo).toBe("return");
    await expect(page.locator(STAGE)).toHaveAttribute("data-tw-hover", "return");

    await bar.getByRole("button", { name: "Stop the sample and type" }).focus();
    await expect(label).toHaveText("Paper · select, then type");
    await expect.poll(async () => (await state(page)).halo).toBe("focus");

    // The machine eases toward the pointer, so a part can shift under a single move; re-read its
    // projected point and move again until the hover lands, as a visitor's hand would.
    for (let attempt = 0; attempt < 3; attempt++) {
      const point = await partPoint(page, "return");
      await page.mouse.move(point!.x, point!.y);
      if ((await page.locator(STAGE).getAttribute("data-tw-hover")) === "return") break;
      await page.waitForTimeout(200);
    }
    await expect(label).toHaveText("Carriage return \u21b5");
    await expect(page.locator(STAGE)).toHaveAttribute("data-tw-hover", "return");

    for (let attempt = 0; attempt < 3; attempt++) {
      const knob = await partPoint(page, "feed");
      await page.mouse.move(knob!.x, knob!.y);
      if ((await page.locator(STAGE).getAttribute("data-tw-hover")) === "feed") break;
      await page.waitForTimeout(200);
    }
    await expect(label).toHaveText("Platen knob · feed one line");
  });

  test("a fine pointer turns the machine at most 4 degrees of yaw and 2 of pitch, eased", async ({ page }) => {
    await live(page);
    // The scene reads the pointer against the canvas, which can be taller than the stage box.
    const box = await page.locator('canvas[data-ready="true"]').boundingBox();
    expect(box).not.toBeNull();
    // The tilt eases toward the pointer on the render loop, so each step is polled.
    await page.mouse.move(box!.x + box!.width * 0.94, box!.y + box!.height * 0.15);
    await expect.poll(async () => (await state(page)).tilt.x, { timeout: 20000 }).toBeGreaterThan(0.005);
    await expect.poll(async () => (await state(page)).tilt.y, { timeout: 20000 }).toBeGreaterThan(0.0005);
    let now = await state(page);
    expect(now.tilt.x).toBeGreaterThan(0.005);
    expect(Math.abs(degrees(now.tilt.x))).toBeLessThanOrEqual(4);
    expect(Math.abs(degrees(now.tilt.y))).toBeLessThanOrEqual(2);

    await page.mouse.move(box!.x + box!.width * 0.06, box!.y + box!.height * 0.9);
    await expect.poll(async () => (await state(page)).tilt.x, { timeout: 20000 }).toBeLessThan(-0.005);
    await expect.poll(async () => (await state(page)).tilt.y, { timeout: 20000 }).toBeLessThan(-0.0005);
    now = await state(page);
    expect(Math.abs(degrees(now.tilt.x))).toBeLessThanOrEqual(4);
    expect(Math.abs(degrees(now.tilt.y))).toBeLessThanOrEqual(2);
  });

  test("the render loop stops off-screen and in a hidden tab, and unmount disposes every GPU resource", async ({
    page,
  }) => {
    await live(page);
    const frames = async () => (await state(page)).frames;

    await page.locator("#final-title").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const paused = await frames();
    await page.waitForTimeout(1000);
    expect(await frames()).toBe(paused);

    await page.locator(STAGE).scrollIntoViewIfNeeded();
    await expect.poll(frames, { timeout: 5000 }).toBeGreaterThan(paused);

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(200);
    const hidden = await frames();
    await page.waitForTimeout(1000);
    expect(await frames()).toBe(hidden);

    await page.evaluate(() => {
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(frames, { timeout: 5000 }).toBeGreaterThan(hidden);

    const before = await state(page);
    expect(before.memory.geometries).toBeGreaterThan(10);
    expect(before.memory.textures).toBeGreaterThan(10);
    expect(before.created.geometries).toBeGreaterThan(10);
    await page.evaluate(() => (window as unknown as { __hero: { destroy: () => void } }).__hero.destroy());
    await expect(page.locator("canvas")).toHaveCount(0);
    const after = await state(page);
    expect(after.destroyed).toBe(true);
    expect(after.running).toBe(false);
    expect(after.memory.geometries).toBe(0);
    // The scene's own textures go to zero; three keeps one internal texture of its PMREM environment.
    expect(after.memory.textures).toBeLessThanOrEqual(1);
    expect(after.disposed.shadow).toBe(true);
    expect(after.disposed.environment).toBe(true);
    expect(after.disposed.geometries).toBe(before.created.geometries);
    expect(after.disposed.materials).toBe(before.created.materials);
    expect(after.disposed.textures).toBe(before.created.textures);
    expect(after.disposed.renderer).toBe(true);
    await expect(page.locator(`${STAGE} picture img`)).toHaveCSS("opacity", "1");
  });

  test("the hero at 1280 px is captured as evidence in the default state", async ({ page }) => {
    await live(page);
    await expect.poll(async () => (await state(page)).playing, { timeout: 120000 }).toBe(false);
    await page.getByRole("heading", { level: 1 }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page
      .locator('section[aria-labelledby="hero-title"]')
      .screenshot({ path: "evidence/030/S-1-default-desktop.png" });
  });

  test("the hero at 390 px is captured as evidence in the default state", async ({ page }) => {
    await live(page, 390);
    await expect.poll(async () => (await state(page)).playing, { timeout: 120000 }).toBe(false);
    await page.getByRole("heading", { level: 1 }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page
      .locator('section[aria-labelledby="hero-title"]')
      .screenshot({ path: "evidence/030/S-1-default-mobile.png" });
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the poster stays with Start the typewriter, no canvas and no tilt, and starting types at once", async ({
    page,
  }) => {
    await open(page);
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator(`${STAGE} picture img`)).toBeVisible();
    await expect(page.locator(STAGE)).toHaveAttribute("data-tw-state", "reduced");
    const start = page.getByRole("button", { name: "Start the typewriter" });
    await expect(start).toBeVisible();
    await expect(page.locator(CONTROLS)).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { __lenisStarted?: boolean }).__lenisStarted ?? false)).toBe(
      false,
    );

    await start.click();
    await expect(page.locator('canvas[data-ready="true"]')).toBeAttached({ timeout: 90000 });
    const mounted = await state(page);
    expect(mounted.reduced).toBe(true);
    expect(mounted.timings.key).toBe(0);
    expect(mounted.timings.carriage).toBe(0);
    expect(mounted.playing).toBe(false);

    await page.locator(SHEET).focus();
    await page.keyboard.type("hi");
    const typed = await state(page);
    expect(typed.text).toBe("hi");
    expect(typed.tweening).toBe(0);
    expect(typed.col).toBe(3);

    const box = await page.locator(STAGE).boundingBox();
    await page.mouse.move(box!.x + box!.width * 0.9, box!.y + box!.height * 0.2);
    await page.waitForTimeout(300);
    expect((await state(page)).tilt).toEqual({ x: 0, y: 0 });
  });

  test("the hero at 1280 px is captured as evidence with reduced motion", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("button", { name: "Start the typewriter" })).toBeVisible();
    await page
      .locator('section[aria-labelledby="hero-title"]')
      .screenshot({ path: "evidence/030/S-1-reduced-desktop.png" });
  });

  test("the hero at 390 px is captured as evidence with reduced motion", async ({ page }) => {
    await open(page, 390);
    await expect(page.getByRole("button", { name: "Start the typewriter" })).toBeVisible();
    await page
      .locator('section[aria-labelledby="hero-title"]')
      .screenshot({ path: "evidence/030/S-1-reduced-mobile.png" });
  });
});

test.describe("fallbacks", () => {
  test.use({ reducedMotion: "no-preference" });

  test("without WebGL the poster stays with a one-line note, no error reaches the console and the page is usable", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
        value: function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
          return String(kind).includes("webgl") ? null : Reflect.apply(original, this, [kind, ...args]);
        },
      });
    });
    await open(page);
    await expect(page.locator(STAGE)).toHaveAttribute("data-tw-state", "nowebgl");
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator(`${STAGE} picture img`)).toBeVisible();
    await expect(
      page.getByText("This browser cannot draw the 3D typewriter, so this is a still frame of the sample sheet."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Get your meeting agent/ }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a lost WebGL context falls back to the poster without a console error", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await live(page);
    const canvas = page.locator("canvas[data-ready=\"true\"]");
    await canvas.evaluate((element) =>
      (element as HTMLCanvasElement)
        .getContext("webgl2")!
        .getExtension("WEBGL_lose_context")!
        .loseContext(),
    );
    await expect(page.locator("canvas")).toHaveCount(0, { timeout: 10000 });
    await expect(page.locator(STAGE)).toHaveAttribute("data-tw-state", "nowebgl");
    await expect(page.locator(`${STAGE} picture img`)).toHaveCSS("opacity", "1");
    await expect(page.getByRole("link", { name: /Get your meeting agent/ }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});
