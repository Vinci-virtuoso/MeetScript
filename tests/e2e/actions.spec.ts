// S-17 Actions for MeetScript. Every state (default, empty, no-results, editing, conflict, loading,
// error) is forced with mocked responses at 390 px and 1280 px; axe runs on each render; the page
// carries no inline style attribute. Completing an action is optimistic with Undo in the toast and
// stays done after a refresh, and a revision conflict shows both versions instead of overwriting.
// One screenshot per state and viewport is the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/020", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const DUE_MAYA = Date.parse("2026-12-11T00:00:00Z");
const DUE_DMITRI = Date.parse("2026-12-14T00:00:00Z");
const CHANGED_AT = Date.parse("2026-12-07T10:38:00Z");

const USER = { id: "user-1", email: EMAIL, createdAt: JOINED };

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

interface Row {
  id: string;
  title: string;
  ownerId: string | null;
  ownerName: string | null;
  dueDate: number | null;
  status: string;
  meetingId: string;
  meetingTitle: string;
  seconds: number | null;
  revision: number;
  updatedAt: number;
}

const ROWS: Row[] = [
  {
    id: "a-1",
    title: "Test the source links with five participants",
    ownerId: "user-1",
    ownerName: "Maya Okafor",
    dueDate: DUE_MAYA,
    status: "open",
    meetingId: "m-1",
    meetingTitle: "Product design review",
    seconds: 668,
    revision: 1,
    updatedAt: JOINED,
  },
  {
    id: "a-2",
    title: "Review the partial recording recovery flow",
    ownerId: "user-2",
    ownerName: "Dmitri Volkov",
    dueDate: DUE_DMITRI,
    status: "open",
    meetingId: "m-2",
    meetingTitle: "Engineering weekly sync",
    seconds: 1335,
    revision: 1,
    updatedAt: JOINED,
  },
  {
    id: "a-3",
    title: "Share the updated recording controls prototype",
    ownerId: null,
    ownerName: null,
    dueDate: null,
    status: "open",
    meetingId: "m-1",
    meetingTitle: "Product design review",
    seconds: 221,
    revision: 1,
    updatedAt: JOINED,
  },
  {
    id: "a-4",
    title: "Draft the retention notice for recap emails",
    ownerId: "user-4",
    ownerName: "Ana Sofia Villanueva-Castellanos",
    dueDate: null,
    status: "open",
    meetingId: "m-3",
    meetingTitle: "Customer research debrief",
    seconds: 2462,
    revision: 1,
    updatedAt: JOINED,
  },
];

type Page = import("@playwright/test").Page;

