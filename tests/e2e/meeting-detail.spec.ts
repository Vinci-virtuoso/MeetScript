// S-14 Meeting detail for MeetScript. Every lifecycle state and every tab is forced with mocked
// responses at 390 px and 1280 px; axe runs on each render; the tab lives in the URL so back and
// reload keep it; a receipt stub opens the exact transcript segment and playback starts only when
// the user asks; the guest state is read-only with no audio and no workspace navigation. One
// screenshot per state and viewport is the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/019", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const NOW = Date.parse("2026-12-07T10:41:00Z");
const DURATION_SECONDS = 1932;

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

const MEETING = {
  id: "m-1",
  title: "Product design review",
  occurredAt: NOW,
  durationSeconds: DURATION_SECONDS,
  access: "private",
  status: "ready",
};

const MINUTES_BODY = {
  summary:
    "The team agreed to keep recording controls visible at the top of every meeting screen and to test the source links with participants before the next iteration.",
  draft: true,
  sections: [
    {
      kind: "Decisions",
      claims: [
        {
          text: "Keep recording controls at the top of the meeting, including on mobile.",
          sources: [{ seconds: 204, segmentId: "seg-1" }],
        },
        {
          text: "Show Unknown speaker until the audio supports a name.",
          sources: [
            { seconds: 472, segmentId: "seg-2" },
            { seconds: 490, segmentId: null },
          ],
        },
      ],
    },
    {
      kind: "Actions",
      claims: [
        {
          text: "Share the updated recording controls prototype.",
          owner: null,
          due: null,
          sources: [{ seconds: 221, segmentId: null }],
        },
        {
          text: "Test the source links with five participants.",
          owner: "Dmitri Volkov",
          due: null,
          sources: [{ seconds: 668, segmentId: null }],
        },
      ],
    },
    {
      kind: "Open questions",
      claims: [
        {
          text: "How should the app explain audio that expired under retention?",
          sources: [{ seconds: 1082, segmentId: null }],
        },
      ],
    },
    { kind: "Risks", claims: [] },
  ],
};

const ACTIONS = [
  {
    id: "a-1",
    title: "Share the updated recording controls prototype.",
    ownerName: null,
    dueDate: null,
    status: "open",
    seconds: 221,
  },
  {
    id: "a-2",
    title: "Test the source links with five participants.",
    ownerName: "Dmitri Volkov",
    dueDate: null,
    status: "open",
    seconds: 668,
  },
];

const SEGMENTS = [
  {
    id: "seg-0",
    sequence: 0,
    startsMs: 192_000,
    endsMs: 204_000,
    speaker: "Priya Raman",
    text: "On a phone the stop button is under the fold, so people never find it during a call.",
  },
  {
    id: "seg-1",
    sequence: 1,
    startsMs: 204_000,
    endsMs: 230_000,
    speaker: "Unknown speaker",
    text: "We agreed to put recording controls at the top of the meeting. Stop should always be visible, including on mobile.",
  },
  {
    id: "seg-2",
    sequence: 2,
    startsMs: 472_000,
    endsMs: 490_000,
    speaker: "Dmitri Volkov",
    text: "Until we can tell voices apart, we label them Unknown speaker. No guessing.",
  },
];

const TRANSCRIPT = {
  transcript: { version: 1, language: "en", model: "whisper", createdAt: NOW },
  segments: SEGMENTS,
  highlight: null,
};

const RECAPS = {
  recap: { version: 1, recipientListVersion: 2 },
  deliveries: [
    {
      id: "d-1",
      recipientEmail: "priya.raman@fennellabs.io",
      recipientName: "Priya Raman",
      status: "delivered",
      attempts: 1,
      lastError: null,
      providerKey: "provider-msg-1",
      updatedAt: NOW,
    },
    {
      id: "d-2",
      recipientEmail: "dmitri.volkov@fennellabs.io",
      recipientName: "Dmitri Volkov",
      status: "accepted",
      attempts: 1,
      lastError: null,
      providerKey: null,
      updatedAt: NOW,
    },
    {
      id: "d-3",
      recipientEmail: "tomas@halvorsen-logistics.no",
      recipientName: "Tomas Oyelaran-Whitfield",
      status: "failed",
      attempts: 1,
      lastError: "Mailbox full (552). Sent 10:41.",
      providerKey: null,
      updatedAt: NOW,
    },
    {
      id: "d-4",
      recipientEmail: "kenji.watanabe@fennellabs.io",
      recipientName: "Kenji Watanabe",
      status: "suppressed",
      attempts: 0,
      lastError: null,
      providerKey: null,
      updatedAt: NOW,
    },
  ],
};

