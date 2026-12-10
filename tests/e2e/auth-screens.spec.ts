// The sign-in screens: the email step (default, sign-up, error, loading), the code step (default,
// wrong-code, expired, too-many-attempts, loading), and the shell's account control signed in and
// signed out. Every state is checked at 390 and 1280 px with axe, gets a screenshot under
// evidence/006, and must carry no inline style attribute.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/006", { recursive: true });

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const EMAIL = "maya.okafor@fennellabs.io";
const NEXT = "/";
const CODE_URL = `/sign-in/code?email=${encodeURIComponent(EMAIL)}&cooldown=42&next=${encodeURIComponent(NEXT)}`;

type Page = import("@playwright/test").Page;

async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations,
    JSON.stringify(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), null, 2),
  ).toEqual([]);
  expect(await page.locator("[style]").count()).toBe(0);
}

/** The factory names design evidence by screen id: S-6 sign-in, S-7 code, S-8 signed in, S-9 signed out. */
const SCREEN_IDS: Record<string, string> = { "signed-out": "S-9", "signed-in": "S-8", "sign-in": "S-6", code: "S-7" };

function evidenceName(name: string): string {
  const screen = Object.keys(SCREEN_IDS).find((key) => name === key || name.startsWith(`${key}-`));
  if (!screen) throw new Error(`no screen id for evidence ${name}`);
  return `${SCREEN_IDS[screen]}${name.slice(screen.length)}`;
}

async function shot(page: Page, name: string, viewport: string): Promise<void> {
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `evidence/006/${evidenceName(name)}-${viewport}.png`, fullPage: true, animations: "disabled" });
}

async function mockSend(page: Page, cooldownSeconds = 42): Promise<void> {
  await page.route("**/auth/web/code/send", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cooldownSeconds }) }),
  );
}

async function mockVerify(page: Page, error: string, status = 400): Promise<void> {
  await page.route("**/auth/web/code/verify", (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify({ error, message: "The code could not be verified." }),
    }),
  );
}

/** A code screen whose resend is already available (the cooldown has passed). */
const READY_CODE_URL = `/sign-in/code?email=${encodeURIComponent(EMAIL)}&cooldown=0&next=${encodeURIComponent(NEXT)}`;

