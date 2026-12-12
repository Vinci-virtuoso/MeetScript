import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const file = (path: string) => new URL(path, root).pathname;
const text = (path: string) => readFileSync(new URL(path, root), "utf8");

// The deploy sequence is a shell script, so the test drives it the way the deploy stage does.
describe("deploy sequence", () => {
  it("ships an executable script that parses", () => {
    expect(existsSync(file("scripts/deploy.sh"))).toBe(true);
    expect(statSync(file("scripts/deploy.sh")).mode & 0o111).not.toBe(0);
    expect(() =>
      execFileSync("bash", ["-n", file("scripts/deploy.sh")], { stdio: "pipe" }),
    ).not.toThrow();
  });

  it("applies the remote migrations before wrangler deploy", () => {
    const script = text("scripts/deploy.sh");
    const migrate = script.indexOf("d1 migrations apply DB --remote");
    const deploy = script.indexOf("wrangler deploy");
    expect(migrate).toBeGreaterThan(-1);
    expect(deploy).toBeGreaterThan(-1);
    expect(migrate).toBeLessThan(deploy);
  });

  it("puts every required secret with printf and checks /healthz after the deploy", () => {
    const script = text("scripts/deploy.sh");
    expect(script).toMatch(/REQUIRED_SECRETS=\([^)]*JWT_SECRET/);
    expect(script).toMatch(/printf '%s' "\$\{!name\}"/);
    expect(script).not.toMatch(/echo[^\n]*\|[^\n]*secret put/);
    const deploy = script.indexOf("wrangler deploy");
    const healthz = script.indexOf("/healthz");
    expect(healthz).toBeGreaterThan(deploy);
    for (const path of ["/", "/api/openapi.json"]) expect(script).toContain(path);
  });

  it("stops before the build when a required secret is missing", () => {
    const env = { ...process.env, CLOUDFLARE_API_TOKEN: "test-token" };
    delete env.JWT_SECRET;
    const run = spawnSync("bash", [file("scripts/deploy.sh"), "production"], {
      env,
      encoding: "utf8",
    });
    const output = `${run.stdout}${run.stderr}`;
    expect(run.status).not.toBe(0);
    expect(output).toMatch(/JWT_SECRET/);
    expect(output).not.toMatch(/== build/);
  });

  it("keeps both deploy envs on distinct custom-domain origins", () => {
    const config = text("wrangler.jsonc")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/,(\s*[}\]])/g, "$1");
    const cfg = JSON.parse(config) as {
      main?: unknown;
      assets?: unknown;
      env: Record<string, { name: string; routes?: { pattern: string; custom_domain?: boolean }[]; vars: { APP_ORIGIN: string } }>;
    };
    // The custom entry exports fetch (Astro), scheduled (cron) and email (agent inbox); ticket 038.
    expect(cfg.main).toBe("src/worker.ts");
    expect(cfg.assets).toBeUndefined();
    expect(cfg.env.preview).toBeTruthy();
    expect(cfg.env.production).toBeTruthy();
    expect(cfg.env.preview.name).not.toBe(cfg.env.production.name);
    for (const name of ["preview", "production"]) {
      const origin = cfg.env[name].vars.APP_ORIGIN;
      expect(origin).toMatch(/^https:\/\/[a-z0-9-]+\.divineweb\.co$/);
      expect(origin).not.toContain("workers.dev");
      const host = origin.replace(/^https:\/\//, "");
      const route = (cfg.env[name].routes ?? []).find((entry) => entry.pattern === host);
      expect(route?.custom_domain, `${name} custom-domain route`).toBe(true);
    }
  });
});
