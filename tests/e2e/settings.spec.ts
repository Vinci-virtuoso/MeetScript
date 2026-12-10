// S-21 to S-24 workspace controls for MeetScript. Every state (workspace: default, no-permission,
// loading, error; members: default, empty, revoke-confirm, loading, error; privacy: default,
// delete-confirm, deletion-pending, loading, error; usage: default, exhausted, loading, error) is
// forced with mocked responses at 390 px and 1280 px; axe runs on each render and the page carries
// no inline style attribute and no native select. One screenshot per state and viewport is the
// ticket evidence. The deletion confirm types the workspace name, and a failed cleanup step never
// claims completion.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

mkdirSync("evidence/026", { recursive: true });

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

function thisYear(month: number, day: number, hour: number, minute: number): number {
  return new Date(new Date().getFullYear(), month - 1, day, hour, minute, 0, 0).getTime();
}

interface DeletionStep {
  key: string;
  label: string;
  state: string;
  message: string;
  detail: string | null;
}

interface DeletionJob {
  id: string;
  state: string;
  complete: boolean;
  startedAt: number;
  completedAt: number | null;
  requestedBy: string | null;
  steps: DeletionStep[];
}

interface Workspace {
  id: string;
  name: string;
  timeZone: string | null;
  createdAt: number;
  ownerNames: string[];
  role: string;
  canWrite: boolean;
  meetingCount: number;
  memberCount: number;
  deletion: DeletionJob | null;
}

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  state: string;
  verified: boolean;
  invitedAt: number;
  expiresAt: number | null;
  isYou: boolean;
}

interface Privacy {
  audioDays: number;
  contentDays: number;
  disclosureVersion: string | null;
  disclosureText: string;
  disclosureApprovedBy: string | null;
  disclosureApprovedAt: number | null;
  meetingCount: number;
  memberCount: number;
  deletion: DeletionJob | null;
}

interface Usage {
  capturedSeconds: number;
  reservedSeconds: number;
  remainingSeconds: number;
  concurrency: number;
  durationCap: number;
  captureEnabled: boolean;
  limitSeconds: number;
  resetsAt: number;
  consentVersion: string | null;
  workspaceName: string | null;
  workspaceConcurrency: number;
  schedulingHorizonDays: number;
  admissionWaitMinutes: number;
  heldOccurrences: Array<{ id: string; title: string }>;
}

const WORKSPACE: Workspace = {
  id: "ws-1",
  name: "Product team",
  timeZone: "Europe/London",
  createdAt: JOINED,
  ownerNames: ["Maya Okafor", "Dmitri Volkov"],
  role: "owner",
  canWrite: true,
  meetingCount: 48,
  memberCount: 5,
  deletion: null,
};

const MEMBERS: Member[] = [
  {
    id: "m-1",
    name: "Maya Okafor",
    email: EMAIL,
    role: "owner",
    state: "active",
    verified: true,
    invitedAt: JOINED,
    expiresAt: null,
    isYou: true,
  },
  {
    id: "m-2",
    name: "Dmitri Volkov",
    email: "dmitri.volkov@fennellabs.io",
    role: "owner",
    state: "active",
    verified: true,
    invitedAt: JOINED,
    expiresAt: null,
    isYou: false,
  },
  {
    id: "m-3",
    name: "Priya Raman",
    email: "priya.raman@fennellabs.io",
    role: "member",
    state: "active",
    verified: true,
    invitedAt: JOINED,
    expiresAt: null,
    isYou: false,
  },
  {
    id: "m-4",
    name: "Ana Sofía Villanueva-Castellanos",
    email: "anasofia.villanueva-castellanos@fennellabs.io",
    role: "member",
    state: "active",
    verified: true,
    invitedAt: JOINED,
    expiresAt: null,
    isYou: false,
  },
  {
    id: "m-5",
    name: "Kenji Watanabe",
    email: "kenji.watanabe@fennellabs.io",
    role: "viewer",
    state: "invited",
    verified: false,
    invitedAt: thisYear(12, 9, 10, 12),
    expiresAt: thisYear(12, 16, 10, 12),
    isYou: false,
  },
];

