import { defineConfig, devices } from "@playwright/test";

// Runs against the production build served by wrangler dev (workerd), not astro dev, so the
// pipeline, bindings and headers under test are the deployed ones. `npm run verify` builds and
// migrates before this starts; the webServer command only serves.
const baseURL = "http://127.0.0.1:8787";
const MOTION_SPECS = /landing-(motion|typewriter|scene-ride|carousel)\.spec\.ts$/;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.{js,ts}",
  fullyParallel: true,
  // The 2-core release runner defaults to one worker. Two workers finish the mocked browser
  // project well inside the 60 minute verify cap; the motion project overrides this to one.
  workers: 2,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    // Animations (GSAP, three.js, CSS transitions) race axe and screenshots. Every test runs with
    // reduced motion; a motion test opts back in with test.use({ reducedMotion: "no-preference" })
    // and waits for its animation to settle before it asserts.
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: MOTION_SPECS, workers: 2 },
    // The landing motion specs time real frames on software WebGL (no GPU) and under CPU and
    // network throttling. On a 2-core machine running the whole suite, a frame deadline can be
    // missed under load and pass on its own; these files alone get two retries. A test that
    // fails three times still fails the run, and Playwright reports any retry as flaky.
    { name: "motion", use: { ...devices["Desktop Chrome"] }, testMatch: MOTION_SPECS, retries: 2, workers: 1 },
  ],
  webServer: {
    command: "npm run preview",
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 120000,
  },
});
