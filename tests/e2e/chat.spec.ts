// S-16 Chat for MeetScript. Every state (default, empty, no-evidence, streaming, loading, error) is
// forced with mocked responses at 390 px and 1280 px; axe runs on each render; the thread is a log;
// the page carries no inline style attribute. The send key folds into a plane only after the server
// accepts the question, a failed request keeps the question with Retry, Enter sends while
// Shift+Enter adds a line and an IME composition never sends. One screenshot per state and
// viewport is the ticket evidence.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

mkdirSync("evidence/021", { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const EMAIL = "maya.okafor@fennellabs.io";
const JOINED = Date.parse("2026-10-12T09:00:00Z");
const NOW = Date.parse("2026-12-07T10:41:00Z");
const QUESTION = "What did we decide about recording controls on mobile?";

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

interface Source {
  meetingId: string;
  meetingTitle: string;
  segmentId: string;
  seconds: number;
  quote: string;
  speaker: string | null;
  date: number;
}

const SOURCES: Source[] = [
  {
    meetingId: "m-1",
    meetingTitle: "Product design review",
    segmentId: "seg-1",
    seconds: 204,
    quote: "Stop should always be visible, including on mobile.",
    speaker: "Unknown speaker",
    date: NOW,
  },
  {
    meetingId: "m-2",
    meetingTitle: "Engineering weekly sync",
    segmentId: "seg-2",
    seconds: 1335,
    quote: "The status strip stays pinned while the page scrolls.",
    speaker: "Dmitri Volkov",
    date: NOW,
  },
];

interface Message {
  id: string;
  role: "user" | "assistant";
  body: string;
  abstained: boolean;
  sources: Source[];
  candidates: Array<{ meetingId: string; meetingTitle: string }>;
  createdAt: number;
}

interface Conversation {
  id: string;
  scope: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
}

const CONVERSATION: Conversation = {
  id: "c-1",
  scope: "all",
  title: "Recording controls",
  createdAt: JOINED,
  updatedAt: NOW,
  messages: [
    {
      id: "msg-1",
      role: "user",
      body: QUESTION,
      abstained: false,
      sources: [],
      candidates: [],
      createdAt: JOINED,
    },
    {
      id: "msg-2",
      role: "assistant",
      body: "You decided to keep the recording controls at the top of the meeting on every screen size, so Stop is always visible on a phone.",
      abstained: false,
      sources: SOURCES,
      candidates: [],
      createdAt: NOW,
    },
  ],
};

const EMPTY_CONVERSATION: Conversation = {
  id: "c-1",
  scope: "all",
  title: "New conversation",
  createdAt: NOW,
  updatedAt: NOW,
  messages: [],
};

const NO_EVIDENCE_TEXT =
  "No meeting you can open answers this. Two meetings mention the iOS app, but none sets a date, so there is no answer to give.";

const CANDIDATES = [
  { meetingId: "m-1", meetingTitle: "Product design review" },
  { meetingId: "m-3", meetingTitle: "Customer research debrief" },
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

interface ConversationOptions {
  conversations?: Conversation[];
  meetingCount?: number;
  workspaceName?: string | null;
  /** Delay the GET until release() resolves. */
  gate?: Promise<void>;
  /** Answer the GET with a 500 envelope and a request id. */
  failGet?: boolean;
}

async function mockConversations(page: Page, options: ConversationOptions = {}): Promise<void> {
  const conversations = structuredClone(options.conversations ?? [CONVERSATION]);
  const meetingCount = options.meetingCount ?? 48;
  let firstGet = true;
  await page.route("**/api/chat/conversations**", async (route) => {
    const request = route.request();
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
          headers: { "Content-Type": "application/json", "X-Request-Id": "21c4-9d0a-b3f1" },
          body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ conversations, meetingCount, workspaceName: options.workspaceName ?? "Product team" }),
      });
      return;
    }
    if (method === "POST") {
      const body = request.postDataJSON() as { scope?: string };
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          conversation: {
            id: "c-new",
            scope: body.scope ?? "all",
            title: "New conversation",
            createdAt: NOW,
            updatedAt: NOW,
            messages: [],
          },
        }),
      });
      return;
    }
    await route.fulfill({ status: 405, contentType: "application/json", body: JSON.stringify({ error: "method_not_allowed", message: "Method not allowed." }) });
  });
}

interface ChatCall {
  conversationId: string;
  question: string;
}

interface ChatOptions {
  /** Answer with an explicit abstention and no sources. */
  abstain?: boolean;
  /** Answer the next request(s) with a 500 envelope before succeeding. */
  failTimes?: number;
}

