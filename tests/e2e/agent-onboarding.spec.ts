// S-12 Onboarding and S-18 Agent. Every state is forced with mocked responses at 390 px and
// 1280 px, axe runs on each render, a signed-out visitor goes to /sign-in with the path to return
// to, and one screenshot per screen, state and viewport is the ticket evidence (no inline style
// attribute, no native select). The invitation link carries display hints, so the offer can be
// drawn without a second API; the token itself stays opaque.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/016", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const CREATED = Date.parse("2026-10-12T10:00:00Z");
const ADDRESS = "7k2q9f@agent.meetscript.app";
const CONSENT_VERSION = "draft-1";

const AGENT = {
  id: "agent-1",
  displayName: "MeetScript - recording",
  address: ADDRESS,
  status: "ready",
  defaultWorkspaceId: "ws-1",
  defaultWorkspaceName: "Product team",
  organizerPolicyId: null,
  revision: 1,
  createdAt: CREATED,
};

const ORGANIZERS = {
  organizers: [
    { id: "org-1", organizerEmail: "priya.raman@fennellabs.io", mode: "auto", revision: 1 },
    { id: "org-2", organizerEmail: "dmitri.volkov@fennellabs.io", mode: "auto", revision: 1 },
    { id: "org-3", organizerEmail: "tomas@halvorsen-logistics.no", mode: "ask", revision: 1 },
  ],
};

const WORKSPACE = { id: "ws-1", name: "Product team", consentVersion: CONSENT_VERSION, createdAt: CREATED };

const INVITATION = {
  workspace: "Product team",
  invitedBy: "Dmitri Volkov",
  expires: "Wed 16 Dec 2026",
};

type Page = import("@playwright/test").Page;

async function expectNoSeriousViolations(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
}

async function expectCleanMarkup(page: Page): Promise<void> {
  const html = await page.content();
  expect(html).not.toContain("<select");
  expect(html).not.toContain('style="');
}

async function signedIn(page: Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }) }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "user-1", email: EMAIL, createdAt: JOINED } }) }),
  );
}

