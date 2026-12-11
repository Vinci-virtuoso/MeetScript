// S-15 Join meeting: the dialog's eight states at 390 px and 1280 px. Each state is forced with
// mocked /api/usage and POST /api/meetings responses and saved as evidence. The dialog moves focus to
// its title, Escape closes it and returns focus to the trigger, and every render carries no inline
// style attribute and no native select. axe runs on each state.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { UsageResponseSchema } from "../../src/schemas/usage";
import { expect, test } from "./fixtures";

mkdirSync("evidence/042", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const NOW = Date.now();
const RESETS = Date.parse("2027-01-01T00:00:00Z");

const AGENT = {
  id: "agent-1",
  displayName: "MeetScript - recording",
  address: "7k2q9f@agent.meetscript.app",
  status: "ready",
  defaultWorkspaceId: "ws-1",
  defaultWorkspaceName: "Product team",
  organizerPolicyId: null,
  revision: 1,
  createdAt: JOINED,
};

const HOME_DEFAULT = {
  firstRun: false,
  continueCard: {
    meetingId: "mtg-1",
    title: "Product design review",
    status: "ready",
    occurredAt: NOW - 2 * 86_400_000,
    durationSeconds: 1920,
    access: "private",
    lines: [
      { kind: "Decision", text: "Keep recording controls at the top of the meeting, including on mobile.", seconds: 204 },
      { kind: "Action", text: "Share the updated recording controls prototype.", seconds: 221 },
    ],
  },
  recentMeetings: [
    { id: "m-2", title: "Engineering weekly sync", occurredAt: NOW - 5 * 86_400_000, durationSeconds: 2820, access: "workspace", status: "partial" },
    { id: "m-3", title: "Customer research debrief", occurredAt: NOW - 6 * 86_400_000, durationSeconds: 3480, access: "workspace", status: "ready" },
  ],
  openActions: [
    { id: "a-1", title: "Test evidence links with five participants", ownerName: "Maya Okafor", dueAt: NOW + 2 * 86_400_000, meetingId: "m-2", seconds: 668 },
  ],
  nextOccurrence: { id: "occ-1", title: "Design crit: onboarding flow v3", startsAt: NOW + 3 * 3_600_000, timeZone: "GMT" },
  pendingInvitations: [
    { id: "inv-1", fromName: "Priya Raman", summary: "Design crit: onboarding flow v3 - today 14:00", receivedAt: NOW - 3 * 60_000 },
  ],
  usage: { capturedSeconds: 24720, limitSeconds: 120000 },
};

// GET /api/usage carries the join gate and the usage page's operational facts, so the fixture has
// to hold every field of the DTO: a stale fixture leaves usage null and the dialog never reaches
// its form (the regression ticket 033 repairs). The guard test below pins the shape.
const USAGE = {
  capturedSeconds: 24720,
  reservedSeconds: 0,
  remainingSeconds: 95280,
  concurrency: 1,
  durationCap: 120,
  captureEnabled: true,
  limitSeconds: 120000,
  resetsAt: RESETS,
  consentVersion: "draft-1",
  workspaceName: "Product team",
  workspaceConcurrency: 2,
  schedulingHorizonDays: 90,
  admissionWaitMinutes: 10,
  heldOccurrences: [],
};

const USAGE_OFF = { ...USAGE, captureEnabled: false };
const USAGE_EXHAUSTED = { ...USAGE, capturedSeconds: 120000, remainingSeconds: 0 };

const MEETING = {
  id: "mtg-join-1",
  title: "Customer interview: Halvorsen Logistics",
  occurredAt: NOW - 2 * 60_000,
  durationSeconds: 3600,
  access: "private",
  status: "joining",
};

const MEETING_IN_PROGRESS = { ...MEETING, occurredAt: NOW - 24 * 60_000, durationSeconds: null, status: "recording" };

const URL_VALUE = "https://meet.google.com/kfp-zqwr-hte";
const TITLE_VALUE = "Customer interview: Halvorsen Logistics";
const URL_ERROR = "Use a Google Meet link, such as https://meet.google.com/abc-defg-hij. Zoom and Teams links are not supported.";
const CONSENT_ERROR = "Confirm that you may record this meeting.";

type Page = import("@playwright/test").Page;
type Locator = import("@playwright/test").Locator;

test("the usage fixtures match the current GET /api/usage DTO", () => {
  for (const usage of [USAGE, USAGE_OFF, USAGE_EXHAUSTED]) {
    expect(UsageResponseSchema.safeParse(usage).success).toBe(true);
  }
});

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
  await page.route("**/api/agent", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ agent: AGENT }) }),
  );
}