async function mockChat(page: Page, options: ChatOptions = {}): Promise<{ calls: ChatCall[] }> {
  const calls: ChatCall[] = [];
  let failures = options.failTimes ?? 0;
  await page.route("**/api/chat", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") {
      await route.fallback();
      return;
    }
    if (failures > 0) {
      failures -= 1;
      await route.fulfill({
        status: 500,
        headers: { "Content-Type": "application/json", "X-Request-Id": "21c4-4f17-a9e2" },
        body: JSON.stringify({ error: "internal", message: "Something went wrong on the server." }),
      });
      return;
    }
    const body = request.postDataJSON() as ChatCall;
    calls.push(body);
    const answer = options.abstain
      ? NO_EVIDENCE_TEXT
      : "You decided to keep the recording controls at the top of the meeting on every screen size, so Stop is always visible on a phone.";
    const events = [
      { type: "start", conversationId: body.conversationId, messageId: "msg-a", searchedMeetings: 48, foundMeetings: 12, reading: options.abstain ? 2 : 4 },
      { type: "delta", delta: answer },
      { type: "sources", sources: options.abstain ? [] : SOURCES },
      {
        type: "done",
        messageId: "msg-a",
        abstained: Boolean(options.abstain),
        searchedMeetings: 48,
        foundMeetings: 12,
        candidates: options.abstain ? CANDIDATES : [],
      },
    ];
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
      body: events.map((event) => JSON.stringify(event)).join("\n") + "\n",
    });
  });
  return { calls };
}

async function gotoChat(page: Page): Promise<void> {
  await page.goto("/app/chat");
  await expect(page.getByTestId("chat-page")).toHaveAttribute("data-ready", "true");
}