const PRIVACY: Privacy = {
  audioDays: 30,
  contentDays: 90,
  disclosureVersion: "2",
  disclosureText:
    "This meeting is recorded by MeetScript for Product team. Say “stop recording” or leave the meeting if you do not agree.",
  disclosureApprovedBy: "Maya Okafor",
  disclosureApprovedAt: JOINED,
  meetingCount: 48,
  memberCount: 5,
  deletion: null,
};

const DELETION_PENDING: DeletionJob = {
  id: "dj-1",
  state: "failed",
  complete: false,
  startedAt: thisYear(12, 9, 10, 52),
  completedAt: null,
  requestedBy: "Maya Okafor",
  steps: [
    { key: "access", label: "Access", state: "done", message: "Access blocked for everyone", detail: null },
    {
      key: "scheduled",
      label: "Scheduled joins",
      state: "done",
      message: "Scheduled joins and unsent recaps cancelled",
      detail: null,
    },
    { key: "audio", label: "Audio", state: "done", message: "Audio removed", detail: null },
    {
      key: "content",
      label: "Transcripts and minutes",
      state: "running",
      message: "Removing transcripts and minutes",
      detail: null,
    },
    {
      key: "index",
      label: "Search indexes",
      state: "failed",
      message: "Search indexes",
      detail: "The search index delete timed out.",
    },
  ],
};

const DELETION_COMPLETE: DeletionJob = {
  id: "dj-2",
  state: "complete",
  complete: true,
  startedAt: thisYear(12, 9, 10, 52),
  completedAt: thisYear(12, 9, 10, 54),
  requestedBy: "Maya Okafor",
  steps: [
    { key: "access", label: "Access", state: "done", message: "Access blocked for everyone", detail: null },
    {
      key: "scheduled",
      label: "Scheduled joins",
      state: "done",
      message: "Scheduled joins and unsent recaps cancelled",
      detail: null,
    },
    { key: "audio", label: "Audio", state: "done", message: "Audio removed", detail: null },
    {
      key: "content",
      label: "Transcripts and minutes",
      state: "done",
      message: "Transcripts and minutes removed",
      detail: null,
    },
    { key: "index", label: "Search indexes", state: "done", message: "Search indexes removed", detail: null },
  ],
};

const USAGE: Usage = {
  capturedSeconds: 24_720,
  reservedSeconds: 7_200,
  remainingSeconds: 88_080,
  concurrency: 1,
  durationCap: 120,
  captureEnabled: false,
  limitSeconds: 120_000,
  resetsAt: Date.parse("2027-01-01T00:00:00Z"),
  consentVersion: "draft-1",
  workspaceName: "Product team",
  workspaceConcurrency: 2,
  schedulingHorizonDays: 90,
  admissionWaitMinutes: 10,
  heldOccurrences: [],
};

const USAGE_EXHAUSTED: Usage = {
  ...USAGE,
  capturedSeconds: 120_000,
  reservedSeconds: 0,
  remainingSeconds: 0,
  heldOccurrences: [
    { id: "occ-1", title: "Roadmap review" },
    { id: "occ-2", title: "Vendor follow-up" },
    { id: "occor-3", title: "Product design review" },
  ],
};

interface MockOptions {
  workspace?: Workspace | null;
  members?: Member[];
  privacy?: Privacy;
  usage?: Usage;
  gate?: Promise<void>;
  fail?: "workspace" | "members" | "privacy" | "usage";
}

interface Calls {
  patches: Array<Record<string, unknown>>;
  privacyPatches: Array<Record<string, unknown>>;
  invites: Array<Record<string, unknown>>;
  revokes: string[];
  deletes: Array<Record<string, unknown>>;
}

async function signedIn(page: Page): Promise<void> {
  await page.route("**/auth/web/refresh", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ accessToken: "test-access-token", expiresIn: 3600 }),
    }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: USER }) }),
  );
  await page.route("**/api/agent", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ agent: AGENT }) }),
  );
}

