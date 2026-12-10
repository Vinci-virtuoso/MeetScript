// S-25 Delivery settings for MeetScript. Every state (default, empty, failed, loading, error) is
// forced with mocked responses at 390 px and 1280 px; axe runs on each render; the page carries no
// inline style attribute and no native select. The approved recipient policy, the sender setup, the
// guest link switch, the suppressions and the delivery history are read from GET /api/delivery; the
// switch writes PATCH /api/delivery, Retry send calls POST /api/meetings/:id/recaps, and Remove
// recipient suppresses a permanently failing address. One screenshot per state and viewport is the
// ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

mkdirSync("evidence/024", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const AGENT_ADDRESS = "7k2q9f@agent.meetscript.app";

const USER = { id: "user-1", email: EMAIL, createdAt: JOINED };

const AGENT = {
  id: "agent-1",
  displayName: "MeetScript - recording",
  address: AGENT_ADDRESS,
  status: "ready",
  defaultWorkspaceId: "ws-1",
  defaultWorkspaceName: "Product team",
  organizerPolicyId: null,
  revision: 1,
  createdAt: JOINED,
};

/** 7 December at the times the mockup draws, this year. */
function sent(month: number, day: number, hour: number, minute: number): number {
  return new Date(new Date().getFullYear(), month - 1, day, hour, minute, 0, 0).getTime();
}

interface HistoryRow {
  id: string;
  meetingId: string;
  meetingTitle: string;
  recipientEmail: string;
  status: string;
  attempts: number;
  lastError: string | null;
  sentAt: number;
  updatedAt: number;
  retryable: boolean;
}

interface RecipientList {
  id: string;
  organizerEmail: string | null;
  organizerName: string;
  recipientCount: number;
  version: number;
  recipients: string[];
}

interface Policy {
  senderPolicy: string;
  senderStatus: string;
  senderFrom: string;
  replyTo: string;
  guestLinkAccess: boolean;
  suppressionCount: number;
  suppressions: Array<{ email: string; reason: string | null }>;
  recipientLists: RecipientList[];
  revision: number;
}

interface DeliveryBody {
  policy: Policy;
  history: HistoryRow[];
}

const PRIYA_RECIPIENTS = [
  "priya.raman@fennellabs.io",
  "dmitri.volkov@fennellabs.io",
  "tomas@halvorsen-logistics.no",
  "kenji.watanabe@fennellabs.io",
  "ana.v@fennellabs.io",
  "lars.ostrander@ostrander-maritime.se",
];

const POLICY: Policy = {
  senderPolicy: "owner_approval",
  senderStatus: "waiting_owner_approval",
  senderFrom: "recaps@meetscript.app",
  replyTo: EMAIL,
  guestLinkAccess: true,
  suppressionCount: 2,
  suppressions: [
    { email: "kenji.watanabe@fennellabs.io", reason: "The address asked not to receive recaps." },
    { email: "old.address@fennellabs.io", reason: "The mailbox no longer exists." },
  ],
  recipientLists: [
    {
      id: "rl-1",
      organizerEmail: "priya.raman@fennellabs.io",
      organizerName: "Priya Raman",
      recipientCount: 6,
      version: 2,
      recipients: PRIYA_RECIPIENTS,
    },
    {
      id: "rl-2",
      organizerEmail: "dmitri.volkov@fennellabs.io",
      organizerName: "Dmitri Volkov",
      recipientCount: 4,
      version: 5,
      recipients: PRIYA_RECIPIENTS.slice(0, 4),
    },
  ],
  revision: 3,
};

const HISTORY: HistoryRow[] = [
  {
    id: "d-1",
    meetingId: "m-1",
    meetingTitle: "Product design review",
    recipientEmail: "priya.raman@fennellabs.io",
    status: "delivered",
    attempts: 1,
    lastError: null,
    sentAt: sent(12, 7, 10, 41),
    updatedAt: sent(12, 7, 10, 42),
    retryable: false,
  },
  {
    id: "d-2",
    meetingId: "m-1",
    meetingTitle: "Product design review",
    recipientEmail: "dmitri.volkov@fennellabs.io",
    status: "accepted",
    attempts: 1,
    lastError: null,
    sentAt: sent(12, 7, 10, 41),
    updatedAt: sent(12, 7, 10, 41),
    retryable: false,
  },
  {
    id: "d-3",
    meetingId: "m-1",
    meetingTitle: "Product design review",
    recipientEmail: "tomas@halvorsen-logistics.no",
    status: "failed",
    attempts: 2,
    lastError: "Mailbox full (552)",
    sentAt: sent(12, 7, 10, 41),
    updatedAt: sent(12, 7, 10, 45),
    retryable: true,
  },
  {
    id: "d-4",
    meetingId: "m-2",
    meetingTitle: "Engineering weekly sync",
    recipientEmail: "kenji.watanabe@fennellabs.io",
    status: "suppressed",
    attempts: 0,
    lastError: null,
    sentAt: sent(12, 4, 10, 22),
    updatedAt: sent(12, 4, 10, 22),
    retryable: false,
  },
  {
    id: "d-5",
    meetingId: "m-3",
    meetingTitle: "Customer research debrief",
    recipientEmail: "ana.v@fennellabs.io",
    status: "queued",
    attempts: 0,
    lastError: null,
    sentAt: sent(12, 3, 12, 4),
    updatedAt: sent(12, 3, 12, 4),
    retryable: false,
  },
];

const FAILED_HISTORY: HistoryRow[] = [
  HISTORY[2]!,
  {
    id: "d-6",
    meetingId: "m-4",
    meetingTitle: "Quarterly planning with the Lisbon and New York teams",
    recipientEmail: "lars.ostrander@ostrander-maritime.se",
    status: "failed",
    attempts: 1,
    lastError: "Address does not exist (550)",
    sentAt: sent(12, 2, 13, 58),
    updatedAt: sent(12, 2, 13, 59),
    retryable: false,
  },
];

interface MockOptions {
  policy?: Policy;
  history?: HistoryRow[];
  gate?: Promise<void>;
  failGet?: boolean;
}

interface Calls {
  patches: Array<Record<string, unknown>>;
  retries: string[];
  gets: number;
}

async function mockDelivery(page: Page, options: MockOptions = {}): Promise<Calls> {
  const calls: Calls = { patches: [], retries: [], gets: 0 };
  let policy = structuredClone(options.policy ?? POLICY);
  let history = structuredClone(options.history ?? HISTORY);

  await page.route("**/api/delivery", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      calls.gets += 1;
      if (calls.gets === 1 && options.gate) await options.gate;
      if (calls.gets === 1 && options.failGet) {
        await route.fulfill({
          status: 500,
          headers: { "Content-Type": "application/json", "X-Request-Id": "8a51-d3f6-0e72" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ policy, history }) });
      return;
    }

    if (request.method() === "PATCH") {
      const body = (request.postDataJSON() as Record<string, unknown>) ?? {};
      calls.patches.push(body);
      policy = structuredClone(policy);
      if (typeof body.guestLinkAccess === "boolean") policy.guestLinkAccess = body.guestLinkAccess;
      if (typeof body.senderPolicy === "string") {
        policy.senderPolicy = body.senderPolicy;
        policy.senderStatus = body.senderPolicy === "approved" ? "approved" : "waiting_owner_approval";
      }
      if (typeof body.suppressRecipient === "string") {
        const email = body.suppressRecipient;
        policy.suppressions = [...policy.suppressions, { email, reason: "Removed from this list." }];
        policy.suppressionCount = policy.suppressions.length;
        history = history.map((row) =>
          row.recipientEmail === email && row.status === "failed" ? { ...row, status: "suppressed", retryable: false, lastError: null } : row,
        );
      }
      policy.revision += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ policy, history }) });
      return;
    }

    await route.fulfill({
      status: 405,
      contentType: "application/json",
      body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }),
    });
  });

  // Retry send reuses the meeting recap resend route.
  await page.route("**/api/meetings/*/recaps", async (route) => {
    const request = route.request();
    const meetingId = new URL(request.url()).pathname.split("/")[3] ?? "";
    if (request.method() === "POST") {
      calls.retries.push(meetingId);
      history = history.map((row) =>
        row.meetingId === meetingId && row.status === "failed"
          ? { ...row, status: "queued", attempts: row.attempts + 1, lastError: null, retryable: false }
          : row,
      );
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ recap: { version: 1, recipientListVersion: 2 }, deliveries: [] }) });
      return;
    }
    await route.fulfill({ status: 405, contentType: "application/json", body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }) });
  });

  return calls;
}