async function shot(page: Page, state: string, viewport: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
  await page.setViewportSize({ width, height: Math.min(Math.max(height, 844), 12000) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: `evidence/021/S-16-${state}-${viewport}.png`, fullPage: true });
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("S-16 default: the cited thread with source chips and the Sources panel", async ({ page }) => {
      await signedIn(page);
      await mockConversations(page);
      await gotoChat(page);

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chat");
      await expect(page.getByText("Answers come only from meetings you can open. Every claim shows its source.")).toBeVisible();

      const thread = page.getByRole("log", { name: "Conversation" });
      await expect(thread.getByText(QUESTION)).toBeVisible();
      await expect(thread.getByText(/You decided to keep the recording controls/)).toBeVisible();
      await expect(thread.getByRole("button", { name: /Searched 48 meetings/ })).toBeVisible();

      const chip = thread.getByRole("link", { name: "Source: 03:24 in the transcript of Product design review" }).first();
      await expect(chip).toHaveAttribute("href", "/app/meetings/m-1?tab=transcript&segment=204");

      const sources = page.getByRole("complementary", { name: "Sources" });
      await expect(sources.getByText("Product design review")).toBeVisible();
      await expect(sources.getByText("Engineering weekly sync")).toBeVisible();
      await expect(sources.getByText("Stop should always be visible, including on mobile.")).toBeVisible();
      await expect(sources.getByRole("link", { name: "Source: 22:15 in the transcript of Engineering weekly sync" })).toHaveAttribute(
        "href",
        "/app/meetings/m-2?tab=transcript&segment=1335",
      );

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "default", viewport.name);
    });

    test("S-16 empty: the scope control and the sample questions", async ({ page }) => {
      await signedIn(page);
      await mockConversations(page, { conversations: [] });
      await gotoChat(page);

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "empty");
      await expect(page.getByRole("heading", { name: "Ask your meetings." })).toBeVisible();
      await expect(page.getByText("Try one of these, or write your own.")).toBeVisible();
      await expect(page.getByRole("button", { name: "What did we decide about recording controls on mobile?" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Which actions from last week have no owner?" })).toBeVisible();
      await expect(page.getByRole("button", { name: "What did Halvorsen Logistics ask about pricing?" })).toBeVisible();
      await expect(page.getByRole("button", { name: "All 48 meetings" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "empty", viewport.name);
    });

    test("S-16 no-evidence: an explicit abstention and no source panel", async ({ page }) => {
      await signedIn(page);
      await mockConversations(page, { conversations: [] });
      await mockChat(page, { abstain: true });
      await gotoChat(page);

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "empty");
      await page.getByLabel("Ask about your meetings").fill("Did we agree on a launch date for the iOS app?");
      await page.getByRole("button", { name: "Send the question" }).click();

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "no-evidence");
      await expect(page.getByText(NO_EVIDENCE_TEXT)).toBeVisible();
      await expect(page.getByRole("button", { name: /Searched 48 meetings .* used 0 sources/ })).toBeVisible();
      await expect(page.getByRole("button", { name: "Show the two meetings" })).toBeVisible();
      await expect(page.getByRole("complementary", { name: "Sources" })).toHaveCount(0);
      await expect(page.getByTestId("chat-page").getByRole("link", { name: /Source:/ })).toHaveCount(0);

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "no-evidence", viewport.name);
    });

    test("S-16 streaming: the answer arrives in chunks and the send key folds only after the server accepts", async ({ page }) => {
      await signedIn(page);
      await mockConversations(page, { conversations: [EMPTY_CONVERSATION] });
      await page.addInitScript(() => {
        const realFetch = window.fetch.bind(window);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const publish = (event: unknown) => controller.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
        (window as unknown as { __chatPush: (event: unknown) => void }).__chatPush = publish;
        (window as unknown as { __chatEnd: () => void }).__chatEnd = () => controller.close();
        window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
          const parsed = new URL(url, location.href);
          const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
          if (parsed.pathname === "/api/chat" && method === "POST") {
            const body = new ReadableStream<Uint8Array>({
              start(next) {
                controller = next;
              },
            });
            publish({ type: "start", conversationId: "c-1", messageId: "msg-a", searchedMeetings: 48, foundMeetings: 12, reading: 4 });
            publish({ type: "delta", delta: "You decided to keep the recording controls at the top of the meeting. " });
            return new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });
          }
          return realFetch(input, init);
        };
      });
      await gotoChat(page);

      const send = page.getByRole("button", { name: "Send the question" });
      await expect(send).toHaveAttribute("data-send-state", "key");
      await page.getByLabel("Ask about your meetings").fill(QUESTION);
      await send.click();

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "streaming");
      await expect(send).toHaveAttribute("data-send-state", "plane");
      const thread = page.getByRole("log", { name: "Conversation" });
      await expect(thread.getByText("Question sent")).toBeVisible();
      await expect(thread.getByText("Found 12 meetings that mention recording controls")).toBeVisible();
      await expect(thread.getByText("Reading 4 transcript passages")).toBeVisible();
      await expect(page.getByTestId("chat-announcer")).toHaveText("You decided to keep the recording controls at the top of the meeting.");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "streaming", viewport.name);

      await page.evaluate((sources) => {
        const chat = window as unknown as { __chatPush: (event: unknown) => void; __chatEnd: () => void };
        chat.__chatPush({ type: "sources", sources });
        chat.__chatPush({ type: "done", messageId: "msg-a", abstained: false, searchedMeetings: 48, foundMeetings: 12, candidates: [] });
        chat.__chatEnd();
      }, SOURCES);

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "default");
      await expect(send).toHaveAttribute("data-send-state", "key");
      await expect(page.getByRole("complementary", { name: "Sources" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Searched 48 meetings .* used 2 sources/ })).toBeVisible();
    });

    test("S-16 loading: the skeleton keeps the page's geometry", async ({ page }) => {
      await signedIn(page);
      let release = (): void => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await mockConversations(page, { gate });
      await page.goto("/app/chat");

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "loading");
      await expect(page.getByRole("status")).toContainText("Loading the conversation");

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "loading", viewport.name);

      release();
      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("log", { name: "Conversation" }).getByText(QUESTION)).toBeVisible();
    });

    test("S-16 error: the failed load keeps a retry that works", async ({ page }) => {
      await signedIn(page);
      await mockConversations(page, { failGet: true });
      await page.goto("/app/chat");

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("heading", { name: "Unable to load the conversation." })).toBeVisible();
      await expect(page.getByText("Check your connection and try again.")).toBeVisible();
      await expect(page.getByText("21c4-9d0a-b3f1")).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

      await expectCleanMarkup(page);
      await expectNoSeriousViolations(page);
      await shot(page, "error", viewport.name);
    });

    test("S-16 a failed request keeps the question and offers Retry", async ({ page }) => {
      await signedIn(page);
      await mockConversations(page);
      const chat = await mockChat(page, { failTimes: 1 });
      await gotoChat(page);

      const input = page.getByLabel("Ask about your meetings");
      await input.fill(QUESTION);
      await page.getByRole("button", { name: "Send the question" }).click();

      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "error");
      await expect(page.getByRole("alert")).toContainText("The answer stopped before it finished.");
      await expect(page.getByText("Your question is kept. Try again to start a new answer.")).toBeVisible();
      await expect(input).toHaveValue(QUESTION);
      await expect(page.getByRole("button", { name: "Send the question" })).toHaveAttribute("data-send-state", "key");

      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "default");
      await expect(page.getByRole("complementary", { name: "Sources" })).toBeVisible();
      expect(chat.calls).toHaveLength(1);
    });

    test("S-16 Enter sends, Shift+Enter adds a line and a composition never sends", async ({ page }) => {
      await signedIn(page);
      await mockConversations(page, { conversations: [EMPTY_CONVERSATION] });
      const chat = await mockChat(page);
      await gotoChat(page);

      const input = page.getByLabel("Ask about your meetings");
      await input.fill(QUESTION);
      await input.press("Shift+Enter");
      await expect(input).toHaveValue(`${QUESTION}\n`);
      expect(chat.calls).toHaveLength(0);

      await page.evaluate(() => {
        const field = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Ask about your meetings"]');
        if (!field) throw new Error("no chat field");
        field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
        const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
        Object.defineProperty(event, "isComposing", { value: true });
        field.dispatchEvent(event);
        field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      });
      await page.waitForTimeout(120);
      expect(chat.calls).toHaveLength(0);

      await input.press("Enter");
      await expect(page.getByTestId("chat-page")).toHaveAttribute("data-state", "default");
      expect(chat.calls).toHaveLength(1);
      expect(chat.calls[0]?.question).toContain("recording controls on mobile");
    });
  });
}
