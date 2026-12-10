// S-20 Scheduled for MeetScript. Every state (default, conflict, empty, loading, error, long-list) is
// forced with mocked responses at 390 px and 1280 px; axe runs on each render; the page carries no
// inline style attribute and no native select. The selected day and the agenda view live in the URL.
// Cancelling fences the occurrence with its revision and releases the reservation on the server; the
// page drops the card, keeps it struck through in the calendar and shows the cancelled note. One
// screenshot per state and viewport is the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/023", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const AGENT_ADDRESS = "7k2q9f@agent.meetscript.app";
const TIME_ZONE = "Europe/London";
const TIME_ZONE_LABEL = "Europe/London (GMT)";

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

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** A local day key, the way the server normalizes an instant into the attendee's own day. */
function keyFor(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function labelFor(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(date);
}

function day(offsetDays: number, hour: number, minute: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, hour, minute, 0, 0);
}

const TODAY = day(0, 9, 30);
const TOMORROW = day(1, 11, 0);

interface Row {
  id: string;
  eventId: string;
  workspaceId: string;
  workspaceName: string;
  agentId: string;
  title: string;
  state: string;
  rawState: string;
  source: string;
  timezone: string;
  startsAtUtc: number;
  endsAtUtc: number;
  dayKey: string;
  dayLabel: string;
  organizerEmail: string | null;
  organizerName: string | null;
  recurrenceRule: string | null;
  meetUrl: string | null;
  conflictWith: string[];
  conflictStartsAtUtc: number | null;
  conflictEndsAtUtc: number | null;
  blockedReason: string | null;
  cancelledAt: number | null;
  cancelledBy: string | null;
  revision: number;
}

function occurrence(start: Date, endsAt: Date, patch: Partial<Row> & Pick<Row, "id" | "title">): Row {
  return {
    eventId: `event-${patch.id}`,
    workspaceId: "ws-1",
    workspaceName: "Product team",
    agentId: "agent-1",
    state: "scheduled",
    rawState: "scheduled",
    source: "inbox",
    timezone: TIME_ZONE,
    startsAtUtc: start.getTime(),
    endsAtUtc: endsAt.getTime(),
    dayKey: keyFor(start),
    dayLabel: labelFor(start),
    organizerEmail: "priya.raman@fennellabs.io",
    organizerName: "Priya Raman",
    recurrenceRule: null,
    meetUrl: "https://meet.google.com/rbq-tyse-mvn",
    conflictWith: [],
    conflictStartsAtUtc: null,
    conflictEndsAtUtc: null,
    blockedReason: null,
    cancelledAt: null,
    cancelledBy: null,
    revision: 1,
    ...patch,
  };
}