async function mockWorkspaceApi(page: Page, options: MockOptions = {}): Promise<Calls> {
  const calls: Calls = { patches: [], privacyPatches: [], invites: [], revokes: [], deletes: [] };
  let workspace = structuredClone(options.workspace === undefined ? WORKSPACE : options.workspace);
  let members = structuredClone(options.members ?? MEMBERS);
  let privacy = structuredClone(options.privacy ?? PRIVACY);
  let usage = structuredClone(options.usage ?? USAGE);
  let workspaceGets = 0;
  let memberGets = 0;
  let privacyGets = 0;
  let usageGets = 0;

  const summary = () =>
    workspace
      ? {
          id: workspace.id,
          name: workspace.name,
          role: workspace.role,
          canWrite: workspace.canWrite,
          meetingCount: workspace.meetingCount,
        }
      : null;

  await page.route("**/api/workspaces", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      workspaceGets += 1;
      if (workspaceGets === 1 && options.gate) await options.gate;
      if (workspaceGets === 1 && options.fail === "workspace") {
        await route.fulfill({
          status: 500,
          headers: { "Content-Type": "application/json", "X-Request-Id": "0f4a-c2d7-8b31" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ workspace }) });
      return;
    }
    if (request.method() === "PATCH") {
      const body = (request.postDataJSON() as Record<string, unknown>) ?? {};
      calls.patches.push(body);
      if (workspace && typeof body.name === "string") workspace.name = body.name;
      if (workspace && typeof body.timeZone === "string") workspace.timeZone = body.timeZone;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ workspace }) });
      return;
    }
    await route.fulfill({
      status: 405,
      contentType: "application/json",
      body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }),
    });
  });

  await page.route("**/api/workspaces/members", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      memberGets += 1;
      if (memberGets === 1 && options.gate) await options.gate;
      if (memberGets === 1 && options.fail === "members") {
        await route.fulfill({
          status: 500,
          headers: { "Content-Type": "application/json", "X-Request-Id": "b5e2-7a09-d4c6" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ members, workspace: summary() }),
      });
      return;
    }
    if (request.method() === "POST") {
      const body = (request.postDataJSON() as Record<string, unknown>) ?? {};
      if (body.revoke === true && typeof body.memberId === "string") {
        calls.revokes.push(body.memberId);
        members = members.filter((member) => member.id !== body.memberId);
      } else {
        calls.invites.push(body);
        const email = String(body.email ?? "");
        const local = email.split("@")[0] ?? email;
        const name = local
          .split(/[._+-]/)
          .filter(Boolean)
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
          .join(" ");
        members = [
          ...members,
          {
            id: `m-${members.length + 1}`,
            name,
            email,
            role: String(body.role ?? "member"),
            state: "invited",
            verified: false,
            invitedAt: Date.now(),
            expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
            isYou: false,
          },
        ];
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ members, workspace: summary() }),
      });
      return;
    }
    await route.fulfill({
      status: 405,
      contentType: "application/json",
      body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }),
    });
  });

  await page.route("**/api/workspaces/privacy", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      privacyGets += 1;
      if (privacyGets === 1 && options.gate) await options.gate;
      if (privacyGets === 1 && options.fail === "privacy") {
        await route.fulfill({
          status: 500,
          headers: { "Content-Type": "application/json", "X-Request-Id": "3e8f-21cb-60d9" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ privacy, workspace: summary() }),
      });
      return;
    }
    if (request.method() === "PATCH") {
      const body = (request.postDataJSON() as Record<string, unknown>) ?? {};
      calls.privacyPatches.push(body);
      if (typeof body.audioDays === "number") privacy.audioDays = body.audioDays;
      if (typeof body.contentDays === "number") privacy.contentDays = body.contentDays;
      if (typeof body.disclosureVersion === "string") privacy.disclosureVersion = body.disclosureVersion;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ privacy, workspace: summary() }),
      });
      return;
    }
    await route.fulfill({
      status: 405,
      contentType: "application/json",
      body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }),
    });
  });

  await page.route("**/api/workspaces/delete", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") {
      await route.fulfill({
        status: 405,
        contentType: "application/json",
        body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }),
      });
      return;
    }
    const body = (request.postDataJSON() as Record<string, unknown>) ?? {};
    calls.deletes.push(body);
    const job = structuredClone(privacy.deletion ?? DELETION_PENDING);
    privacy = { ...privacy, deletion: job };
    if (workspace) workspace = { ...workspace, canWrite: false, deletion: job };
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ deletionJob: job, workspace: summary() }),
    });
  });

  await page.route("**/api/usage", async (route) => {
    usageGets += 1;
    if (usageGets === 1 && options.gate) await options.gate;
    if (usageGets === 1 && options.fail === "usage") {
      await route.fulfill({
        status: 500,
        headers: { "Content-Type": "application/json", "X-Request-Id": "d7c3-4f02-9ab5" },
        body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(usage) });
  });

  return calls;
}

