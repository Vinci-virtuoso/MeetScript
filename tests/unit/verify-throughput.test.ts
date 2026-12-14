import { describe, expect, it } from "vitest";
import config from "../../playwright.config.js";

// Ticket 049 runs `npm run verify` under the factory's 60 minute cap. The mocked browser suite
// can run in parallel on the 2-core runner, while the software-WebGL motion suite must stay
// serial so frame deadlines are not starved. These bounds keep the full suite intact and inside
// the release verification window.
describe("release verification throughput", () => {
  it("parallelizes the mocked browser project and keeps the motion project serial", () => {
    const projects = config.projects ?? [];
    const chromium = projects.find((project) => project.name === "chromium");
    const motion = projects.find((project) => project.name === "motion");
    expect(chromium).toBeTruthy();
    expect(motion).toBeTruthy();
    expect(config.fullyParallel).toBe(true);
    expect(chromium?.workers).toBeGreaterThanOrEqual(2);
    expect(motion?.workers).toBe(1);
    expect(motion?.retries).toBe(2);
  });
});