async function expectNoSeriousViolations(page: Page): Promise<void> {
  // The phone dock overlays the viewport bottom; scroll the last row above it before axe reads the
  // target sizes, because an obscured checkbox is a serious finding even when it can be scrolled.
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

interface PatchCall {
  id: string;
  body: Record<string, unknown>;
}

interface MockOptions {
  rows?: Row[];
  /** Answer the next PATCH with 409 and both versions. */
  conflict?: () => { current: Row; yours: Row } | null;
  /** Delay the next GET until release() resolves. */
  gate?: Promise<void>;
  /** Answer the next GET with a 500 envelope and a request id. */
  failGet?: boolean;
}

function filterRows(rows: Row[], url: URL): Row[] {
  const status = url.searchParams.get("status");
  const owner = url.searchParams.get("owner");
  return rows.filter((row) => {
    if (status && row.status !== status) return false;
    if (owner === "me" && row.ownerId !== USER.id) return false;
    if (owner === "unassigned" && row.ownerId !== null) return false;
    return true;
  });
}

async function mockActions(page: Page, options: MockOptions = {}): Promise<{ calls: PatchCall[]; rows: Row[] }> {
  const rows = structuredClone(options.rows ?? ROWS);
  const calls: PatchCall[] = [];
  let firstGet = true;
  await page.route("**/api/actions**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === "GET") {
      if (firstGet && options.gate) {
        firstGet = false;
        await options.gate;
      } else {
        firstGet = false;
      }
      if (options.failGet) {
        await route.fulfill({
          status: 500,
          headers: { "Content-Type": "application/json", "X-Request-Id": "77b1-e0c2-4d18" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ rows: filterRows(rows, url), nextCursor: null }),
      });
      return;
    }

    if (method === "PATCH") {
      const id = url.pathname.split("/").pop() ?? "";
      const body = request.postDataJSON() as Record<string, unknown>;
      calls.push({ id, body });
      const row = rows.find((item) => item.id === id);
      if (!row) {
        await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found", message: "There is no action with this id." }) });
        return;
      }
      const conflict = options.conflict?.() ?? null;
      if (conflict && body.revision !== conflict.current.revision) {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "conflict", message: "Someone else changed this action.", current: conflict.current, yours: conflict.yours }),
        });
        return;
      }
      const next: Row = {
        ...row,
        title: typeof body.title === "string" ? body.title : row.title,
        ownerId: body.ownerId === undefined ? row.ownerId : (body.ownerId as string | null),
        ownerName: body.ownerId === undefined ? row.ownerName : body.ownerId === null ? null : "Dmitri Volkov",
        dueDate: body.dueDate === undefined ? row.dueDate : (body.dueDate as number | null),
        status: typeof body.status === "string" ? body.status : row.status,
        revision: typeof body.revision === "number" ? body.revision + 1 : row.revision + 1,
      };
      Object.assign(row, next);
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ action: next }) });
      return;
    }

    await route.fulfill({ status: 405, contentType: "application/json", body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }) });
  });
  return { calls, rows };
}

