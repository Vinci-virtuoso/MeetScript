import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root));
const text = (path: string) => read(path).toString("utf8");

const SKILLS = [
  "shadcn",
  "migrate-radix-to-base",
  "better-ui",
  "better-typography",
  "better-colors",
  "better-accessibility",
  "better-layout",
  "better-writing",
  "better-interface",
  "interface-review",
  "state-machine",
  "break",
];

describe("scaffold", () => {
  it("pins every dependency to an exact version and ships the verify gate", () => {
    const pkg = JSON.parse(text("package.json"));
    expect(typeof pkg.scripts.verify).toBe("string");
    expect(pkg.scripts.verify.length).toBeGreaterThan(0);
    for (const name of ["dependencies", "devDependencies"] as const) {
      for (const [dep, version] of Object.entries(pkg[name] ?? {})) {
        expect(version, `${dep} must be pinned`).toMatch(/^\d+\.\d+\.\d+/);
        expect(version, `${dep} must not be loose`).not.toMatch(/^[\^~*]|^latest$/);
      }
    }
  });

  it("vendors every agent skill under .claude/skills", () => {
    for (const name of SKILLS) {
      expect(existsSync(new URL(`.claude/skills/${name}/SKILL.md`, root)), name).toBe(true);
    }
  });

  it("copies the approved tokens byte for byte", () => {
    expect(read("src/styles/tokens.css").equals(read(".spec/design/tokens.css"))).toBe(true);
  });

  it("loads /tokens.css first in the shared layout", () => {
    const base = text("src/layouts/Base.astro");
    const stylesheets = [...base.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map((m) => m[0]);
    expect(stylesheets.length).toBeGreaterThan(0);
    expect(stylesheets[0]).toContain('/tokens.css');
  });
});
