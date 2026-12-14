import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("accounts for each of the 28 numbered inbox audit findings exactly once", () => {
  const report = readFileSync(new URL("../../.spec/inbox-remediation-release.md", import.meta.url), "utf8");
  const items = Array.from(report.matchAll(/^\| (\d+) /gm), match => Number(match[1]));
  expect(items.sort((a, b) => a - b)).toEqual(Array.from({ length: 28 }, (_, i) => i + 1));
});