async function goto(page: Page, path: string, testId: string, query = ""): Promise<void> {
  await page.goto(`${path}${query}`);
  await expect(page.getByTestId(testId)).toHaveAttribute("data-ready", "true");
}

async function expectNoSeriousViolations(page: Page): Promise<void> {
  // Scroll to the end so the sticky dock does not cover a control, then back to the top so the
  // sticky phone header does not sit over the settings nav, and analyse the whole document.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(80);
  await page.evaluate(() => window.scrollTo(0, 0));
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

async function shot(page: Page, screen: string, state: string, viewport: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/026/${screen}-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, timezoneId: "Europe/London" });

    test("S-21 default: the owner renames the workspace and saves its time zone", async ({ page }) => {
      await signedIn(page);
      const calls = await mockWorkspaceApi(page);
      await goto(page, "/app/settings/workspace", "workspace-island");

      await expect(page.getByTestId("workspace-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      await expect(page.getByTestId("workspace-island").getByText("Product team", { exact: true })).toBeVisible();

      if (viewport.name === "desktop") {
        const crumb = page.getByRole("navigation", { name: "Breadcrumb" });
        await expect(crumb.getByRole("link", { name: "Settings" })).toHaveAttribute(
          "href",
          "/app/settings/workspace",
        );
        await expect(crumb.getByText("Workspace")).toBeVisible();
      }

      const nav = page.getByRole("navigation", { name: "Settings" });
      await expect(nav.getByRole("link", { name: "Workspace" })).toHaveAttribute("aria-current", "page");
      await expect(nav.getByRole("link", { name: "Members" })).toHaveAttribute("href", "/app/settings/members");

      await expect(page.getByRole("heading", { level: 2, name: "Workspace", exact: true })).toBeVisible();
      const name = page.getByLabel("Workspace name");
      await expect(name).toHaveValue("Product team");
      await expect(page.getByText("Default time zone")).toBeVisible();
      await expect(page.getByRole("button", { name: "Default time zone" })).toContainText("Europe/London (GMT)");
      await expect(page.getByText("Owners")).toBeVisible();
      await expect(page.getByText("Maya Okafor, Dmitri Volkov")).toBeVisible();
      await expect(page.getByText("Created")).toBeVisible();
      await expect(page.getByText("12 Oct 2026")).toBeVisible();
      await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();

      await expect(page.getByRole("heading", { level: 2, name: "Delete the workspace" })).toBeVisible();
      await expect(
        page.getByText(
          "Transfer or delete its 48 meetings first. Deleting the workspace removes it for all 5 members.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: "Delete content and workspace" })).toHaveAttribute(
        "href",
        "/app/settings/privacy?delete=confirm",
      );

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-21", "default", viewport.name);

      await name.fill("Fennell Labs");
      await page.getByRole("button", { name: "Save changes" }).click();
      expect(calls.patches.at(-1)).toEqual({ name: "Fennell Labs", timeZone: "Europe/London" });
      await expect(page.getByTestId("settings-toast")).toContainText("Workspace settings saved.");
      await expect(page.getByTestId("workspace-island").getByText("Fennell Labs", { exact: true })).toBeVisible();
    });

    test("S-21 no-permission: a member without the owner role reads the settings", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page, {
        workspace: { ...WORKSPACE, role: "member", canWrite: false },
      });
      await goto(page, "/app/settings/workspace", "workspace-island");

      await expect(page.getByTestId("workspace-island")).toHaveAttribute("data-state", "no-permission");
      const alert = page.getByRole("alert");
      await expect(alert).toContainText("Only owners can change workspace settings.");
      await expect(alert).toContainText("Maya Okafor and Dmitri Volkov are the owners of Product team.");
      await expect(page.getByLabel("Workspace name")).toBeDisabled();
      await expect(page.getByRole("button", { name: "Default time zone" })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 2, name: "Delete the workspace" })).toHaveCount(0);
      await expect(page.getByText("Maya Okafor, Dmitri Volkov")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-21", "no-permission", viewport.name);
    });

    test("S-21 loading: the skeleton keeps the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockWorkspaceApi(page, { gate });
      await page.goto("/app/settings/workspace");
      await expect(page.getByTestId("workspace-island")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      await expect(page.getByRole("status").filter({ hasText: "Loading workspace settings" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Settings" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-21", "loading", viewport.name);
      release();
      await expect(page.getByTestId("workspace-island")).toHaveAttribute("data-state", "default");
    });

    test("S-21 error: the cause, the way to retry and the request id", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page, { fail: "workspace" });
      await goto(page, "/app/settings/workspace", "workspace-island");

      await expect(page.getByTestId("workspace-island")).toHaveAttribute("data-state", "error");
      await expect(
        page.getByRole("heading", { level: 2, name: "Unable to load workspace settings." }),
      ).toBeVisible();
      await expect(page.getByText("Check your connection and try again.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
      await expect(page.getByText("0f4a-c2d7-8b31")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-21", "error", viewport.name);
    });

    test("S-22 default: verified members, roles, a pending invitation and the invite form", async ({ page }) => {
      await signedIn(page);
      const calls = await mockWorkspaceApi(page);
      await goto(page, "/app/settings/members", "members-island");

      await expect(page.getByTestId("members-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      const nav = page.getByRole("navigation", { name: "Settings" });
      await expect(nav.getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");

      await expect(page.getByRole("heading", { level: 2, name: "Members" })).toBeVisible();
      await expect(page.getByText("5 people. Owners manage members, privacy and limits.")).toBeVisible();
      await expect(page.getByText("Maya Okafor")).toBeVisible();
      await expect(page.getByText("You", { exact: true })).toBeVisible();
      await expect(page.getByText("dmitri.volkov@fennellabs.io")).toBeVisible();
      await expect(page.getByText("anasofia.villanueva-castellanos@fennellabs.io")).toBeVisible();
      await expect(page.getByText("Invitation pending")).toBeVisible();
      await expect(page.getByText("expires Wed 16 Dec")).toBeVisible();
      const list = page.getByRole("list", { name: "Members" });
      await expect(list.getByText(/^(Owner|Member|Viewer)$/)).toHaveCount(5);
      await expect(page.getByRole("button", { name: "Options for Dmitri Volkov" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Options for Maya Okafor" })).toHaveCount(0);

      await expect(page.getByRole("heading", { level: 2, name: "Invite a member" })).toBeVisible();
      await expect(page.getByLabel("Email")).toHaveAttribute("placeholder", "name@company.com");
      await expect(page.getByRole("button", { name: "Role" })).toContainText("Member");
      await expect(page.getByRole("button", { name: "Send invitation" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-22", "default", viewport.name);

      await page.getByLabel("Email").fill("ana.v@fennellabs.io");
      await page.getByRole("button", { name: "Send invitation" }).click();
      expect(calls.invites.at(-1)).toEqual({ email: "ana.v@fennellabs.io", role: "member" });
      await expect(page.getByTestId("settings-toast")).toContainText("Invitation sent to ana.v@fennellabs.io.");
      await expect(page.getByRole("list", { name: "Members" }).getByText("ana.v@fennellabs.io")).toBeVisible();
    });

    test("S-22 empty: only the owner so far, with the invite form", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page, { members: [MEMBERS[0]!] });
      await goto(page, "/app/settings/members", "members-island");

      await expect(page.getByTestId("members-island")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { level: 2, name: "Only you so far" })).toBeVisible();
      await expect(
        page.getByText(
          "Invite people who should open this workspace’s meetings. Members can never read your agent’s inbox.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Invite a member" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-22", "empty", viewport.name);
    });

    test("S-22 revoke-confirm: removing a member asks first", async ({ page }) => {
      await signedIn(page);
      const calls = await mockWorkspaceApi(page);
      await goto(page, "/app/settings/members", "members-island");

      await page.getByRole("button", { name: "Options for Dmitri Volkov" }).click();
      await expect(page.getByTestId("members-island")).toHaveAttribute("data-state", "revoke-confirm");
      await expect(
        page.getByRole("heading", { level: 2, name: "Remove Dmitri Volkov from Product team?" }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Dmitri loses access to the 48 meetings in Product team at once. Meetings their agent recorded here stay in the workspace, and their agent keeps working for their other workspaces.",
        ),
      ).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-22", "revoke-confirm", viewport.name);

      await page.getByRole("button", { name: "Remove Dmitri Volkov" }).click();
      expect(calls.revokes.at(-1)).toBe("m-2");
      await expect(page.getByRole("heading", { level: 3, name: "Dmitri Volkov" })).toHaveCount(0);
      await expect(page.getByTestId("members-island")).toHaveAttribute("data-state", "default");
    });

    test("S-22 loading: the skeleton keeps the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockWorkspaceApi(page, { gate });
      await page.goto("/app/settings/members");
      await expect(page.getByTestId("members-island")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("status").filter({ hasText: "Loading members" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Settings" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-22", "loading", viewport.name);
      release();
      await expect(page.getByTestId("members-island")).toHaveAttribute("data-state", "default");
    });

    test("S-22 error: the cause, the way to retry and the request id", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page, { fail: "members" });
      await goto(page, "/app/settings/members", "members-island");

      await expect(page.getByTestId("members-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { level: 2, name: "Unable to load members." })).toBeVisible();
      await expect(page.getByText("Check your connection and try again.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
      await expect(page.getByText("b5e2-7a09-d4c6")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-22", "error", viewport.name);
    });

    test("S-23 default: retention, the disclosure version, the export and the deletion zone", async ({ page }) => {
      await signedIn(page);
      const calls = await mockWorkspaceApi(page);
      await goto(page, "/app/settings/privacy", "privacy-island");

      await expect(page.getByTestId("privacy-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      const nav = page.getByRole("navigation", { name: "Settings" });
      await expect(nav.getByRole("link", { name: "Privacy" })).toHaveAttribute("aria-current", "page");

      await expect(page.getByRole("heading", { level: 2, name: "Retention" })).toBeVisible();
      const audio = page.getByRole("button", { name: "Keep audio for" });
      const transcripts = page.getByRole("button", { name: "Keep transcripts and minutes for" });
      await expect(audio).toContainText("30 days");
      await expect(transcripts).toContainText("90 days");
      await expect(
        page.getByText("Shorter periods apply to existing meetings on the next daily cleanup."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Save retention" })).toBeVisible();

      await expect(page.getByRole("heading", { level: 2, name: "Recording disclosure" })).toBeVisible();
      await expect(page.getByText("Version 2")).toBeVisible();
      await expect(page.getByText("Approved by Maya Okafor on 12 Oct 2026")).toBeVisible();
      await expect(page.getByText("This meeting is recorded by MeetScript for Product team.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Edit the disclosure" })).toBeVisible();

      await expect(page.getByRole("heading", { level: 2, name: "Export" })).toBeVisible();
      await expect(
        page.getByText(
          "Download every meeting’s transcript, minutes and actions as JSON, with audio that is still kept.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Export all meetings" })).toBeVisible();

      await expect(page.getByRole("heading", { level: 2, name: "Delete all meeting content" })).toBeVisible();
      await expect(
        page.getByText(
          "Removes 48 meetings: audio, transcripts, minutes, actions, search indexes and unsent recaps. Delivered recaps cannot be recalled.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Delete all meeting content", exact: true })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-23", "default", viewport.name);

      // Retention writes the two periods in days.
      await audio.click();
      await page.getByRole("option", { name: "7 days" }).click();
      await page.getByRole("button", { name: "Save retention" }).click();
      expect(calls.privacyPatches.at(-1)).toEqual({ audioDays: 7, contentDays: 90 });
      await expect(page.getByTestId("settings-toast")).toContainText("Retention saved.");
    });

    test("S-23 delete-confirm: the typed workspace name and the deletion request", async ({ page }) => {
      await signedIn(page);
      const calls = await mockWorkspaceApi(page);
      await goto(page, "/app/settings/privacy", "privacy-island", "?delete=confirm");

      await expect(page.getByTestId("privacy-island")).toHaveAttribute("data-state", "delete-confirm");
      const dialog = page.getByRole("alertdialog");
      await expect(
        dialog.getByRole("heading", { level: 2, name: "Delete all meeting content in Product team?" }),
      ).toBeVisible();
      await expect(
        dialog.getByText(
          "This deletes 48 meetings for all 5 members: audio, transcripts, minutes, actions, search indexes and unsent recaps. Recaps already delivered cannot be recalled. You cannot undo this.",
        ),
      ).toBeVisible();
      const confirm = dialog.getByLabel("Type Product team to confirm");
      await expect(confirm).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-23", "delete-confirm", viewport.name);

      await confirm.fill("Product");
      await dialog.getByRole("button", { name: "Delete all content" }).click();
      await expect(dialog.getByText("Type Product team exactly to confirm.")).toBeVisible();
      expect(calls.deletes).toHaveLength(0);

      await confirm.fill("Product team");
      await dialog.getByRole("button", { name: "Delete all content" }).click();
      expect(calls.deletes.at(-1)).toEqual({ workspaceName: "Product team" });
      await expect(page.getByTestId("privacy-island")).toHaveAttribute("data-state", "deletion-pending");
    });

    test("S-23 deletion-pending: each cleanup step, the failed step and Retry", async ({ page }) => {
      await signedIn(page);
      const calls = await mockWorkspaceApi(page, {
        privacy: { ...PRIVACY, deletion: DELETION_PENDING },
        workspace: { ...WORKSPACE, canWrite: false, deletion: DELETION_PENDING },
      });
      await goto(page, "/app/settings/privacy", "privacy-island");

      await expect(page.getByTestId("privacy-island")).toHaveAttribute("data-state", "deletion-pending");
      await expect(page.getByText("Deleting all meeting content")).toBeVisible();
      await expect(page.getByText("Started 10:52 by Maya Okafor")).toBeVisible();
      await expect(page.getByText("Access blocked for everyone")).toBeVisible();
      await expect(page.getByText("Scheduled joins and unsent recaps cancelled")).toBeVisible();
      await expect(page.getByText("Audio removed")).toBeVisible();
      await expect(page.getByText("Removing transcripts and minutes")).toBeVisible();
      await expect(page.getByText("Search indexes · failed")).toBeVisible();
      const alert = page.getByRole("alert");
      await expect(alert).toContainText("Removing the search indexes failed.");
      await expect(alert).toContainText(
        "Nobody can open the content, and we keep trying every hour. Try again now, or wait for the next attempt. We never report the deletion as complete until every step finishes.",
      );
      await expect(page.getByRole("heading", { level: 2, name: "Retention" })).toHaveCount(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-23", "deletion-pending", viewport.name);

      await page.getByRole("button", { name: "Try again" }).click();
      expect(calls.deletes.at(-1)).toEqual({ workspaceName: "Product team" });
    });

    test("S-23 loading: the skeleton keeps the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockWorkspaceApi(page, { gate });
      await page.goto("/app/settings/privacy");
      await expect(page.getByTestId("privacy-island")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("status").filter({ hasText: "Loading privacy settings" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Settings" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-23", "loading", viewport.name);
      release();
      await expect(page.getByTestId("privacy-island")).toHaveAttribute("data-state", "default");
    });

    test("S-23 error: the cause, the way to retry and the request id", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page, { fail: "privacy" });
      await goto(page, "/app/settings/privacy", "privacy-island");

      await expect(page.getByTestId("privacy-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { level: 2, name: "Unable to load privacy settings." })).toBeVisible();
      await expect(
        page.getByText("Check your connection and try again. Retention keeps running on the server."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
      await expect(page.getByText("3e8f-21cb-60d9")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-23", "error", viewport.name);
    });

    test("S-24 default: the month, the meter and the operational limits with no paid plans", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page);
      await goto(page, "/app/settings/usage", "usage-island");

      await expect(page.getByTestId("usage-island")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      const nav = page.getByRole("navigation", { name: "Settings" });
      await expect(nav.getByRole("link", { name: "Usage" })).toHaveAttribute("aria-current", "page");

      await expect(page.getByRole("heading", { level: 2, name: "Recording minutes this month" })).toBeVisible();
      await expect(
        page.getByText("Operational safety limits. There are no paid plans and nothing to buy."),
      ).toBeVisible();
      await expect(page.getByText("412", { exact: true })).toBeVisible();
      await expect(page.getByText("of 2,000 minutes used · resets 1 Jan 2027")).toBeVisible();
      await expect(page.getByRole("img", { name: "412 minutes used, 120 reserved, 1,468 left" })).toBeVisible();
      await expect(page.getByText("Used 412 min")).toBeVisible();
      await expect(page.getByText("Reserved for scheduled joins 120 min")).toBeVisible();
      await expect(page.getByText("Left 1,468 min")).toBeVisible();

      await expect(page.getByRole("heading", { level: 2, name: "At the same time" })).toBeVisible();
      await expect(page.getByTestId("usage-island").getByText("Your agent", { exact: true })).toBeVisible();
      await expect(page.getByText("1 meeting")).toBeVisible();
      await expect(page.getByText("Product team", { exact: true }).first()).toBeVisible();
      await expect(page.getByText("2 meetings")).toBeVisible();

      await expect(page.getByRole("heading", { level: 2, name: "Per meeting" })).toBeVisible();
      await expect(page.getByText("Longest recording")).toBeVisible();
      await expect(page.getByText("120 minutes")).toBeVisible();
      await expect(page.getByText("Wait for admission")).toBeVisible();
      await expect(page.getByText("10 minutes")).toBeVisible();
      await expect(page.getByText("Scheduling horizon")).toBeVisible();
      await expect(page.getByText("90 days")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-24", "default", viewport.name);
    });

    test("S-24 exhausted: the used month and the scheduled meetings on hold", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page, { usage: USAGE_EXHAUSTED });
      await goto(page, "/app/settings/usage", "usage-island");

      await expect(page.getByTestId("usage-island")).toHaveAttribute("data-state", "exhausted");
      const alert = page.getByRole("alert");
      await expect(alert).toContainText("This month’s 2,000 minutes are used.");
      await expect(alert).toContainText(
        "New joins open again on 1 Jan 2027. These 3 scheduled meetings are on hold until then: Roadmap review, Vendor follow-up and Product design review.",
      );
      await expect(page.getByText("2,000", { exact: true })).toBeVisible();
      await expect(page.getByText("of 2,000 minutes used · resets 1 Jan 2027")).toBeVisible();
      await expect(page.getByRole("img", { name: "2,000 of 2,000 minutes used" })).toBeVisible();
      await expect(page.getByText("Used 2,000 min")).toBeVisible();
      await expect(page.getByText("Left 0 min")).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "At the same time" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-24", "exhausted", viewport.name);
    });

    test("S-24 loading: the skeleton keeps the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockWorkspaceApi(page, { gate });
      await page.goto("/app/settings/usage");
      await expect(page.getByTestId("usage-island")).toHaveAttribute("data-ready", "true");
      await expect(page.getByRole("status").filter({ hasText: "Loading usage" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Settings" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-24", "loading", viewport.name);
      release();
      await expect(page.getByTestId("usage-island")).toHaveAttribute("data-state", "default");
    });

    test("S-24 error: the cause, the way to retry and the request id", async ({ page }) => {
      await signedIn(page);
      await mockWorkspaceApi(page, { fail: "usage" });
      await goto(page, "/app/settings/usage", "usage-island");

      await expect(page.getByTestId("usage-island")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { level: 2, name: "Unable to load usage." })).toBeVisible();
      await expect(
        page.getByText("Check your connection and try again. Limits still apply on the server."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
      await expect(page.getByText("d7c3-4f02-9ab5")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "S-24", "error", viewport.name);
    });
  });
}
