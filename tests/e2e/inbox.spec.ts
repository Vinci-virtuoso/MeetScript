// S-19 Inbox for MeetScript. Every state (default, accepted, invalid, empty, loading, error) is
// forced with mocked responses at 390 px and 1280 px; axe runs on each render; the page carries no
// inline style attribute and no native select. Approving records the workspace and the reviewed
// recipient list, and an ambiguous invitation can only be rejected or pasted in by hand. One
// screenshot per state and viewport is the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/022", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const AGENT_ADDRESS = "7k2q9f@agent.meetscript.app";
const START = Date.parse("2026-12-09T14:00:00Z");
const END = Date.parse("2026-12-09T14:45:00Z");

/** Today at 09:12, so the newest row shows a clock time and the older rows their day. */
function at(hour: number, minute: number, daysAgo = 0): number {
  const now = new Date();
  const value = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, minute, 0, 0);
  return value.getTime();
}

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

interface Row {
  id: string;
  state: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  title: string;
  receivedAt: number;
  organizerEmail: string | null;
  organizerDomain: string | null;
  organizerSignedBy: string | null;
  changeProposal?: boolean;
  newOrganizer: boolean;
  external: boolean;
  startsAtUtc: number | null;
  endsAtUtc: number | null;
  timezone: string | null;
  meetUrl: string | null;
  meetLinks: string[];
  calendarUid: string | null;
  sequence: number | null;
  recipientCount: number;
  recipientListId: string | null;
  recipientListRevision: number;
  issue: string | null;
  workspaceId: string | null;
  workspaceName: string | null;
  eventId: string | null;
  eventRevision: number | null;
  approvedAt: number | null;
  approvedBy: string | null;
  consentVersion: string | null;
}

function row(patch: Partial<Row> & Pick<Row, "id" | "state" | "fromName" | "subject" | "title" | "receivedAt">): Row {
  return {
    fromAddress: "priya.raman@fennellabs.io",
    organizerEmail: "priya.raman@fennellabs.io",
    organizerDomain: "fennellabs.io",
    organizerSignedBy: null,
    newOrganizer: true,
    external: false,
    startsAtUtc: START,
    endsAtUtc: END,
    timezone: "UTC",
    meetUrl: "https://meet.google.com/rbq-tyse-mvn",
    meetLinks: ["https://meet.google.com/rbq-tyse-mvn"],
    calendarUid: "4c1e9b2a-7f30-4a90-9f1c-4c1e9b2a90f@google.com",
    sequence: 0,
    recipientCount: 6,
    recipientListId: null,
    recipientListRevision: 2,
    issue: null,
    workspaceId: null,
    workspaceName: null,
    eventId: null,
    eventRevision: null,
    approvedAt: null,
    approvedBy: null,
    consentVersion: null,
    ...patch,
  };
}