async function signedIn(page: Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }) }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: USER }) }),
  );
  await page.route("**/api/agent", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ agent: AGENT }) }),
  );
}

async function gotoDelivery(page: Page, query = ""): Promise<void> {
  await page.goto(`/app/settings/delivery${query}`);
  await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-ready", "true");
}

async function expectNoSeriousViolations(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(80);
  await page.mouse.move(0, 0);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations).toEqual([]);
}

async function expectCleanMarkup(page: Page): Promise<void> {
  const html = await page.content();
  expect(html).not.toContain("<select");
  expect(html).not.toContain('style="');
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/024/S-25-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, timezoneId: "Europe/London" });

    test("S-25 default: approved recipients, sender setup, guest links, suppressions and delivery history", async ({ page }) => {
      await signedIn(page);
      const calls = await mockDelivery(page);
      await gotoDelivery(page);

      await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      await expect(page.getByTestId("delivery-island").getByText("Product team")).toBeVisible();

      if (viewport.name === "desktop") {
        const crumb = page.getByRole("navigation", { name: "Breadcrumb" });
        await expect(crumb.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/app/settings/workspace");
        await expect(crumb.getByText("Delivery")).toBeVisible();
      }

      const nav = page.getByRole("navigation", { name: "Settings" });
      await expect(nav.getByRole("link", { name: "Delivery" })).toHaveAttribute("aria-current", "page");
      await expect(nav.getByRole("link", { name: "Workspace" })).toHaveAttribute("href", "/app/settings/workspace");
      await expect(nav.getByRole("link", { name: "Usage" })).toHaveAttribute("href", "/app/settings/usage");

      await expect(page.getByRole("heading", { level: 2, name: "Approved recipients" })).toBeVisible();
      await expect(
        page.getByText("Recaps go only to an organizer's approved list. New addresses wait for approval."),
      ).toBeVisible();
      await expect(page.getByRole("heading", { level: 3, name: "Priya Raman's list" })).toBeVisible();
      await expect(page.getByText("6 recipients approved · version 2")).toBeVisible();
      await expect(page.getByRole("heading", { level: 3, name: "Dmitri Volkov's list" })).toBeVisible();
      await expect(page.getByText("4 recipients approved · version 5")).toBeVisible();
      const review = page.getByRole("button", { name: "Review Priya Raman's list" });
      await expect(review).toHaveAttribute("aria-expanded", "false");

      await expect(page.getByRole("heading", { level: 2, name: "Sender and links" })).toBeVisible();
      await expect(page.getByText("Sent from")).toBeVisible();
      await expect(page.getByText("recaps@meetscript.app")).toBeVisible();
      await expect(page.getByText("Reply-to")).toBeVisible();
      await expect(page.getByTestId("delivery-island").getByText(EMAIL)).toBeVisible();
      await expect(page.getByText("Waiting for owner approval")).toBeVisible();

      const guestSwitch = page.getByRole("switch", { name: "Recipients can open the meeting after an email code" });
      await expect(guestSwitch).toHaveAttribute("aria-checked", "true");
      await expect(page.getByText("2 suppressed addresses never receive recaps.")).toBeVisible();

      await expect(page.getByRole("heading", { level: 2, name: "Delivery history" })).toBeVisible();
      await expect(page.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("button", { name: "Failed" })).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByText("Delivered")).toBeVisible();
      await expect(page.getByText("Accepted by the provider")).toBeVisible();
      await expect(page.getByText("Suppressed").first()).toBeVisible();
      await expect(page.getByText("Queued")).toBeVisible();
      await expect(page.getByText("7 Dec 10:41").first()).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "default", viewport.name);

      await review.click();
      await expect(review).toHaveAttribute("aria-expanded", "true");
      const reviewed = page.getByRole("region", { name: "Priya Raman's approved recipients" });
      await expect(reviewed.getByText("tomas@halvorsen-logistics.no")).toBeVisible();
      await expect(reviewed.getByText("6 approved recipients")).toBeVisible();
      await review.click();

      await guestSwitch.click();
      expect(calls.patches.at(-1)).toEqual({ guestLinkAccess: false });
      await expect(guestSwitch).toHaveAttribute("aria-checked", "false");

      // The Failed filter narrows the table and is addressable in the URL.
      await page.getByRole("button", { name: "Failed" }).click();
      await expect(page).toHaveURL(/filter=failed/);
      await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-state", "failed");
      await expect(page.getByText("Mailbox full (552)")).toBeVisible();
      await expect(page.getByText("Address does not exist (550)")).toHaveCount(0);

      await page.getByRole("button", { name: "All" }).click();
      await expect(page).not.toHaveURL(/filter=failed/);

      // Retry send reuses the meeting recap resend route and keeps the row visible as queued.
      await page.getByRole("button", { name: "Retry send" }).click();
      expect(calls.retries.at(-1)).toBe("m-1");
      await expect(page.getByTestId("delivery-toast")).toContainText("Retrying the failed recaps. Each address receives one new email.");
    });

    test("S-25 failed: the cause of each failure with Retry send or Remove recipient", async ({ page }) => {
      await signedIn(page);
      const calls = await mockDelivery(page, { history: FAILED_HISTORY });
      await gotoDelivery(page, "?filter=failed");

      await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-state", "failed");
      const alert = page.getByRole("alert");
      await expect(alert).toContainText("2 recaps failed in the last 7 days.");
      await expect(alert).toContainText(
        "Each row says why. Retry sends one new email; it never resends to people who already got the recap.",
      );

      await expect(page.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByRole("button", { name: "Failed" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByText("Mailbox full (552)")).toBeVisible();
      await expect(page.getByText("Address does not exist (550)")).toBeVisible();
      await expect(page.getByRole("button", { name: "Retry send" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Remove recipient" })).toBeVisible();
      await expect(page.getByText("Approved recipients")).toHaveCount(0);
      await expect(page.getByText("Sender and links")).toHaveCount(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "failed", viewport.name);

      await page.getByRole("button", { name: "Remove recipient" }).click();
      expect(calls.patches.at(-1)).toEqual({ suppressRecipient: "lars.ostrander@ostrander-maritime.se" });
      await expect(page.getByTestId("delivery-toast")).toContainText("Removed lars.ostrander@ostrander-maritime.se from the approved recipients.");
      await expect(page.getByText("Address does not exist (550)")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Remove recipient" })).toHaveCount(0);
      await expect(page.getByText("1 recap failed in the last 7 days.")).toBeVisible();
    });

    test("S-25 empty: no recaps sent yet, with the approved policy still shown", async ({ page }) => {
      await signedIn(page);
      await mockDelivery(page, { history: [] });
      await gotoDelivery(page);

      await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      await expect(page.getByRole("heading", { level: 2, name: "Approved recipients" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Sender and links" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "No recaps sent yet" })).toBeVisible();
      await expect(
        page.getByText(
          "After your agent's first meeting is processed, each approved recipient gets the minutes, and every send shows here.",
        ),
      ).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "empty", viewport.name);
    });

    test("S-25 loading: the skeleton keeps the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockDelivery(page, { gate });
      await page.goto("/app/settings/delivery");
      await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      await expect(page.getByRole("status").filter({ hasText: "Loading delivery" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Settings" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "loading", viewport.name);
      release();
      await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-state", "default");
    });

    test("S-25 error: the cause, the way to retry and the request id", async ({ page }) => {
      await signedIn(page);
      await mockDelivery(page, { failGet: true });
      await gotoDelivery(page);

      await expect(page.getByTestId("delivery-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { level: 2, name: "Unable to load delivery history." })).toBeVisible();
      await expect(page.getByText("Check your connection and try again. Scheduled recaps still go out.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
      await expect(page.getByText("Request ID")).toBeVisible();
      await expect(page.getByText("8a51-d3f6-0e72")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);
    });
  });
}