async function gotoActions(page: Page): Promise<void> {
  await page.goto("/app/actions");
  await expect(page.getByTestId("actions-island")).toHaveAttribute("data-ready", "true");
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  // The sticky phone header must not cover the h1 in the full page capture.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/020/S-17-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("S-17 default: the open actions with owner, due date, status and source, completed with Undo", async ({ page }) => {
      await signedIn(page);
      const mock = await mockActions(page);
      await gotoActions(page);

      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Actions");
      await expect(page.getByText("Everything the minutes found that someone has to do, with its source.")).toBeVisible();

      const filters = page.getByRole("group", { name: "Filter actions" });
      await expect(filters.getByRole("button", { name: "Open" })).toHaveAttribute("aria-pressed", "true");
      await expect(filters.getByRole("button", { name: "Mine" })).toHaveAttribute("aria-pressed", "false");

      const list = page.getByRole("region", { name: "Actions" });
      await expect(list.getByRole("button", { name: "Test the source links with five participants" })).toBeVisible();
      await expect(list.getByRole("button", { name: "Review the partial recording recovery flow" })).toBeVisible();
      await expect(list.getByRole("button", { name: "Share the updated recording controls prototype" })).toBeVisible();
      await expect(list.getByRole("button", { name: "Draft the retention notice for recap emails" })).toBeVisible();
      await expect(list.getByText("Maya Okafor")).toBeVisible();
      await expect(list.getByText("Fri 11 Dec")).toBeVisible();
      await expect(list.getByText("No due date")).toHaveCount(2);
      await expect(list.getByText("Status: open").first()).toBeAttached();
      await expect(list.getByText("Unassigned").first()).toBeVisible();

      const source = list.getByRole("link", { name: "Source: 11:08 in the transcript of Product design review" });
      await expect(source).toHaveAttribute("href", "/app/meetings/m-1?tab=transcript&segment=668");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);

      // Completing an action is optimistic, sends status done with the row's revision, and offers Undo.
      await list.getByRole("checkbox", { name: 'Mark "Test the source links with five participants" as done' }).check();
      await expect(page.getByTestId("actions-toast")).toContainText('"Test the source links with five participants" marked done.');
      expect(mock.calls.at(-1)).toEqual({ id: "a-1", body: { status: "done", revision: 1 } });
      await expectCleanMarkup(page);
      await shot(page, "default", viewport.name);

      await page.getByTestId("actions-toast").getByRole("button", { name: "Undo" }).click();
      await expect(list.getByRole("checkbox", { name: 'Mark "Test the source links with five participants" as done' })).not.toBeChecked();
      expect(mock.calls.at(-1)).toEqual({ id: "a-1", body: { status: "open", revision: 2 } });
    });

    test("S-17 completion persists after a refresh", async ({ page }) => {
      await signedIn(page);
      await mockActions(page);
      await gotoActions(page);

      const list = page.getByRole("region", { name: "Actions" });
      await list.getByRole("checkbox", { name: 'Mark "Review the partial recording recovery flow" as done' }).check();
      await expect(page.getByTestId("actions-toast")).toContainText("marked done.");

      await page.reload();
      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "default");
      await expect(list.getByRole("button", { name: "Review the partial recording recovery flow" })).toHaveCount(0);

      await page.getByRole("group", { name: "Filter actions" }).getByRole("button", { name: "Done" }).click();
      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "default");
      await expect(list.getByRole("button", { name: "Review the partial recording recovery flow" })).toBeVisible();
      await expect(list.getByText("Done").first()).toBeVisible();
    });

    test("S-17 empty: no open actions yet, with the way to meetings", async ({ page }) => {
      await signedIn(page);
      await mockActions(page, { rows: [] });
      await gotoActions(page);

      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { name: "No open actions" })).toBeVisible();
      await expect(page.getByText("When minutes find something to do, it appears here with the moment it was said.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Go to meetings" })).toHaveAttribute("href", "/app/meetings");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "empty", viewport.name);
    });

    test("S-17 no-results: no action matches the filters, with Clear filters", async ({ page }) => {
      await signedIn(page);
      await mockActions(page, {
        rows: ROWS.filter((row) => row.ownerId !== USER.id),
      });
      await gotoActions(page);

      const filters = page.getByRole("group", { name: "Filter actions" });
      await filters.getByRole("button", { name: "Mine" }).click();
      await filters.getByRole("button", { name: "Done" }).click();

      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "no-results");
      await expect(page.getByRole("heading", { name: "No actions match Mine and Done" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "no-results", viewport.name);

      await page.getByRole("button", { name: "Clear filters" }).click();
      await expect(filters.getByRole("button", { name: "Open" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("region", { name: "Actions" }).getByRole("button", { name: "Review the partial recording recovery flow" })).toBeVisible();
    });

    test("S-17 editing: the drawer edits the action, its owner and its due date", async ({ page }) => {
      await signedIn(page);
      await mockActions(page);
      await gotoActions(page);

      await page.getByRole("region", { name: "Actions" }).getByRole("button", { name: "Share the updated recording controls prototype" }).click();
      const drawer = page.getByRole("dialog", { name: "Edit action" });
      await expect(drawer).toBeVisible();
      await expect(drawer.getByLabel("Action")).toHaveValue("Share the updated recording controls prototype");

      await drawer.getByRole("button", { name: "Owner" }).click();
      await expect(drawer.getByRole("option", { name: "Maya Okafor" })).toBeVisible();
      await expect(drawer.getByRole("option", { name: "Dmitri Volkov" })).toBeVisible();
      await expect(drawer.getByRole("option", { name: "Ana Sofia Villanueva-Castellanos" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "editing", viewport.name);

      await drawer.getByRole("option", { name: "Dmitri Volkov" }).click();
      await drawer.getByLabel("Due date").fill("2026-12-14");
      await drawer.getByRole("button", { name: "Save action" }).click();
      await expect(drawer).toBeHidden();
      await expect(page.getByTestId("actions-toast")).toContainText("Action updated.");
      await expect(page.getByTestId("actions-toast").getByRole("button", { name: "Undo" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Actions" }).getByText("Dmitri Volkov").first()).toBeVisible();
    });

    test("S-17 conflict: both versions, keep mine or take the newer one", async ({ page }) => {
      await signedIn(page);
      const current: Row = {
        ...ROWS[0]!,
        ownerId: "user-2",
        ownerName: "Dmitri Volkov",
        dueDate: DUE_DMITRI,
        revision: 2,
        updatedAt: CHANGED_AT,
      };
      const yours: Row = {
        ...ROWS[0]!,
        title: "Test the source links with five participants before launch",
        revision: 1,
      };
      const mock = await mockActions(page, { conflict: () => ({ current, yours }) });
      await gotoActions(page);

      const list = page.getByRole("region", { name: "Actions" });
      await list.getByRole("button", { name: "Test the source links with five participants" }).click();
      const drawer = page.getByRole("dialog", { name: "Edit action" });
      await expect(drawer).toBeVisible();
      await drawer.getByLabel("Action").fill(yours.title);
      await drawer.getByRole("button", { name: "Save action" }).click();

      await expect(drawer.getByRole("alert")).toContainText("This action changed at 10:38 while you were editing.");
      await expect(drawer.getByText("Choose which version to keep. Nothing was overwritten.")).toBeVisible();
      await expect(drawer.getByText("Your version", { exact: true })).toBeVisible();
      await expect(drawer.getByText("Newer version", { exact: true })).toBeVisible();
      await expect(drawer.getByText("Owner: Maya Okafor")).toBeVisible();
      await expect(drawer.getByText("Owner: Dmitri Volkov")).toBeVisible();
      await expect(drawer.getByText("Due: Fri 11 Dec")).toBeVisible();
      await expect(drawer.getByText("Due: Mon 14 Dec")).toBeVisible();
      expect(mock.calls.at(-1)?.body.revision).toBe(1);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "conflict", viewport.name);

      await drawer.getByRole("button", { name: "Keep my version" }).click();
      await expect(drawer).toBeHidden();
      expect(mock.calls.at(-1)).toMatchObject({ id: "a-1", body: { revision: 2 } });
      await expect(list.getByRole("button", { name: yours.title })).toBeVisible();
      await expect(page.getByTestId("actions-toast")).toContainText("Action updated.");

      await list.getByRole("button", { name: yours.title }).click();
      await expect(drawer).toBeVisible();
      await drawer.getByLabel("Action").fill(yours.title);
      await drawer.getByRole("button", { name: "Save action" }).click();
      await expect(drawer.getByRole("alert")).toBeVisible();
      await drawer.getByRole("button", { name: "Use the newer version" }).click();
      await expect(drawer).toBeHidden();
      await expect(list.getByRole("button", { name: "Test the source links with five participants" })).toBeVisible();
      await expect(list.getByText("Dmitri Volkov").first()).toBeVisible();
    });

    test("S-17 loading: the skeleton keeps the page's geometry", async ({ page }) => {
      await signedIn(page);
      let release = (): void => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockActions(page, { gate });
      await gotoActions(page);

      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "loading");
      await expect(page.getByRole("status")).toContainText("Loading actions");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "loading", viewport.name);

      release();
      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("region", { name: "Actions" }).getByRole("button", { name: "Test the source links with five participants" })).toBeVisible();
    });

    test("S-17 error: the cause, the way out and the request id", async ({ page }) => {
      await signedIn(page);
      await mockActions(page, { failGet: true });
      await gotoActions(page);

      await expect(page.getByTestId("actions-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load actions." })).toBeVisible();
      await expect(page.getByText("Check your connection and try again. Changes you made are kept and sent when you are back online.")).toBeVisible();
      await expect(page.getByText("77b1-e0c2-4d18")).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);
    });
  });
}