const ROWS: Row[] = [
  row({
    id: "inv-1",
    state: "needs_approval",
    fromName: "Priya Raman",
    subject: "Invitation: Design crit: onboarding flow v3 · Wed 9 Dec 14:00",
    title: "Design crit: onboarding flow v3",
    receivedAt: at(9, 12),
  }),
  row({
    id: "inv-2",
    state: "needs_approval",
    fromName: "Tomás Oyelaran-Whitfield",
    fromAddress: "tomas.oyelaran@halvorsen-logistics.com",
    organizerEmail: "tomas.oyelaran@halvorsen-logistics.com",
    organizerDomain: "halvorsen-logistics.com",
    organizerSignedBy: null,
    external: true,
    subject: "Customer interview: Halvorsen Logistics · Thu 10 Dec 16:00",
    title: "Customer interview: Halvorsen Logistics",
    receivedAt: at(16, 40, 1),
    meetUrl: "https://meet.google.com/wqe-pkdt-axv",
    meetLinks: ["https://meet.google.com/wqe-pkdt-axv"],
    calendarUid: "8b2f7c14-3d18-4f60-9f2d-8b2f7c143d18@google.com",
  }),
  row({
    id: "inv-3",
    state: "accepted",
    fromName: "Dmitri Volkov",
    fromAddress: "dmitri.volkov@fennellabs.io",
    organizerEmail: "dmitri.volkov@fennellabs.io",
    newOrganizer: false,
    subject: "Updated invitation: Engineering weekly sync · weekly",
    title: "Engineering weekly sync",
    receivedAt: at(11, 5, 2),
    meetUrl: "https://meet.google.com/hmk-zrce-dtn",
    meetLinks: ["https://meet.google.com/hmk-zrce-dtn"],
    calendarUid: "1d4a9e77-52b0-4a11-a0f4-1d4a9e7752b0@google.com",
    workspaceId: "ws-1",
    workspaceName: "Product team",
    eventId: "evt-3",
    eventRevision: 2,
    approvedAt: at(11, 20, 2),
    approvedBy: "Maya Okafor",
    consentVersion: "2026-12-01",
  }),
  row({
    id: "inv-4",
    state: "invalid",
    fromName: "Unknown sender",
    fromAddress: "kickoff-bot@mailer.example.net",
    organizerEmail: null,
    organizerDomain: null,
    organizerSignedBy: null,
    subject: "Fwd: Kickoff",
    title: "Fwd: Kickoff",
    receivedAt: at(18, 2, 3),
    startsAtUtc: null,
    endsAtUtc: null,
    timezone: null,
    meetUrl: "https://meet.google.com/kqp-wwhd-zrt",
    meetLinks: ["https://meet.google.com/kqp-wwhd-zrt", "https://meet.google.com/ntv-bmeo-ufy"],
    calendarUid: null,
    sequence: null,
    recipientCount: 0,
    recipientListRevision: 0,
    issue: "It contains two different Google Meet links, and we never guess which one is right. The sender is also not an approved organizer.",
  }),
  row({
    id: "inv-5",
    state: "cancelled",
    fromName: "Priya Raman",
    subject: "Cancelled: Board prep · Tue 15 Dec",
    title: "Board prep",
    receivedAt: Date.parse("2026-12-04T08:00:00Z"),
    startsAtUtc: Date.parse("2026-12-15T10:00:00Z"),
    endsAtUtc: Date.parse("2026-12-15T11:00:00Z"),
    meetUrl: "https://meet.google.com/pxd-kwqa-bmt",
    meetLinks: ["https://meet.google.com/pxd-kwqa-bmt"],
    issue: "The organizer cancelled this meeting.",
  }),
  row({
    id: "inv-6",
    state: "ignored",
    fromName: "Out of office",
    fromAddress: "priya.raman@fennellabs.io",
    subject: "Automatic reply: Away until 14 December",
    title: "Automatic reply: Away until 14 December",
    receivedAt: Date.parse("2026-12-03T07:30:00Z"),
    startsAtUtc: null,
    endsAtUtc: null,
    meetUrl: null,
    meetLinks: [],
    calendarUid: null,
    sequence: null,
    recipientCount: 0,
    recipientListRevision: 0,
    issue: "This is an automatic reply, not an invitation.",
  }),
];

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
  action: string;
  body: Record<string, unknown>;
}

interface MockOptions {
  rows?: Row[];
  /** Delay the first GET until release() resolves. */
  gate?: Promise<void>;
  /** Answer the first GET with a 500 envelope and a request id. */
  failGet?: boolean;
}

function accepted(row: Row, approvedAt: number): Row {
  return {
    ...row,
    state: "accepted",
    approvedAt,
    approvedBy: "Maya Okafor",
    workspaceId: "ws-1",
    workspaceName: "Product team",
    eventId: "evt-1",
    eventRevision: 1,
    consentVersion: "2026-12-01",
    recipientListId: "list-1",
    recipientListRevision: 2,
  };
}

async function mockInbox(page: Page, options: MockOptions = {}): Promise<{ calls: PostCall[]; rows: Row[] }> {
  const rows = structuredClone(options.rows ?? ROWS);
  const calls: PostCall[] = [];
  let gets = 0;
  await page.route("**/api/inbox**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === "GET") {
      gets += 1;
      if (gets === 1 && options.gate) await options.gate;
      if (gets === 1 && options.failGet) {
        await route.fulfill({
          status: 500,
          headers: { "Content-Type": "application/json", "X-Request-Id": "2b6e-f8c3-115a" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ rows, nextCursor: null }) });
      return;
    }

    if (method === "POST") {
      const parts = url.pathname.split("/");
      const id = parts[3] ?? "";
      const action = parts[4] ?? "";
      const body = (request.postDataJSON() as Record<string, unknown>) ?? {};
      calls.push({ id, action, body });
      const target = rows.find((item) => item.id === id);
      if (!target) {
        await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found", message: "There is no invitation with this id." }) });
        return;
      }
      if (action === "approve") {
        if (target.state === "invalid") {
          await route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({ error: "conflict", message: "This invitation cannot be approved." }),
          });
          return;
        }
        Object.assign(target, accepted(target, Date.now()));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            invitation: target,
            occurrence: { id: "occ-1", workspaceId: "ws-1", eventId: "evt-1", startsAtUtc: START, endsAtUtc: END, state: "scheduled" },
          }),
        });
        return;
      }
      if (action === "reject") {
        Object.assign(target, { state: "rejected", issue: "You rejected this invitation." });
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ invitation: target, occurrence: null }) });
        return;
      }
      await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found", message: "There is no API route at this path." }) });
      return;
    }

    await route.fulfill({ status: 405, contentType: "application/json", body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }) });
  });
  return { calls, rows };
}