const DEFAULT_ROWS: Row[] = [
  occurrence(TODAY, new Date(TODAY.getTime() + 45 * 60_000), {
    id: "occ-eng",
    title: "Engineering weekly sync",
    recurrenceRule: "FREQ=WEEKLY;INTERVAL=1",
    organizerName: "Dmitri Volkov",
    organizerEmail: "dmitri.volkov@fennellabs.io",
  }),
  occurrence(day(0, 16, 0), day(0, 16, 45), {
    id: "occ-halvorsen",
    title: "Customer interview: Halvorsen Logistics",
    source: "pasted",
    organizerEmail: null,
    organizerName: null,
    meetUrl: "https://meet.google.com/wqe-pkdt-axv",
  }),
  occurrence(day(-7, 9, 0), day(-7, 9, 30), { id: "occ-hiring", title: "Hiring sync" }),
  occurrence(day(-3, 10, 0), day(-3, 11, 0), { id: "occ-design", title: "Product design review" }),
  occurrence(day(-1, 14, 0), day(-1, 14, 45), { id: "occ-crit", title: "Design crit: onboarding flow v3" }),
  occurrence(day(4, 10, 0), day(4, 11, 0), { id: "occ-design-next", title: "Product design review" }),
  occurrence(day(5, 15, 0), day(5, 16, 0), {
    id: "occ-board",
    title: "Board prep",
    state: "cancelled",
    rawState: "cancelled",
    cancelledAt: day(4, 12, 0).getTime(),
    cancelledBy: "Priya Raman",
  }),
  occurrence(day(7, 9, 30), day(7, 10, 15), {
    id: "occ-eng-next",
    title: "Engineering weekly sync",
    recurrenceRule: "FREQ=WEEKLY;INTERVAL=1",
    organizerName: "Dmitri Volkov",
    organizerEmail: "dmitri.volkov@fennellabs.io",
  }),
  occurrence(day(11, 13, 0), day(11, 13, 45), {
    id: "occ-ostrander",
    title: "Customer interview: Ostrander",
    state: "blocked",
    rawState: "scheduled",
    blockedReason: "Your agent is on hold until you approve the new recording disclosure.",
  }),
  occurrence(TOMORROW, new Date(TOMORROW.getTime() + 60 * 60_000), {
    id: "occ-roadmap",
    title: "Roadmap review",
    state: "conflict",
    conflictWith: ["occ-vendor"],
    conflictStartsAtUtc: TOMORROW.getTime() + 30 * 60_000,
    conflictEndsAtUtc: TOMORROW.getTime() + 60 * 60_000,
  }),
  occurrence(new Date(TOMORROW.getTime() + 30 * 60_000), new Date(TOMORROW.getTime() + 75 * 60_000), {
    id: "occ-vendor",
    title: "Vendor follow-up",
    state: "conflict",
    source: "pasted",
    organizerEmail: null,
    organizerName: null,
    conflictWith: ["occ-roadmap"],
    conflictStartsAtUtc: TOMORROW.getTime() + 30 * 60_000,
    conflictEndsAtUtc: TOMORROW.getTime() + 60 * 60_000,
    meetUrl: "https://meet.google.com/kqp-wwhd-zrt",
  }),
];

const CONFLICT_ROWS: Row[] = DEFAULT_ROWS.map((row) => ({ ...row }));

const LONG_ROWS: Row[] = Array.from({ length: 30 }, (_, index) => {
  const start = day(index, 9 + (index % 6), 30);
  return occurrence(start, new Date(start.getTime() + 45 * 60_000), {
    id: `occ-long-${index + 1}`,
    title: index === 7 ? "Quarterly planning with the Lisbon and Nairobi field teams" : `Weekly review ${index + 1}`,
    organizerName: index % 3 === 0 ? "Dmitri Volkov" : "Priya Raman",
  });
});

type Page = import("@playwright/test").Page;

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

interface PostCall {
  id: string;
  body: Record<string, unknown>;
}

interface MockOptions {
  rows?: Row[];
  /** Delay the first GET until release() resolves. */
  gate?: Promise<void>;
  /** Answer the first GET with a 500 envelope and a request id. */
  failGet?: boolean;
}

function envelope(rows: Row[]): Record<string, unknown> {
  const starts = rows.map((row) => row.startsAtUtc);
  const windowStart = Math.min(...starts, Date.now()) - 7 * 24 * 60 * 60_000;
  const windowEnd = Math.max(...starts, Date.now()) + 7 * 24 * 60 * 60_000;
  const count = rows.length;
  return {
    rows,
    nextCursor: null,
    count,
    timeZone: TIME_ZONE,
    timeZoneLabel: TIME_ZONE_LABEL,
    windowStart,
    windowEnd,
    pageSize: 25,
    maxRows: 100,
  };
}