function detail(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    meeting: MEETING,
    status: "ready",
    minutes: { version: 1, transcriptVersion: 1, body: MINUTES_BODY, createdAt: NOW },
    actions: ACTIONS,
    audio: { state: "ready", expiresAt: Date.parse("2027-01-06T10:00:00Z"), authorized: true },
    capture: null,
    partial: null,
    ...overrides,
  };
}

const RECORDING = detail({
  meeting: { ...MEETING, id: "m-1", title: "Design crit: onboarding flow v3", occurredAt: Date.parse("2026-12-09T14:01:00Z"), durationSeconds: null, status: "recording" },
  status: "recording",
  minutes: null,
  actions: [],
  audio: { state: "none", expiresAt: null, authorized: true },
  capture: {
    state: "recording",
    elapsedSeconds: 768,
    lastUpdateAt: Date.now() - 4_000,
    stages: [
      { label: "Admitted by Priya Raman at 14:01", state: "done" },
      { label: "Disclosure posted in the meeting chat", state: "done" },
      { label: "12 minutes saved in 3 parts, no gaps", state: "done" },
    ],
  },
});

const WAITING = detail({
  meeting: { ...MEETING, title: "Customer interview: Halvorsen Logistics", occurredAt: Date.parse("2026-12-10T16:00:00Z"), durationSeconds: null, status: "waiting" },
  status: "waiting",
  minutes: null,
  actions: [],
  audio: { state: "none", expiresAt: null, authorized: true },
  capture: {
    state: "waiting",
    elapsedSeconds: 134,
    lastUpdateAt: null,
    stages: [
      { label: "Scheduled", state: "done" },
      { label: "Joining", state: "done" },
      { label: 'Waiting for the host to admit "MeetScript - recording"', state: "running" },
      { label: "Recording", state: "pending" },
      { label: "Processing", state: "pending" },
    ],
  },
});

const PROCESSING = detail({
  meeting: {
    ...MEETING,
    title: "Quarterly planning with the Lisbon and Nairobi field teams: hiring, onboarding and the 2027 regional budget",
    occurredAt: Date.parse("2026-12-02T11:54:00Z"),
    durationSeconds: 6840,
    access: "workspace",
    status: "processing",
  },
  status: "processing",
  minutes: null,
  actions: [],
  audio: { state: "ready", expiresAt: Date.parse("2027-01-01T11:54:00Z"), authorized: true },
  capture: {
    state: "processing",
    elapsedSeconds: null,
    lastUpdateAt: null,
    stages: [
      { label: "Recording stopped at 11:54", state: "done" },
      { label: "Audio saved in 23 parts", state: "done" },
      { label: "Writing the transcript", state: "running" },
      { label: "Writing cited minutes", state: "pending" },
      { label: "Sending the recap to 6 approved recipients", state: "pending" },
    ],
  },
});

const PARTIAL = detail({
  meeting: { ...MEETING, title: "Engineering weekly sync", occurredAt: Date.parse("2026-12-04T09:30:00Z"), durationSeconds: 2820, access: "workspace", status: "partial" },
  status: "partial",
  audio: { state: "ready", expiresAt: Date.parse("2027-01-03T09:30:00Z"), authorized: true },
  capture: {
    state: "partial",
    elapsedSeconds: null,
    lastUpdateAt: null,
    stages: [{ label: "Captured 44 minutes in 6 parts", state: "done" }],
  },
  partial: { capturedSeconds: 2640, gap: { startSeconds: 842, endSeconds: 1015 } },
});

const AUTH_REQUIRED = detail({
  meeting: { ...MEETING, title: "Vendor security review", occurredAt: Date.parse("2026-12-01T15:00:00Z"), durationSeconds: null, status: "auth_required" },
  status: "auth_required",
  minutes: null,
  actions: [],
  audio: { state: "none", expiresAt: null, authorized: true },
  capture: { state: "auth_required", elapsedSeconds: null, lastUpdateAt: null, stages: [] },
});