async function gotoInbox(page: Page): Promise<void> {
  await page.goto("/app/inbox");
  await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-ready", "true");
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/022/S-19-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("S-19 default: the invitations with their states, approved into the chosen workspace", async ({ page }) => {
      await signedIn(page);
      const mock = await mockInbox(page);
      await gotoInbox(page);

      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Inbox");
      await expect(page.getByText(new RegExp(`Invitations sent to ${AGENT_ADDRESS}`))).toBeVisible();

      const list = page.getByRole("region", { name: "Invitations" });
      await expect(list.getByRole("button", { name: /Priya Raman/ }).first()).toHaveAttribute("aria-current", "true");
      await expect(list.getByText("Needs approval").first()).toBeVisible();
      await expect(list.getByText("Accepted").first()).toBeVisible();
      await expect(list.getByText("Needs review").first()).toBeVisible();
      await expect(list.getByText("Cancelled").first()).toBeVisible();
      await expect(list.getByText("Ignored, automatic reply").first()).toBeVisible();
      await expect(list.getByText("New organizer").first()).toBeVisible();

      const detail = page.getByRole("region", { name: "Invitation detail" });
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText("Priya Raman invited your agent");
      await expect(detail.getByText("priya.raman@fennellabs.io", { exact: true })).toBeVisible();
      await expect(detail.getByText(/signed by/i)).toHaveCount(0);
      await expect(detail.getByText("meet.google.com/rbq-tyse-mvn")).toBeVisible();
      await expect(detail.getByText("6 people, including your agent")).toBeVisible();
      await expect(detail.getByRole("switch", { name: "Approve future invitations from Priya Raman" })).toHaveAttribute("aria-checked", "false");

      const filters = page.getByRole("group", { name: "Filter invitations" });
      await expect(filters.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
      await expect(filters.getByRole("button", { name: "Needs approval" })).toHaveAttribute("aria-pressed", "false");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);

      await detail.getByRole("button", { name: "Approve and schedule" }).click();
      expect(mock.calls.at(-1)).toEqual({ id: "inv-1", action: "approve", body: { workspaceId: "ws-1", recipientListRevision: 2 } });
      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "accepted");
      await expect(page.getByTestId("inbox-toast")).toContainText("Scheduled for Wed 9 Dec at 14:00.");

      await filters.getByRole("button", { name: "Needs approval" }).click();
      await expect(filters.getByRole("button", { name: "Needs approval" })).toHaveAttribute("aria-pressed", "true");
      await expect(list.getByRole("button", { name: /Priya Raman/ })).toHaveCount(0);
      await filters.getByRole("button", { name: "All" }).click();
      await expect(list.getByRole("button", { name: /Priya Raman/ }).first()).toBeVisible();
    });

    test("S-19 owner review of an unverified change", async ({ page }) => {
      await signedIn(page);
      await mockInbox(page, { rows: [{ ...ROWS[0], changeProposal: true,
        issue: "Unverified cancellation. Accept this change to retire the previous schedule, or reject it to keep the current details." }] });
      await gotoInbox(page);
      await expect(page.getByRole("button", { name: "Accept change" })).toBeVisible();
      await expect(page.getByText(/^Unverified cancellation/)).toBeVisible();
      await page.screenshot({ path: `evidence/045/proposal-${viewport.width}.png`, fullPage: true });
    });

    test("S-19 approval conflict keeps the current invitation open for fresh review", async ({ page }) => {
      await signedIn(page);
      const mock = await mockInbox(page);
      const current = { ...mock.rows[0], title: "Updated design review", recipientListRevision: 3 };
      await page.route("**/api/inbox/inv-1/approve", route => route.fulfill({ status: 409, contentType: "application/json",
        body: JSON.stringify({ error: "conflict", message: "This invitation cannot be approved as reviewed. Check the current details and workspace.", current }),
      }), { times: 1 });
      await gotoInbox(page);
      const detail = page.getByRole("region", { name: "Invitation detail" });
      await detail.getByRole("button", { name: "Approve and schedule" }).click();
      await expect(detail.getByText(current.title)).toBeVisible();
      await expect(detail.getByText("The invitation was not changed.")).toBeVisible();
      expect(mock.calls).toHaveLength(0);
      await page.screenshot({ path: `evidence/044/conflict-${viewport.width}.png`, fullPage: true });
      await detail.getByRole("button", { name: "Approve and schedule" }).click();
      expect(mock.calls.at(-1)?.body).toEqual({ workspaceId: "ws-1", recipientListRevision: 3 });
    });

    test("S-19 default: the selected invitation drives the detail pane", async ({ page }) => {
      await signedIn(page);
      await mockInbox(page);
      await gotoInbox(page);

      const list = page.getByRole("region", { name: "Invitations" });
      await expect(list.getByRole("button", { name: /Priya Raman/ }).first()).toHaveAttribute("aria-current", "true");
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "default", viewport.name);

      await list.getByRole("button", { name: /Priya Raman/ }).nth(1).click();
      await expect(list.getByRole("button", { name: /Priya Raman/ }).nth(1)).toHaveAttribute("aria-current", "true");
      await expect(list.getByRole("button", { name: /Priya Raman/ }).first()).not.toHaveAttribute("aria-current", "true");
      const detail = page.getByRole("region", { name: "Invitation detail" });
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText("Board prep");
      await expect(detail.getByText("The organizer cancelled this meeting.")).toBeVisible();
    });

    test("S-19 accepted: the approval, the scheduled occurrence and the toast", async ({ page }) => {
      await signedIn(page);
      await mockInbox(page);
      await gotoInbox(page);

      const detail = page.getByRole("region", { name: "Invitation detail" });
      await detail.getByRole("button", { name: "Approve and schedule" }).click();
      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "accepted");
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText("Design crit: onboarding flow v3");
      await expect(detail.getByText("Approved by you at")).toBeVisible();
      await expect(detail.getByText(/Your agent joins at 14:00 GMT/)).toBeVisible();
      await expect(detail.getByRole("link", { name: "Open in Scheduled" })).toHaveAttribute("href", "/app/scheduled");
      await expect(detail.getByRole("link", { name: "Cancel this meeting" })).toHaveAttribute("href", "/app/scheduled");
      await expect(page.getByTestId("inbox-toast").getByRole("link", { name: "View" })).toHaveAttribute("href", "/app/scheduled");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "accepted", viewport.name);
    });

    test("S-19 invalid: an ambiguous invitation is held, never joined, and can be rejected", async ({ page }) => {
      await signedIn(page);
      const invalid = ROWS.find((item) => item.id === "inv-4")!;
      const mock = await mockInbox(page, { rows: [structuredClone(invalid)] });
      await gotoInbox(page);

      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "invalid");
      const detail = page.getByRole("region", { name: "Invitation detail" });
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText("Fwd: Kickoff");
      const alert = detail.getByRole("alert");
      await expect(alert).toContainText("Your agent will not join this invitation.");
      await expect(alert).toContainText("two different Google Meet links");
      await expect(detail.getByText("meet.google.com/kqp-wwhd-zrt")).toBeVisible();
      await expect(detail.getByText("meet.google.com/ntv-bmeo-ufy")).toBeVisible();
      await expect(detail.getByRole("link", { name: "Paste the right link yourself" })).toHaveAttribute("href", "/app?join=1");
      await expect(detail.getByRole("button", { name: "Approve and schedule" })).toHaveCount(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "invalid", viewport.name);

      await detail.getByRole("button", { name: "Reject" }).click();
      expect(mock.calls.at(-1)).toEqual({ id: "inv-4", action: "reject", body: {} });
      await expect(detail.getByText("You rejected this invitation.")).toBeVisible();
    });

    test("S-19 empty: no invitations yet, with the agent address to copy", async ({ page }) => {
      await signedIn(page);
      await mockInbox(page, { rows: [] });
      await gotoInbox(page);

      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Inbox");
      await expect(page.getByText("Invitations to your agent appear here.")).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "No invitations" })).toBeVisible();
      await expect(page.getByText(new RegExp(`Add ${AGENT_ADDRESS} as a guest`))).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "empty", viewport.name);

      await page.getByRole("button", { name: "Copy address" }).click();
      await expect(page.getByTestId("inbox-toast")).toContainText("Address copied.");
    });

    test("S-19 loading: the skeleton keeps the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockInbox(page, { gate });
      await page.goto("/app/inbox");

      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-ready", "true");
      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "loading");
      await expect(page.getByRole("status").filter({ hasText: "Loading invitations" })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "loading", viewport.name);

      release();
      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "default");
    });

    test("S-19 error: the failure keeps a way back and the request id", async ({ page }) => {
      await signedIn(page);
      await mockInbox(page, { failGet: true });
      await gotoInbox(page);

      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { level: 2, name: "Unable to load invitations." })).toBeVisible();
      await expect(page.getByText("Check your connection and try again.")).toBeVisible();
      await expect(page.getByText("2b6e-f8c3-115a")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);

      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("inbox-island")).toHaveAttribute("data-state", "default");
    });
  });
}