function json(page: Page, path: string, body: unknown, status = 200, delay?: Promise<void>): Promise<unknown> {
  return page.route(path, async (route) => {
    if (delay) await delay;
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
}

function noAgent(page: Page): Promise<unknown> {
  return json(page, "**/api/agent", { error: "not_found", message: "There is no agent for this account." }, 404);
}

async function shot(page: Page, screen: string, state: string, viewport: string): Promise<void> {
  // Grow the viewport to the page height first, so the sticky dock and sidebar sit at the bottom of
  // the capture instead of over the first screen.
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/016/${screen}-${state}-${viewport}.png`, fullPage: true });
}

function invitationUrl(state: "active" | "expired"): string {
  const params = new URLSearchParams({
    invitation: "inv-token-016",
    workspace: INVITATION.workspace,
    invitedBy: INVITATION.invitedBy,
    invitedByEmail: "dmitri.volkov@fennellabs.io",
    expires: state === "expired" ? "Wed 2 Dec 2026" : INVITATION.expires,
  });
  if (state === "expired") params.set("status", "expired");
  return `/onboarding?${params.toString()}`;
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("pending address is not advertised or copyable", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: { ...AGENT, addressStatus: "pending" } });
      await json(page, "**/api/agent/organizers", ORGANIZERS);
      for (const [screen, path] of [["agent", "/app/agent"], ["onboarding", "/onboarding"]] as const) {
        await page.goto(path);
        await expect(page.getByRole("main").getByText("Your agent's address is being set up")).toBeVisible();
        await expect(page.getByText(ADDRESS)).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Copy address" })).toHaveCount(0);
        await page.screenshot({ path: `evidence/039/${screen}-${viewport.name}.png` });
      }
    });

    test("S-12 signed out: the onboarding page sends the visitor to sign in and back", async ({ page }) => {
      await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
      await page.goto("/onboarding");
      await expect(page).toHaveURL(/\/sign-in\?next=%2Fonboarding$/);
    });

    test("S-12 default: an empty workspace name and an unchecked disclosure", async ({ page }) => {
      await signedIn(page);
      await noAgent(page);
      await page.goto("/onboarding");

      await expect(page.getByTestId("onboarding-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1, name: "How will people know they are recorded?" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Setup steps" })).toBeVisible();
      await expect(page.getByLabel("Workspace name")).toHaveValue("");
      await expect(page.getByRole("checkbox")).not.toBeChecked();
      await expect(page.getByText(`Disclosure, version ${CONSENT_VERSION}`)).toBeVisible();
      await expect(page.getByText(/This meeting is recorded by MeetScript/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Approve and continue" })).toBeEnabled();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-12", "default", viewport.name);
    });

    test("S-12 validation: the field error keeps the workspace name and the consent stays unchecked", async ({ page }) => {
      await signedIn(page);
      await noAgent(page);
      await page.goto("/onboarding");

      await page.getByRole("button", { name: "Approve and continue" }).click();
      await expect(page.getByText("Name your first workspace.")).toBeVisible();
      await expect(page.getByText("Approve the recording disclosure to continue.")).toBeVisible();
      await expect(page.getByLabel("Workspace name")).toHaveAttribute("aria-invalid", "true");

      const name = page.getByLabel("Workspace name");
      await name.fill("Product team");
      await page.getByRole("button", { name: "Approve and continue" }).click();
      await expect(name).toHaveValue("Product team");
      await expect(page.getByText("Name your first workspace.")).toHaveCount(0);
      await expect(page.getByText("Approve the recording disclosure to continue.")).toBeVisible();
      await expect(page.getByRole("checkbox")).not.toBeChecked();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
    });

    test("S-12 success: one POST creates the agent and the card shows the address", async ({ page }) => {
      await signedIn(page);
      await noAgent(page);
      let sent: Record<string, unknown> | null = null;
      await page.route("**/api/onboarding", async (route) => {
        sent = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ agent: AGENT, workspace: WORKSPACE }),
        });
      });
      await page.goto("/onboarding");

      await page.getByLabel("Workspace name").fill("Product team");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Approve and continue" }).click();

      await expect(page.getByTestId("onboarding-island")).toHaveAttribute("data-state", "success");
      await expect(page.getByRole("heading", { name: "Meet your agent" })).toBeVisible();
      await expect(page.locator("#main").getByText(ADDRESS)).toBeVisible();
      await expect(page.getByRole("button", { name: "Copy address" })).toBeVisible();
      await expect(page.locator("#main").getByRole("link", { name: "Open your notebook" })).toHaveAttribute("href", "/app");
      expect(sent).toEqual({ workspaceName: "Product team", consentVersion: CONSENT_VERSION });

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-12", "success", viewport.name);
    });

    test("S-12 invitation: the membership offer from the invitation link", async ({ page }) => {
      await signedIn(page);
      await noAgent(page);
      await page.goto(invitationUrl("active"));

      await expect(page.getByTestId("onboarding-island")).toHaveAttribute("data-state", "invitation");
      await expect(page.getByText("Invitation", { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: "Join Product team." })).toBeVisible();
      await expect(page.locator("#main").getByText(EMAIL)).toBeVisible();
      await expect(page.getByRole("definition").filter({ hasText: "Product team" })).toBeVisible();
      await expect(page.getByRole("definition").filter({ hasText: "Member" })).toBeVisible();
      await expect(page.getByText("Dmitri Volkov", { exact: true })).toBeVisible();
      await expect(page.getByText("Wed 16 Dec 2026")).toBeVisible();
      await expect(page.getByRole("button", { name: "Accept the invitation" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Create my own workspace instead" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-12", "invitation", viewport.name);

      await page.getByRole("button", { name: "Accept the invitation" }).click();
      await expect(page.getByTestId("onboarding-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByLabel("Workspace name")).toBeVisible();
    });

    test("S-12 error: an expired invitation offers to create the workspace instead", async ({ page }) => {
      await signedIn(page);
      await noAgent(page);
      await page.goto(invitationUrl("expired"));

      await expect(page.getByTestId("onboarding-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { level: 1, name: "This invitation expired." })).toBeVisible();
      await expect(page.getByRole("alert").filter({ hasText: "The invitation to Product team expired on Wed 2 Dec 2026." })).toBeVisible();
      await expect(page.getByText(/Ask Dmitri Volkov for a new invitation/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Create my own workspace" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Email Dmitri Volkov" })).toHaveAttribute("href", "mailto:dmitri.volkov@fennellabs.io");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-12", "error", viewport.name);

      await page.getByRole("button", { name: "Create my own workspace" }).click();
      await expect(page.getByTestId("onboarding-island")).toHaveAttribute("data-state", "default");
    });

    test("S-12 already onboarded: the same card shows the existing agent address", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT });
      await page.goto("/onboarding");

      await expect(page.getByTestId("onboarding-island")).toHaveAttribute("data-state", "success");
      await expect(page.getByRole("heading", { name: "Meet your agent" })).toBeVisible();
      await expect(page.locator("#main").getByText(ADDRESS)).toBeVisible();
      await expect(page.getByLabel("Workspace name")).toHaveCount(0);
    });

    test("S-18 signed out: the agent page sends the visitor to sign in and back", async ({ page }) => {
      await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
      await page.goto("/app/agent");
      await expect(page).toHaveURL(/\/sign-in\?next=%2Fapp%2Fagent$/);
    });

    test("S-18 default: the address, the organizers and the settings", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT });
      await json(page, "**/api/agent/organizers", ORGANIZERS);
      await page.goto("/app/agent");

      const main = page.locator("#main");
      await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1, name: "MeetScript - recording" })).toBeVisible();
      await expect(main.getByText(ADDRESS)).toBeVisible();
      await expect(main.getByText(/Owned by maya\.okafor@fennellabs\.io/)).toBeVisible();
      await expect(main.getByText(/created 12 Oct 2026/)).toBeVisible();
      await expect(main.getByText("Ready", { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Approved organizers" })).toBeVisible();
      await expect(main.getByText("Priya Raman")).toBeVisible();
      await expect(main.getByText("priya.raman@fennellabs.io")).toBeVisible();
      await expect(main.getByText("Approve automatically").first()).toBeVisible();
      await expect(main.getByText("Ask each time")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
      await expect(page.getByLabel("Display name")).toHaveValue("MeetScript");
      await expect(main.getByText("Product team")).toBeVisible();
      await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-18", "default", viewport.name);
    });

    test("S-18 save: the display name keeps the recording suffix", async ({ page }) => {
      await signedIn(page);
      let sent: Record<string, unknown> | null = null;
      await page.route("**/api/agent", async (route) => {
        if (route.request().method() === "PATCH") {
          sent = route.request().postDataJSON() as Record<string, unknown>;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ agent: { ...AGENT, displayName: "Minute taker - recording" } }),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ agent: AGENT }) });
      });
      await json(page, "**/api/agent/organizers", ORGANIZERS);
      await page.goto("/app/agent");

      const name = page.getByLabel("Display name");
      await name.fill("Minute taker");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
      expect(sent).toEqual({ displayName: "Minute taker - recording" });
    });

    test("S-18 setup-required: the disclosure alert and the setup state", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: { ...AGENT, status: "setup_required" } });
      await json(page, "**/api/agent/organizers", ORGANIZERS);
      await page.goto("/app/agent");

      await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "setup-required");
      await expect(page.getByText("Finish setting up your agent.")).toBeVisible();
      await expect(page.getByText("Approve the recording disclosure for Product team before your agent can join meetings.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Approve the disclosure" })).toHaveAttribute("href", "/onboarding");
      await expect(page.locator("#main").getByText("Set up", { exact: true })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-18", "setup-required", viewport.name);
    });

    test("S-18 suspended: the agent joins nothing until an owner turns it back on", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: { ...AGENT, status: "suspended" } });
      await json(page, "**/api/agent/organizers", ORGANIZERS);
      await page.goto("/app/agent");

      await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "suspended");
      await expect(page.getByText("Your agent is suspended.")).toBeVisible();
      await expect(page.getByText(/It joins nothing, and no meeting is scheduled/)).toBeVisible();
      await expect(page.locator("#main").getByText("Suspended", { exact: true }).first()).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-18", "suspended", viewport.name);
    });

    test("S-18 empty: no approved organizers yet", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { agent: AGENT });
      await json(page, "**/api/agent/organizers", { organizers: [] });
      await page.goto("/app/agent");

      await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { name: "No approved organizers yet" })).toBeVisible();
      await expect(page.getByText(/Invitations from anyone wait in your Inbox/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Add an organizer" }).first()).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-18", "empty", viewport.name);
    });

    test("S-18 loading: the skeleton and the status label", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await json(page, "**/api/agent", { agent: AGENT }, 200, gate);
      await json(page, "**/api/agent/organizers", ORGANIZERS);
      try {
        await page.goto("/app/agent");
        await expect(page.getByRole("status").filter({ hasText: "Loading your agent..." })).toBeVisible();
        await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "loading");
        await expectCleanMarkup(page);
        await expectNoSeriousViolations(page);
        await shot(page, "S-18", "loading", viewport.name);
      } finally {
        release();
      }
      await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "default");
    });

    test("S-18 error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/agent", { error: "unavailable", message: "The agent is temporarily unavailable." }, 503);
      await page.goto("/app/agent");

      await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load your agent." })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-18", "error", viewport.name);

      await page.unroute("**/api/agent");
      await json(page, "**/api/agent", { agent: AGENT });
      await json(page, "**/api/agent/organizers", ORGANIZERS);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("agent-island")).toHaveAttribute("data-state", "default");
      await expect(page.locator("#main").getByText(ADDRESS)).toBeVisible();
    });
  });
}
