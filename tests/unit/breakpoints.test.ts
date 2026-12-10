// The design's breakpoints are 768 px and 1200 px (architecture 8b). Tailwind emits an arbitrary
// min-[Npx] variant in the order it meets the utility while scanning, so a 1200 px utility declared
// in one file could be emitted before a 768 px (md:) utility declared in another and lose at 1280 px.
// The 1200 px breakpoint is therefore a named theme breakpoint (wide, 75rem), which Tailwind sorts
// after md. Ticket 033 repairs the regression; this guard keeps an arbitrary variant out again.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url).pathname;

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

describe("the design breakpoints", () => {
  it("declares the 1200 px breakpoint as a theme breakpoint so it sorts after md", () => {
    const css = readFileSync(join(root, "src/styles/global.css"), "utf8");
    expect(css).toMatch(/@theme\s*\{[^}]*--breakpoint-wide:\s*75rem/);
  });

  it("uses no arbitrary 1200 px media variant in the source", () => {
    const offenders = walk(join(root, "src"))
      .filter((path) => /\.(astro|tsx|ts|css)$/.test(path))
      .filter((path) => readFileSync(path, "utf8").includes("min-[1200px]:"))
      .map((path) => path.slice(root.length));
    expect(offenders).toEqual([]);
  });

  it("uses the named wide breakpoint for the journey carousel's 1200 px gutters", () => {
    const source = readFileSync(join(root, "src/components/landing/JourneyCarousel.tsx"), "utf8");
    expect(source).toContain("wide:px-12");
  });
});