async function mockSchedule(page: Page, options: MockOptions = {}): Promise<{ calls: PostCall[]; rows: Row[] }> {
  const rows = structuredClone(options.rows ?? DEFAULT_ROWS);
  const calls: PostCall[] = [];
  let gets = 0;
  await page.route("**/api/scheduled**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === "GET") {
      gets += 1;
      if (gets === 1 && options.gate) await options.gate;
      if (gets === 1 && options.failGet) {
        await route.fulfill({
          status: 500,
          headers: { "Content-Type": "application/json", "X-Request-Id": "6c0d-93e1-af27" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(envelope(rows)) });
      return;
    }

    if (method === "POST") {
      const parts = url.pathname.split("/");
      const id = parts[3] ?? "";
      const body = (request.postDataJSON() as Record<string, unknown>) ?? {};
      calls.push({ id, body });
      const target = rows.find((row) => row.id === id);
      if (!target) {
        await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found", message: "There is no occurrence with this id." }) });
        return;
      }
      if (target.state === "cancelled") {
        await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "conflict", message: "This occurrence is already cancelled." }) });
        return;
      }
      target.state = "cancelled";
      target.rawState = "cancelled";
      target.cancelledAt = Date.now();
      target.cancelledBy = "Maya Okafor";
      for (const other of rows) {
        other.conflictWith = other.conflictWith.filter((value) => value !== target.id);
        if (other.conflictWith.length === 0 && other.state === "conflict") other.state = "scheduled";
      }
      await route.fulfill({ status: 204, body: "" });
      return;
    }

    await route.fulfill({ status: 405, contentType: "application/json", body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }) });
  });
  return { calls, rows };
}