for (const viewport of VIEWPORTS) {
  test.describe(`auth screens at ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("sign-in default", async ({ page }) => {
      await page.goto("/sign-in");
      await expect(page.getByTestId("sign-in-email")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("heading", { level: 1, name: "Sign in with an email code." })).toBeVisible();
      await expect(page.locator("main").getByText("Sign in", { exact: true })).toBeVisible();
      await expect(page.getByText("We send a 6-digit code to your email. It works for 10 minutes. There is no password.")).toBeVisible();
      await expect(page.getByLabel("Work email")).toBeVisible();
      await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Create your agent" })).toHaveCount(1);
      await expectAccessible(page);
      await shot(page, "sign-in-default", viewport.name);
    });

    test("sign-in sign-up state", async ({ page }) => {
      await page.goto("/sign-in?intent=signup&next=%2F");
      await expect(page.getByTestId("sign-in-email")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("heading", { level: 1, name: "Get your meeting agent." })).toBeVisible();
      await expect(page.getByText("Create your agent", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Send sign-up code" })).toBeVisible();
      await expect(page.getByText("An agent address for your invitations")).toBeVisible();
      await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
      await expectAccessible(page);
      await shot(page, "sign-in-sign-up", viewport.name);
    });

    test("sign-in error keeps the submit enabled", async ({ page }) => {
      await page.goto("/sign-in");
      await expect(page.getByTestId("sign-in-email")).toHaveAttribute("data-ready", "true");
      await page.getByLabel("Work email").fill("maya.okafor@fennellabs");
      await page.getByRole("button", { name: "Send sign-in code" }).click();
      await expect(page.getByRole("alert")).toContainText("Enter a full email address, such as name@company.com.");
      await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeEnabled();
      await expectAccessible(page);
      await shot(page, "sign-in-error", viewport.name);
    });

    test("sign-in loading", async ({ page }) => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/auth/web/code/send", async (route) => {
        await gate;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cooldownSeconds: 42 }) });
      });
      await page.goto("/sign-in");
      await expect(page.getByTestId("sign-in-email")).toHaveAttribute("data-ready", "true");
      await page.getByLabel("Work email").fill(EMAIL);
      await page.getByRole("button", { name: "Send sign-in code" }).click();
      await expect(page.getByRole("button", { name: "Sending the code…" })).toHaveAttribute("aria-busy", "true");
      await expectAccessible(page);
      await shot(page, "sign-in-loading", viewport.name);
      release();
      await expect(page.getByTestId("sign-in-code")).toBeVisible();
    });

    test("code default", async ({ page }) => {
      await page.goto(CODE_URL);
      await expect(page.getByTestId("sign-in-code")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("heading", { level: 1, name: "Check your email." })).toBeVisible();
      await expect(page.getByText("Step 2 of 2")).toBeVisible();
      await expect(page.getByText(EMAIL)).toBeVisible();
      await expect(page.getByRole("link", { name: "Change" })).toBeVisible();
      const input = page.getByLabel("6-digit code");
      await expect(input).toHaveAttribute("inputmode", "numeric");
      await expect(input).toHaveAttribute("autocomplete", "one-time-code");
      await expect(input).toHaveAttribute("pattern", "[0-9]{6}");
      await input.fill("48");
      await expect(page.getByText("You can ask for a new code in 42 seconds.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Verify and sign in" })).toBeVisible();
      await expectAccessible(page);
      await shot(page, "code-default", viewport.name);
    });

    test("code wrong-code", async ({ page }) => {
      await mockVerify(page, "invalid_code");
      await page.goto(CODE_URL);
      await expect(page.getByTestId("sign-in-code")).toHaveAttribute("data-ready", "true");
      const input = page.getByLabel("6-digit code");
      await input.fill("481902");
      await page.getByRole("button", { name: "Verify and sign in" }).click();
      await expect(page.getByRole("alert")).toContainText("That code does not match.");
      await expect(page.getByRole("alert")).toContainText("tries left.");
      await expect(page.getByRole("button", { name: "Verify and sign in" })).toBeEnabled();
      await expect(page.getByRole("button", { name: "Send a new code" })).toBeVisible();
      await expectAccessible(page);
      await shot(page, "code-wrong-code", viewport.name);
    });

    test("code expired", async ({ page }) => {
      await mockVerify(page, "code_expired");
      await page.goto(CODE_URL);
      await expect(page.getByTestId("sign-in-code")).toHaveAttribute("data-ready", "true");
      await page.getByLabel("6-digit code").fill("290417");
      await page.getByRole("button", { name: "Verify and sign in" }).click();
      await expect(page.getByRole("alert")).toContainText("This code expired after 10 minutes. Send a new code to continue.");
      await expect(page.getByRole("button", { name: "Send a new code" })).toBeVisible();
      await expectAccessible(page);
      await shot(page, "code-expired", viewport.name);
    });

    test("code too-many-attempts", async ({ page }) => {
      await mockVerify(page, "too_many_attempts", 429);
      await page.goto(CODE_URL);
      await expect(page.getByTestId("sign-in-code")).toHaveAttribute("data-ready", "true");
      await page.getByLabel("6-digit code").fill("111111");
      await page.getByRole("button", { name: "Verify and sign in" }).click();
      await expect(page.getByText("This code is locked after 5 wrong tries.")).toBeVisible();
      await expect(page.getByRole("alert")).toContainText("Send a new code to the same address to try again.");
      await expect(page.getByLabel("6-digit code")).toBeDisabled();
      await expect(page.getByRole("button", { name: "Send a new code" })).toBeVisible();
      await expectAccessible(page);
      await shot(page, "code-too-many-attempts", viewport.name);
    });

    test("code loading", async ({ page }) => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/auth/web/code/verify", async (route) => {
        await gate;
        await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "invalid_code" }) });
      });
      await page.goto(CODE_URL);
      await expect(page.getByTestId("sign-in-code")).toHaveAttribute("data-ready", "true");
      await page.getByLabel("6-digit code").fill("481920");
      await page.getByRole("button", { name: "Verify and sign in" }).click();
      await expect(page.getByRole("button", { name: "Checking the code…" })).toHaveAttribute("aria-busy", "true");
      await expectAccessible(page);
      await shot(page, "code-loading", viewport.name);
      release();
      await expect(page.getByRole("alert")).toContainText("That code does not match.");
    });

    test("signed-in shell, the account menu and the signed-out state", async ({ page }) => {
      let signedIn = true;
      await page.route("**/auth/web/refresh", (route) =>
        signedIn
          ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "e2e-token", expiresIn: 900 }) })
          : route.fulfill({ status: 204, body: "" }),
      );
      await page.route("**/api/me", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ user: { id: "user-e2e", email: EMAIL } }),
        }),
      );
      await page.route("**/auth/web/logout", (route) => {
        signedIn = false;
        return route.fulfill({ status: 204, body: "" });
      });

      await page.goto("/");
      await expect(page.getByTestId("account-menu")).toHaveAttribute("data-ready", "true");
      const trigger = page.getByTestId("account-trigger");
      await expect(trigger).toBeVisible();
      await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
      await trigger.click();
      const menu = page.getByRole("menu", { name: "Account" });
      await expect(menu).toBeVisible();
      await expect(menu).toContainText(EMAIL);
      await expect(menu.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "Account", exact: true })).toBeVisible();
      await expectAccessible(page);
      await shot(page, "signed-in-default", viewport.name);

      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/signed-out\/?$/);
      await expect(page.getByRole("heading", { level: 1, name: "You are signed out." })).toBeVisible();
      await expect(page.getByTestId("account-menu")).toHaveAttribute("data-ready", "true");
      await expect(page.getByTestId("account-sign-in")).toHaveCount(1);
      await expect(page.getByRole("link", { name: "Sign in again" })).toBeVisible();
      await expectAccessible(page);
      await shot(page, "signed-out-default", viewport.name);
      if (viewport.name === "mobile") {
        // Under 768 px the design moves the header Sign in link into the page menu.
        await page.getByRole("button", { name: "Open the menu" }).click();
        await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
      } else {
        await expect(page.getByTestId("account-sign-in")).toBeVisible();
      }
    });
  });
}

test("the cooldown turns the resend control on and it sends a new code", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let sends = 0;
  await page.route("**/auth/web/code/send", (route) => {
    sends += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cooldownSeconds: 2 }) });
  });
  await page.goto(`/sign-in/code?email=${encodeURIComponent(EMAIL)}&cooldown=2&next=${encodeURIComponent(NEXT)}`);
  await expect(page.getByTestId("sign-in-code")).toHaveAttribute("data-ready", "true");
  await expect(page.getByText("You can ask for a new code in 2 seconds.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send a new code" })).toHaveCount(0);

  const resend = page.getByRole("button", { name: "Send a new code" });
  await expect(resend).toBeVisible({ timeout: 5000 });
  await resend.click();
  await expect(page.getByText("A new code is on its way to")).toBeVisible();
  expect(sends).toBe(1);
});

test("a verified code lands on next", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/auth/web/code/verify", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ accessToken: "e2e-token", expiresIn: 900, isNewUser: false, user: { id: "user-e2e", email: EMAIL } }),
    }),
  );
  await page.goto(CODE_URL);
  await expect(page.getByTestId("sign-in-code")).toHaveAttribute("data-ready", "true");
  await page.getByLabel("6-digit code").fill("481920");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`${NEXT.replace("/", "\\/")}$`));
});

test("submitting an email reaches the code step with the address and the cooldown", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSend(page, 42);
  await page.goto("/sign-in");
  await expect(page.getByTestId("sign-in-email")).toHaveAttribute("data-ready", "true");
  await page.getByLabel("Work email").fill(EMAIL);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect(page.getByTestId("sign-in-code")).toBeVisible();
  await expect(page.getByText(EMAIL)).toBeVisible();
  await expect(page.getByText("You can ask for a new code in 42 seconds.")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\/code\?email=/);
});

test("the configured providers show and Google carries the next path", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sign-in?next=%2F");
  await expect(page.getByTestId("sign-in-email")).toHaveAttribute("data-ready", "true");
  const google = page.getByRole("link", { name: "Continue with Google" });
  await expect(google).toBeVisible();
  await expect(google).toHaveAttribute("href", "/auth/web/google/start?next=%2F");
  await expect(page.getByRole("link", { name: "Continue with GitHub" })).toHaveAttribute("href", "/auth/web/github/start");
  await expect(page.getByText("or", { exact: true })).toBeVisible();
  // The phone layout keeps every control at least 44 px tall.
  const short = await page.evaluate(() => {
    const nodes = document.querySelectorAll<HTMLElement>("main button, main input");
    return Array.from(nodes)
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && getComputedStyle(node).visibility !== "hidden";
      })
      .map((node) => ({ label: (node.getAttribute("aria-label") || node.textContent || node.tagName).trim().slice(0, 40), height: Math.round(node.getBoundingClientRect().height) }))
      .filter((node) => node.height < 44);
  });
  expect(short).toEqual([]);
  await expectAccessible(page);
});

test("a failed provider sign-in names the provider and offers the email code", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sign-in?provider=google&error=access_denied");
  await expect(page.getByTestId("sign-in-email")).toHaveAttribute("data-ready", "true");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Google sign-in did not finish.");
  await expect(alert).toContainText("email code");
  await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeVisible();
  await expectAccessible(page);
});