function json(page: Page, path: string, body: unknown, status = 200, delay?: Promise<void>): Promise<unknown> {
  return page.route(path, async (route) => {
    if (delay) await delay;
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
}

async function openJoin(
  page: Page,
  usage: typeof USAGE = USAGE,
  post: { status: number; body: unknown } = { status: 201, body: { meeting: MEETING, duplicate: false, occurrenceId: null } },
): Promise<Locator> {
  await signedIn(page);
  await json(page, "**/api/home", HOME_DEFAULT);
  await json(page, "**/api/usage", usage);
  await json(page, "**/api/meetings", post.body, post.status);
  await page.goto("/app?join=1");
  const dialog = page.getByTestId("join-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fillJoin(dialog: Locator): Promise<void> {
  await dialog.getByLabel("Google Meet link").fill(URL_VALUE);
  await dialog.getByLabel("Title (optional)").fill(TITLE_VALUE);
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  // A phone sheet may be taller than 844 px once Scheduled adds its fields. Grow the viewport (the
  // width the factory checks stays 390) so the evidence shows the whole state, not a clipped form.
  if ((page.viewportSize()?.width ?? 0) < 600) {
    const needed = await page
      .getByTestId("join-dialog")
      .evaluate((element) => (element instanceof HTMLElement ? element.scrollHeight + 160 : 0));
    if (needed > (page.viewportSize()?.height ?? 0)) {
      await page.setViewportSize({ width: 390, height: Math.min(needed, 1400) });
    }
  }
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/042/S-15-${state}-${viewport}.png` });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ hasTouch: viewport.width === 390, viewport: { width: viewport.width, height: viewport.height } });

    test("S-15 default: link, Now or Scheduled, access, duration, recipients and consent", async ({ page }) => {
      const dialog = await openJoin(page);
      await fillJoin(dialog);

      await expect(dialog).toHaveAttribute("data-state", "form");
      await expect(dialog.getByRole("heading", { name: "Join a meeting" })).toBeVisible();
      await expect(dialog.getByLabel("Google Meet link")).toHaveValue(URL_VALUE);
      await expect(dialog.getByLabel("Title (optional)")).toHaveValue(TITLE_VALUE);
      await expect(dialog.getByRole("group", { name: "When" }).getByRole("button", { name: "Now" })).toHaveAttribute("aria-pressed", "true");
      await expect(dialog.getByRole("group", { name: "When" }).getByRole("button", { name: "Scheduled" })).toHaveAttribute("aria-pressed", "false");
      await expect(dialog.getByRole("group", { name: "Who can open it" }).getByRole("button", { name: "Private" })).toHaveAttribute("aria-pressed", "true");
      await expect(dialog.getByRole("button", { name: "Stop after" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Send the recap to" })).toBeVisible();
      await expect(dialog.getByText("MeetScript - recording")).toBeVisible();
      await expect(dialog.getByRole("checkbox", { name: /I may record this meeting/ })).toBeChecked();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "default", viewport.name);
    });

    test("S-15 scheduled: date, start time, time zone and the join notice", async ({ page }) => {
      const dialog = await openJoin(page);
      await fillJoin(dialog);
      await dialog.getByRole("button", { name: "Scheduled" }).click();

      await expect(dialog).toHaveAttribute("data-when", "scheduled");
      await expect(dialog.getByLabel("Date")).toBeVisible();
      await expect(dialog.getByLabel("Start time")).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Time zone" })).toBeVisible();
      await expect(dialog.getByText(/Your agent joins at \d{2}:\d{2}/)).toBeVisible();
      await expect(dialog.getByText("It appears in Scheduled, where you can cancel it.")).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Schedule the join" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "scheduled", viewport.name);
    });

    test("S-15 error: the server field errors stay under their fields and nothing is written", async ({ page }) => {
      const dialog = await openJoin(page, USAGE, {
        status: 400,
        body: {
          error: "validation_error",
          message: "The request body is not valid.",
          issues: [
            { path: "url", message: URL_ERROR },
            { path: "consent", message: CONSENT_ERROR },
          ],
        },
      });

      await dialog.getByLabel("Google Meet link").fill("https://zoom.us/j/81234567");
      await dialog.getByRole("checkbox", { name: /I may record this meeting/ }).uncheck();
      await dialog.getByRole("button", { name: "Join meeting" }).click();

      await expect(dialog).toHaveAttribute("data-state", "error");
      await expect(dialog.getByText(URL_ERROR)).toBeVisible();
      await expect(dialog.getByText(CONSENT_ERROR)).toBeVisible();
      await expect(dialog.getByLabel("Google Meet link")).toHaveValue("https://zoom.us/j/81234567");
      await expect(dialog.getByRole("checkbox", { name: /I may record this meeting/ })).not.toBeChecked();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);
    });

    test("S-15 quota: the used limit and the reset date block the join", async ({ page }) => {
      const dialog = await openJoin(page, USAGE_EXHAUSTED);
      await dialog.getByLabel("Google Meet link").fill(URL_VALUE);

      await expect(dialog).toHaveAttribute("data-state", "quota");
      await expect(dialog.getByText("This month's 2,000 operational minutes are used.")).toBeVisible();
      await expect(dialog.getByText(/Joins open again on 1 Jan 2027\./)).toBeVisible();
      await expect(dialog.getByRole("link", { name: "See usage" })).toHaveAttribute("href", "/app/settings/usage");
      await expect(dialog.getByRole("button", { name: "Join meeting" })).toBeDisabled();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "quota", viewport.name);
    });

    test("S-15 duplicate: the active link links to the meeting in progress", async ({ page }) => {
      const dialog = await openJoin(page, USAGE, {
        status: 200,
        body: { meeting: MEETING_IN_PROGRESS, duplicate: true, occurrenceId: null },
      });
      await fillJoin(dialog);
      await dialog.getByRole("button", { name: "Join meeting" }).click();

      await expect(dialog).toHaveAttribute("data-state", "duplicate");
      await expect(dialog.getByText("Your agent is already in this meeting.")).toBeVisible();
      await expect(dialog.getByText(/It started recording at \d{2}:\d{2}\./)).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Open the meeting" })).toHaveAttribute("href", `/app/meetings/${MEETING.id}`);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "duplicate", viewport.name);
    });

    test("S-15 unavailable: the link preview is editable but cannot join", async ({ page }) => {
      const requests: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/meetings") requests.push(request.method());
      });
      const dialog = await openJoin(page, USAGE_OFF);

      await expect(dialog).toHaveAttribute("data-state", "unavailable");
      await expect(dialog.getByText("Live capture is not open yet.")).toBeVisible();
      await expect(dialog.getByText("Your agent cannot join meetings until the private pilot ends. The sample meeting shows what you will get.")).toBeVisible();
      const link = dialog.getByLabel("Google Meet link");
      await expect(link).toBeEditable();
      const description = "Preview only: this link isn't saved and your agent won't join yet.";
      await expect(dialog.getByText(description, { exact: true })).toBeVisible();
      await expect(link).toHaveAttribute("aria-describedby", /\S+/);
      await expect(link).toHaveAccessibleDescription(description);
      if (viewport.width === 390) await link.tap();
      else await dialog.getByRole("button", { name: "Close the dialog" }).press("Tab");
      await expect(link).toBeFocused();
      await link.pressSequentially(URL_VALUE);
      await link.press("ControlOrMeta+a");
      await link.press("ControlOrMeta+x");
      await expect(link).toHaveValue("");
      await link.press("ControlOrMeta+v");
      await expect(link).toHaveValue(URL_VALUE);
      await link.press("Backspace");
      await link.press("a");
      await link.press("Enter");
      await expect(link).toHaveValue(URL_VALUE.slice(0, -1) + "a");
      await expect(dialog.getByRole("link", { name: "Read the sample meeting" })).toHaveAttribute("href", "/sample");
      await expect(dialog.getByRole("button", { name: "Join meeting" })).toHaveCount(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "unavailable", viewport.name);
      await page.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await page.locator("[data-join-open]:visible").first().click();
      await expect(link).toHaveValue("");
      expect(requests).toEqual([]);
    });

    test("S-15 loading: the submit keeps its width and reports the wait", async ({ page }) => {
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await signedIn(page);
      await json(page, "**/api/home", HOME_DEFAULT);
      await json(page, "**/api/usage", USAGE);
      await json(page, "**/api/meetings", { meeting: MEETING, duplicate: false }, 201, gate);
      await page.goto("/app?join=1");
      const dialog = page.getByTestId("join-dialog");
      await expect(dialog).toBeVisible();
      await fillJoin(dialog);

      await dialog.getByRole("button", { name: "Join meeting" }).click();
      const busy = dialog.getByRole("button", { name: "Sending your agent..." });
      await expect(busy).toHaveAttribute("aria-busy", "true");
      await expect(dialog).toHaveAttribute("data-state", "submitting");
      await expect(dialog.getByRole("status").filter({ hasText: "Sending your agent" })).toBeAttached();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "loading", viewport.name);

      release();
      await expect(dialog).toHaveAttribute("data-state", "success");
    });

    test("S-15 success: sent only after the server answers, with the way into the meeting", async ({ page }) => {
      const dialog = await openJoin(page, USAGE, { status: 201, body: { meeting: MEETING, duplicate: false, occurrenceId: null } });
      await fillJoin(dialog);
      await dialog.getByRole("button", { name: "Join meeting" }).click();

      await expect(dialog).toHaveAttribute("data-state", "success");
      await expect(dialog.getByRole("heading", { name: "Sent" })).toBeVisible();
      await expect(dialog.getByText("Your agent is on its way.")).toBeVisible();
      await expect(dialog.getByText(/It joins "Customer interview: Halvorsen Logistics" in a few seconds\./)).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Open the meeting" })).toHaveAttribute("href", `/app/meetings/${MEETING.id}`);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "success", viewport.name);
    });

    test("S-15 keyboard: focus moves to the title, Escape closes and returns focus to the trigger", async ({ page }) => {
      await signedIn(page);
      await json(page, "**/api/home", HOME_DEFAULT);
      await json(page, "**/api/usage", USAGE);
      await json(page, "**/api/meetings", { meeting: MEETING, duplicate: false }, 201);
      await page.goto("/app");
      await expect(page.getByTestId("home-island")).toHaveAttribute("data-ready", "true");

      const trigger = page.locator("[data-join-open]:visible").first();
      await expect(trigger).toHaveAttribute("href", "/app?join=1");
      await trigger.click();
      const dialog = page.getByTestId("join-dialog");
      await expect(dialog).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.activeElement?.id ?? "")).toBe("join-dialog-title");

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute("data-join-open") ?? false)).toBe(true);
    });
  });
}