async function gotoScheduled(page: Page, query = ""): Promise<void> {
  await page.goto(`/app/scheduled${query}`);
  await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-ready", "true");
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/023/S-20-${state}-${viewport}.png`, fullPage: true });
}

const todayKey = keyFor(TODAY);
const tomorrowKey = keyFor(TOMORROW);

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, timezoneId: "Europe/London" });

    test("S-20 default: occurrences by day in the user's time zone, cancelled and blocked states", async ({ page }) => {
      await signedIn(page);
      const mock = await mockSchedule(page);
      await gotoScheduled(page, `?day=${todayKey}`);

      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Scheduled");
      await expect(page.getByText(`Meetings your agent will attend. Times are in ${TIME_ZONE_LABEL}.`)).toBeVisible();

      const view = page.getByRole("group", { name: "View" });
      await expect(view.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
      await expect(view.getByRole("button", { name: "Agenda" })).toHaveAttribute("aria-pressed", "false");

      const agenda = page.getByRole("region", { name: "Selected day" });
      await expect(agenda.getByRole("heading", { level: 2 })).toContainText(labelFor(TODAY));
      await expect(agenda.getByText("2 meetings")).toBeVisible();
      await expect(agenda.getByRole("heading", { level: 3, name: "Engineering weekly sync" })).toBeVisible();
      await expect(agenda.getByText("09:30-10:15 · weekly · from Dmitri Volkov")).toBeVisible();
      await expect(agenda.getByText("Scheduled").first()).toBeVisible();
      await expect(agenda.getByRole("heading", { level: 3, name: "Customer interview: Halvorsen Logistics" })).toBeVisible();
      await expect(agenda.getByText("16:00-16:45 · pasted link · recap to you only")).toBeVisible();

      await expect(page.getByText("Amber: conflict")).toBeVisible();
      await expect(page.getByText("Struck through: cancelled")).toBeVisible();
      await expect(page.getByRole("button", { name: `Previous month` })).toBeVisible();
      await expect(page.getByRole("button", { name: `Next month` })).toBeVisible();
      await expect(page.getByRole("button", { name: "Today" })).toBeVisible();

      const cancelledNote = page.getByText(/Cancelled: Board prep/);
      await expect(cancelledNote).toBeVisible();
      await expect(cancelledNote).toContainText("cancelled by Priya Raman");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "default", viewport.name);

      await agenda.getByRole("button", { name: "Cancel this one" }).first().click();
      expect(mock.calls.at(-1)).toEqual({ id: "occ-eng", body: { revision: 1 } });
      await expect(page.getByTestId("scheduled-toast")).toContainText("Cancelled. The occurrence is removed from the schedule.");
      await expect(agenda.getByRole("heading", { level: 3, name: "Engineering weekly sync" })).toHaveCount(0);
      await expect(page.getByText(/Cancelled: Engineering weekly sync/)).toBeVisible();
    });

    test("S-20 conflict: overlapping occurrences stay visible until one is kept", async ({ page }) => {
      await signedIn(page);
      const mock = await mockSchedule(page, { rows: CONFLICT_ROWS });
      await gotoScheduled(page, `?day=${tomorrowKey}`);

      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "conflict");
      const agenda = page.getByRole("region", { name: "Selected day" });
      await expect(agenda.getByRole("heading", { level: 2 })).toContainText(labelFor(TOMORROW));
      await expect(agenda.getByText("2 meetings · they overlap")).toBeVisible();

      const alert = agenda.getByRole("alert");
      await expect(alert).toContainText("Two meetings overlap from 11:30 to 12:00.");
      await expect(alert).toContainText("Your agent attends one meeting at a time.");
      await expect(alert).toContainText("the other is cancelled and its organizer is not told.");

      await expect(agenda.getByRole("heading", { level: 3, name: "Roadmap review" })).toBeVisible();
      await expect(agenda.getByRole("heading", { level: 3, name: "Vendor follow-up" })).toBeVisible();
      await expect(agenda.getByText("Conflict")).toHaveCount(2);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "conflict", viewport.name);

      await agenda.getByRole("button", { name: "Keep this one" }).first().click();
      expect(mock.calls.at(-1)).toEqual({ id: "occ-vendor", body: { revision: 1 } });
      await expect(agenda.getByText("Conflict")).toHaveCount(0);
      await expect(agenda.getByRole("heading", { level: 3, name: "Vendor follow-up" })).toHaveCount(0);
      await expect(agenda.getByRole("heading", { level: 3, name: "Roadmap review" })).toBeVisible();
    });

    test("S-20 empty: nothing scheduled yet, with the two ways to schedule", async ({ page }) => {
      await signedIn(page);
      await mockSchedule(page, { rows: [] });
      await gotoScheduled(page);

      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Scheduled");
      await expect(page.getByRole("heading", { level: 2, name: "Nothing scheduled" })).toBeVisible();
      await expect(page.getByText("Approve an invitation in your Inbox, or schedule a pasted link. Your agent joins at the start time, even when your browser is closed.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Schedule a meeting" })).toHaveAttribute("href", "/app?join=1&when=scheduled");
      await expect(page.getByRole("link", { name: "Open the Inbox" })).toHaveAttribute("href", "/app/inbox");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "empty", viewport.name);
    });

    test("S-20 loading: the skeleton keeps the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockSchedule(page, { gate });
      await page.goto("/app/scheduled");

      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-ready", "true");
      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "loading");
      await expect(page.getByRole("status").filter({ hasText: "Loading the schedule" })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "loading", viewport.name);

      release();
      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "default");
    });

    test("S-20 error: the failure keeps a way back and the request id", async ({ page }) => {
      await signedIn(page);
      await mockSchedule(page, { failGet: true });
      await gotoScheduled(page);

      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { level: 2, name: "Unable to load the schedule." })).toBeVisible();
      await expect(page.getByText("Check your connection and try again. Your agent still joins scheduled meetings; the server keeps the schedule.")).toBeVisible();
      await expect(page.getByText("6c0d-93e1-af27")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);

      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "default");
    });

    test("S-20 long-list: the agenda pages through a 100-occurrence schedule", async ({ page }) => {
      await signedIn(page);
      await mockSchedule(page, { rows: LONG_ROWS });
      await gotoScheduled(page, "?view=agenda");

      await expect(page.getByTestId("scheduled-island")).toHaveAttribute("data-state", "long-list");
      const view = page.getByRole("group", { name: "View" });
      await expect(view.getByRole("button", { name: "Agenda" })).toHaveAttribute("aria-pressed", "true");

      const list = page.getByRole("region", { name: "Agenda for the next 90 days" });
      await expect(list.getByText("Showing 25 of 30 meetings, the 90-day limit")).toBeVisible();
      await expect(list.getByRole("link", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
      await expect(list.getByRole("link", { name: "Page 2" })).toHaveAttribute("href", /page=2/);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "long-list", viewport.name);

      await list.getByRole("link", { name: "Page 2" }).click();
      await expect(page.getByRole("region", { name: "Agenda for the next 90 days" }).getByRole("link", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("region", { name: "Agenda for the next 90 days" }).getByText("Showing 30 of 30 meetings, the 90-day limit")).toBeVisible();
    });
  });
}