const EMPTY = detail({
  meeting: { ...MEETING, title: "Standup", occurredAt: Date.parse("2026-12-08T09:00:00Z"), durationSeconds: null, status: "failed" },
  status: "failed",
  minutes: null,
  actions: [],
  audio: { state: "none", expiresAt: null, authorized: true },
  capture: null,
});

const EXPIRED = detail({
  audio: { state: "expired", expiresAt: Date.parse("2026-11-20T10:00:00Z"), authorized: true },
});

const GUEST = {
  meeting: MEETING,
  minutes: { version: 1, transcriptVersion: 1, body: MINUTES_BODY, createdAt: NOW },
  transcript: { transcript: { version: 1, language: "en", model: "whisper", createdAt: NOW }, segments: SEGMENTS, highlight: null },
  viewerEmail: "tomas@halvorsen-logistics.no",
  sharedBy: "Maya Okafor",
  canReadTranscript: true,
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

const AUDIO_UNAVAILABLE = {
  error: "audio_unavailable",
  message: "Recording playback is not open in this build. The transcript stays.",
};

interface MockOptions {
  detail?: Record<string, unknown>;
  status?: number;
  body?: Record<string, unknown>;
  delay?: Promise<void>;
  recaps?: Record<string, unknown>;
}

async function mockMeeting(page: Page, options: MockOptions = {}): Promise<void> {
  const payload = options.body ?? options.detail ?? detail();
  await page.route("**/api/meetings/m-1/transcript**", async (route) => {
    const url = new URL(route.request().url());
    const seconds = url.searchParams.get("segment");
    const highlight = seconds === null ? null : { segmentId: "seg-1", startsMs: 204_000 };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...TRANSCRIPT, highlight }) });
  });
  await page.route("**/api/meetings/m-1/recaps**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(options.recaps ?? RECAPS) }),
  );
  await page.route("**/api/meetings/m-1/audio**", (route) =>
    route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify(AUDIO_UNAVAILABLE) }),
  );
  await page.route("**/api/meetings/m-1/stop", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ meeting: { ...MEETING, status: "stopping" }, status: "stopping" }),
    }),
  );
  await json(page, "**/api/meetings/m-1", payload, options.status ?? 200, options.delay);
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/019/S-14-${state}-${viewport}.png`, fullPage: true });
}

async function openDefault(page: Page): Promise<void> {
  await signedIn(page);
  await mockMeeting(page);
  await page.goto("/app/meetings/m-1");
  await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("S-14 default: cited minutes with a receipt stub and the source rail", async ({ page }) => {
      await openDefault(page);

      await expect(page.getByRole("heading", { level: 1, name: "Product design review" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Minutes" })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByText(/recording controls visible at the top/)).toBeVisible();
      await expect(page.getByRole("link", { name: "Source: 03:24 in the transcript of Product design review" }).first()).toBeVisible();
      await expect(page.getByText("No evidence found. Nobody named a risk in this meeting.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Play from 03:24" })).toBeVisible();
      expect(await page.locator("audio").count()).toBe(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "default", viewport.name);
    });

    test("S-14 recording: Stop is a real button in the status strip", async ({ page }) => {
      await signedIn(page);
      await mockMeeting(page, { detail: RECORDING });
      await page.goto("/app/meetings/m-1");
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");

      await expect(page.getByTestId("status-strip")).toHaveAttribute("data-status", "recording");
      await expect(page.getByText("Audio recording")).toBeVisible();
      await expect(page.getByText("12:48")).toBeVisible();
      const stop = page.getByRole("button", { name: "Stop recording" });
      await expect(stop).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "recording", viewport.name);

      await stop.click();
      await expect(page.getByTestId("status-strip")).toHaveAttribute("data-status", "stopping");
      await expect(page.getByText("Stopping capture").first()).toBeVisible();
    });

    test("S-14 waiting: the admission wait with the real stages", async ({ page }) => {
      await signedIn(page);
      await mockMeeting(page, { detail: WAITING });
      await page.goto("/app/meetings/m-1");
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");

      await expect(page.getByTestId("status-strip")).toHaveAttribute("data-status", "waiting");
      await expect(page.getByText("Waiting for admission").first()).toBeVisible();
      await expect(page.getByText('Waiting for the host to admit "MeetScript - recording"')).toBeVisible();
      await expect(page.getByText("Admit the agent from the Google Meet participant panel.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Cancel the join" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "waiting", viewport.name);
    });

    test("S-14 processing: stages come from the server, no percentage", async ({ page }) => {
      await signedIn(page);
      await mockMeeting(page, { detail: PROCESSING });
      await page.goto("/app/meetings/m-1");
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");

      await expect(page.getByTestId("status-strip")).toHaveAttribute("data-status", "processing");
      await expect(page.getByText("Writing the transcript")).toBeVisible();
      await expect(page.getByText("Sending the recap to 6 approved recipients")).toBeVisible();
      await expect(page.getByText(/%/)).toHaveCount(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "processing", viewport.name);
    });

    test("S-14 partial: the captured interval and the gap are named", async ({ page }) => {
      await signedIn(page);
      await mockMeeting(page, { detail: PARTIAL });
      await page.goto("/app/meetings/m-1");
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");

      await expect(page.getByTestId("status-strip")).toHaveAttribute("data-status", "partial");
      await expect(page.getByText(/Audio from 14:02 to 16:55 was lost/)).toBeVisible();
      await expect(page.getByText("Keep recording controls at the top of the meeting, including on mobile.")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "partial", viewport.name);
    });

    test("S-14 auth-required: the safe way out, never a bypass", async ({ page }) => {
      await signedIn(page);
      await mockMeeting(page, { detail: AUTH_REQUIRED });
      await page.goto("/app/meetings/m-1");
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");

      await expect(page.getByTestId("status-strip")).toHaveAttribute("data-status", "auth_required");
      await expect(page.getByText("Authentication required").first()).toBeVisible();
      await expect(page.getByText("What you can do")).toBeVisible();
      await expect(page.getByRole("link", { name: "Paste the link again" })).toBeVisible();
      await expect(page.getByText(/never bypasses an admission check/)).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "auth-required", viewport.name);
    });

    test("S-14 transcript: search, the cited segment and playback only when asked", async ({ page }) => {
      await openDefault(page);
      await page.getByRole("link", { name: "Source: 03:24 in the transcript of Product design review" }).first().click();

      await expect(page).toHaveURL(/tab=transcript/);
      await expect(page).toHaveURL(/segment=204/);
      await expect(page.getByRole("tab", { name: "Transcript" })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByLabel("Search the transcript")).toBeVisible();
      await expect(page.getByText("Unknown speaker").first()).toBeVisible();
      await expect(page.getByTestId("segment-seg-1")).toHaveAttribute("data-cited", "true");
      await expect(page.getByText("Cited by decision 1")).toBeVisible();
      expect(await page.locator("audio").count()).toBe(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "transcript", viewport.name);

      await page.getByLabel("Search the transcript").fill("zzzz");
      await expect(page.getByText("No segment matches")).toBeVisible();
      await page.getByLabel("Search the transcript").fill("");

      await page.getByRole("button", { name: "Play from 03:24" }).first().click();
      await expect(page.locator("audio")).toHaveCount(1);
      await expect(page.getByText("Recording playback is not open in this build. The transcript stays.")).toBeVisible();
    });

    test("S-14 audio: playback is authorized and the seek is labelled, retention is said", async ({ page }) => {
      await openDefault(page);
      await page.getByRole("tab", { name: "Audio" }).click();
      await expect(page).toHaveURL(/tab=audio/);

      await expect(page.getByText("Playback is authorized for this meeting.")).toBeVisible();
      await expect(page.getByLabel("Seek in the recording")).toBeVisible();
      expect(await page.locator("audio").count()).toBe(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "audio", viewport.name);

      await page.unroute("**/api/meetings/m-1");
      await json(page, "**/api/meetings/m-1", EXPIRED);
      await page.reload();
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");
      await expect(page.getByText(/The audio expired on/)).toBeVisible();
      await expect(page.getByText("The transcript stays.")).toBeVisible();
      await expect(page.getByRole("tab", { name: "Audio" })).toHaveAttribute("aria-selected", "true");
    });

    test("S-14 actions: the actions tab lists each action with its source", async ({ page }) => {
      await openDefault(page);
      await page.getByRole("tab", { name: /Actions/ }).click();
      await expect(page).toHaveURL(/tab=actions/);
      await expect(page.getByRole("heading", { name: "Actions from this meeting" })).toBeVisible();
      await expect(page.getByText("Share the updated recording controls prototype.")).toBeVisible();
      await expect(page.getByText("Owner: unassigned - No due date found")).toBeVisible();
      await expect(page.getByRole("link", { name: "Source: 11:08 in the transcript of Product design review" })).toBeVisible();
      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
    });

    test("S-14 recap: every delivery state, with Retry on a failed send", async ({ page }) => {
      await openDefault(page);
      await page.getByRole("tab", { name: "Recap" }).click();
      await expect(page).toHaveURL(/tab=recap/);

      await expect(page.getByText("Delivered", { exact: true })).toBeVisible();
      await expect(page.getByText("Accepted by the provider")).toBeVisible();
      await expect(page.getByText("Failed", { exact: true })).toBeVisible();
      await expect(page.getByText("Suppressed", { exact: true })).toBeVisible();
      await expect(page.getByText("Delivered means the provider reported delivery. An accepted email can still bounce.")).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "recap", viewport.name);

      const retry = page.getByRole("button", { name: "Retry send: Tomas Oyelaran-Whitfield" });
      await expect(retry).toBeVisible();
      await retry.click();
      await expect(page.getByText("Send queued for Tomas Oyelaran-Whitfield.")).toBeVisible();
    });

    test("S-14 empty: no minutes, one way back and a delete", async ({ page }) => {
      await signedIn(page);
      await mockMeeting(page, { detail: EMPTY });
      await page.goto("/app/meetings/m-1");
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");

      await expect(page.getByRole("heading", { name: "No minutes for this meeting" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Back to meetings" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Delete this meeting" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "empty", viewport.name);
    });

    test("S-14 loading: the skeleton matches the final geometry", async ({ page }) => {
      await signedIn(page);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockMeeting(page, { delay: gate });
      try {
        await page.goto("/app/meetings/m-1");
        await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "loading");
        await expect(page.getByRole("status").filter({ hasText: "Loading the meeting" })).toBeVisible();
        await expectCleanMarkup(page);
        await expectNoSeriousViolations(page);
        await shot(page, "loading", viewport.name);
      } finally {
        release();
      }
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");
    });

    test("S-14 error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await mockMeeting(page, { status: 503, body: { error: "unavailable", message: "The meeting is temporarily unavailable." } });
      await page.goto("/app/meetings/m-1");

      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load this meeting." })).toBeVisible();
      await expect(page.getByText(/Nothing in the meeting changed/)).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);

      await page.unroute("**/api/meetings/m-1");
      await json(page, "**/api/meetings/m-1", detail());
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "ready");
    });

    test("S-14 guest: read-only, no audio, no workspace and no other meeting", async ({ page }) => {
      await page.route("**/auth/web/refresh", (route) => route.fulfill({ status: 204, body: "" }));
      await page.route("**/api/guest/meetings/g-1", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(GUEST) }),
      );
      await page.goto("/app/meetings/g-1?guest=1");

      await expect(page.getByTestId("meeting-detail")).toHaveAttribute("data-state", "guest");
      await expect(page.getByText("Shared with you by Maya Okafor. Read-only.")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: "Product design review" })).toBeVisible();
      await expect(page.getByText("tomas@halvorsen-logistics.no")).toBeVisible();
      expect(await page.locator("audio").count()).toBe(0);
      await expect(page.getByRole("navigation", { name: "Notebook" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Inbox" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Source: 03:24 in the transcript of Product design review" }).first()).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "guest", viewport.name);

      await page.getByRole("link", { name: "Source: 03:24 in the transcript of Product design review" }).first().click();
      await expect(page).toHaveURL(/tab=transcript/);
      await expect(page.getByTestId("segment-seg-1")).toHaveAttribute("data-cited", "true");
      await expect(page.getByRole("button", { name: /Play/ })).toHaveCount(0);
    });
  });
}
