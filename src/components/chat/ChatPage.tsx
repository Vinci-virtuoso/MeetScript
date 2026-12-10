"use client";

import * as React from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Message, SourceCard } from "@/components/chat/Message";
import { Trace } from "@/components/chat/Trace";
import {
  ChatRequestSchema,
  ChatStreamEventSchema,
  ConversationResponseSchema,
  ConversationsResponseSchema,
  type ChatMessage,
  type ChatSource,
  type ChatStreamEvent,
  type Conversation,
} from "@/schemas/chat";
import { ApiClientError, apiFetch, loadSession, signInUrl } from "@/lib/auth-client";

const SUGGESTIONS = [
  "What did we decide about recording controls on mobile?",
  "Which actions from last week have no owner?",
  "What did Halvorsen Logistics ask about pricing?",
];

type LoadView = { kind: "loading" } | { kind: "error"; message: string; requestId: string | null } | { kind: "ready" };
type Phase = "idle" | "sending" | "streaming" | "failed";

interface StreamMeta {
  searchedMeetings: number;
  foundMeetings: number;
  reading: number;
}

interface SendError {
  message: string;
  requestId: string | null;
  question: string;
}

function messageFor(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return "Check your connection and try again.";
}

function requestIdFor(error: unknown): string | null {
  return error instanceof ApiClientError ? error.requestId : null;
}

function completedSentence(text: string): string {
  const matches = text.match(/[^.!?]+[.!?]+/g);
  return matches?.at(-1)?.trim() ?? "";
}

function questionBefore(messages: ChatMessage[], index: number): string {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const message = messages[cursor];
    if (message?.role === "user") return message.body;
  }
  return "";
}

function uniqueMeetings(sources: ChatSource[]): number {
  return new Set(sources.map((source) => source.meetingId)).size;
}

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={cn("size-5 shrink-0", className)} aria-hidden="true">
      {shape}
    </svg>
  );
}

const ICONS = {
  chat: <><path d="M5 18.5V6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H9z" /><path d="M9 9h6M9 12h4" /></>,
  retry: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 17h.01" /></>,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" />,
  key: <><path d="M20 6v5.5a3 3 0 0 1-3 3H7" /><path d="m10 12-3 2.5 3 2.5" /></>,
  plane: <><path d="M20 4 3.5 10.5l6.5 2.5 2.5 6.5z" /><path d="m10 13 4.5-4.5" /></>,
} as const;

function Header() {
  return (
    <header className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-2">
          <h1 className="font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title">Chat</h1>
          <p className="max-w-[62ch] text-base leading-relaxed text-text-muted">Answers come only from meetings you can open. Every claim shows its source.</p>
        </div>
      </div>
    </header>
  );
}

function LoadingState() {
  return (
    <div className="grid gap-6">
      <p role="status" className="inline-flex items-center gap-2 text-sm text-text-muted">
        <span className="size-4 rounded-full border-2 border-current border-e-transparent" aria-hidden="true" />
        Loading the conversation...
      </p>
      <div className="chat grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_320px]" aria-hidden="true">
        <div className="grid content-start gap-6">
          <Skeleton className="h-10 w-3/5 rounded-[var(--radius-lg)]" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    </div>
  );
}

function LoadError({ message, requestId, onRetry }: { message: string; requestId: string | null; onRetry: () => void }) {
  return (
    <div className="grid justify-items-start gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-xs md:p-8">
      <div className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-danger-soft text-danger">
        <Icon shape={ICONS.alert} className="size-7" />
      </div>
      <h2 className="font-heading text-h2 font-normal leading-heading text-text">Unable to load the conversation.</h2>
      <p className="max-w-[48ch] text-text-muted">Check your connection and try again.</p>
      {requestId && <p className="font-mono text-meta text-text-muted">{requestId}</p>}
      <Button type="button" variant="outline" className="rounded-full px-5" onClick={onRetry}>
        <Icon shape={ICONS.retry} />
        Try again
      </Button>
    </div>
  );
}

function EmptyThread({ onAsk }: { onAsk: (question: string) => void }) {
  return (
    <div className="grid content-start gap-4">
      <h2 className="font-heading text-h2 font-normal leading-heading text-text">Ask your meetings.</h2>
      <p className="text-text-muted">Try one of these, or write your own.</p>
      <div className="grid gap-2" aria-label="Sample questions">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            data-suggestion={suggestion}
            onClick={() => onAsk(suggestion)}
            className="flex min-h-11 w-full items-center gap-2 rounded-full border border-border-control px-4 py-2 text-left text-sm font-semibold text-text transition-colors hover:bg-surface-subtle"
          >
            <Icon shape={ICONS.chat} />
            <span>{suggestion}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  streaming,
  sendState,
  scope,
  scopeItems,
  onScopeChange,
  busy,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  streaming: boolean;
  sendState: "key" | "plane";
  scope: string;
  scopeItems: Array<{ value: string; label: string }>;
  onScopeChange: (value: string) => void;
  busy: boolean;
}) {
  const composing = React.useRef(false);
  return (
    <form
      className="sticky bottom-[calc(var(--size-dock)+var(--space-6))] grid max-w-[760px] gap-2 rounded-[var(--radius-lg)] border border-border-control bg-surface-raised p-2 shadow-md min-[768px]:bottom-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      noValidate
    >
      <label className="sr-only" htmlFor="chat-question">
        Ask about your meetings
      </label>
      <Textarea
        id="chat-question"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Ask about decisions, actions or who said what"
        maxLength={1000}
        rows={2}
        className="min-h-[52px] resize-none border-0 bg-transparent px-3 py-2 focus-visible:outline-0"
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (composing.current || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSubmit();
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="scope">
          <Select value={scope} items={scopeItems} onValueChange={onScopeChange} className="w-auto" />
        </div>
        <div className="flex items-center gap-2">
          {streaming && (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-control px-3 text-sm font-semibold text-text transition-colors hover:bg-surface-subtle min-[768px]:min-h-9"
            >
              <Icon shape={ICONS.stop} />
              Stop the answer
            </button>
          )}
          <button
            type="submit"
            data-testid="chat-send"
            data-send-state={sendState}
            aria-label="Send the question"
            aria-busy={busy ? "true" : undefined}
            className={cn(
              "relative inline-grid size-11 place-items-center rounded-full bg-action text-action-text transition-transform",
              streaming && "sr-only",
              busy && "opacity-70",
            )}
          >
            <span className="relative grid size-5 place-items-center">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={cn("size-5 transition-all duration-300", sendState === "plane" && "-translate-y-6 translate-x-6 rotate-45 opacity-0")}
                aria-hidden="true"
              >
                {ICONS.key}
              </svg>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={cn("absolute size-5 transition-all duration-300", sendState === "plane" ? "translate-x-0 translate-y-0 opacity-100" : "translate-x-2 translate-y-2 opacity-0")}
                aria-hidden="true"
              >
                {ICONS.plane}
              </svg>
            </span>
          </button>
        </div>
      </div>
    </form>
  );
}

function ChatPage() {
  const [view, setView] = React.useState<LoadView>({ kind: "loading" });
  const [ready, setReady] = React.useState(false);
  const [conversation, setConversation] = React.useState<Conversation | null>(null);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [meetingCount, setMeetingCount] = React.useState(0);
  const [workspaceName, setWorkspaceName] = React.useState<string | null>(null);
  const [scope, setScope] = React.useState("all");
  const [input, setInput] = React.useState("");
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [sendState, setSendState] = React.useState<"key" | "plane">("key");
  const [streamMeta, setStreamMeta] = React.useState<StreamMeta | null>(null);
  const [streamingId, setStreamingId] = React.useState<string | null>(null);
  const [streamQuestion, setStreamQuestion] = React.useState("");
  const [sendError, setSendError] = React.useState<SendError | null>(null);
  const [announcer, setAnnouncer] = React.useState("");
  const readerRef = React.useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const stoppedRef = React.useRef(false);

  const load = React.useCallback(async () => {
    setView({ kind: "loading" });
    const session = await loadSession();
    if (session.status === "signed-out") {
      location.replace(signInUrl("/app/chat"));
      return;
    }
    try {
      const response = await apiFetch("/api/chat/conversations");
      const parsed = ConversationsResponseSchema.parse(await response.json());
      const first = parsed.conversations[0] ?? null;
      setMeetingCount(parsed.meetingCount);
      setWorkspaceName(parsed.workspaceName);
      setConversation(first);
      setMessages(first?.messages ?? []);
      setScope(first?.scope ?? "all");
      setView({ kind: "ready" });
    } catch (error) {
      setView({ kind: "error", message: messageFor(error), requestId: requestIdFor(error) });
    } finally {
      setReady(true);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const updateAssistant = React.useCallback((id: string, patch: Partial<ChatMessage>) => {
    setMessages((current) => current.map((message) => (message.id === id ? { ...message, ...patch } : message)));
  }, []);

  const consume = React.useCallback(
    async (response: Response, assistantId: string) => {
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The answer stream is empty.");
      readerRef.current = reader;
      stoppedRef.current = false;
      const decoder = new TextDecoder();
      let buffer = "";
      let answer = "";

      const handle = (event: ChatStreamEvent): void => {
        if (event.type === "start") {
          setStreamMeta({ searchedMeetings: event.searchedMeetings, foundMeetings: event.foundMeetings, reading: event.reading });
        } else if (event.type === "delta") {
          answer += event.delta;
          updateAssistant(assistantId, { body: answer });
          const sentence = completedSentence(answer);
          if (sentence) setAnnouncer(sentence);
        } else if (event.type === "sources") {
          updateAssistant(assistantId, { sources: event.sources });
        } else if (event.type === "done") {
          updateAssistant(assistantId, { abstained: event.abstained, candidates: event.candidates });
          setStreamMeta((current) => ({
            searchedMeetings: event.searchedMeetings,
            foundMeetings: event.foundMeetings,
            reading: current?.reading ?? 0,
          }));
        }
      };

      const parseLine = (raw: string): void => {
        if (!raw.trim()) return;
        const parsed = ChatStreamEventSchema.safeParse(JSON.parse(raw));
        if (parsed.success) handle(parsed.data);
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let index = buffer.indexOf("\n");
          while (index >= 0) {
            parseLine(buffer.slice(0, index));
            buffer = buffer.slice(index + 1);
            index = buffer.indexOf("\n");
          }
        }
        buffer += decoder.decode();
        parseLine(buffer);
      } finally {
        readerRef.current = null;
      }

      if (stoppedRef.current) {
        setStreamMeta((current) => current ?? { searchedMeetings: 0, foundMeetings: 0, reading: 0 });
      }
    },
    [updateAssistant],
  );

  const send = React.useCallback(
    async (override?: string, options: { appendUser?: boolean } = {}) => {
      const question = (override ?? input).trim();
      if (!question || phase === "sending" || phase === "streaming") return;
      if (question.length < 3) {
        setSendError({ message: "Ask a question with at least 3 characters.", requestId: null, question });
        return;
      }
      const appendUser = options.appendUser !== false;
      const createdAt = Date.now();
      if (appendUser) {
        const optimistic: ChatMessage = {
          id: `user-${createdAt}`,
          role: "user",
          body: question,
          abstained: false,
          sources: [],
          candidates: [],
          createdAt,
        };
        setMessages((current) => [...current, optimistic]);
      }
      setInput(question);
      setPhase("sending");
      setSendError(null);
      setStreamQuestion(question);
      setStreamMeta(null);
      setStreamingId(null);
      setSendState("key");
      setAnnouncer("");

      try {
        let target = conversation;
        if (!target) {
          const created = await apiFetch("/api/chat/conversations", { method: "POST", body: JSON.stringify({ scope }) });
          target = ConversationResponseSchema.parse(await created.json()).conversation;
          setConversation(target);
        }

        ChatRequestSchema.parse({ conversationId: target.id, question });
        const response = await apiFetch("/api/chat", {
          method: "POST",
          body: JSON.stringify({ conversationId: target.id, question }),
        });
        setSendState("plane");
        setPhase("streaming");
        setInput("");
        const assistantId = `assistant-${createdAt}`;
        const assistant: ChatMessage = {
          id: assistantId,
          role: "assistant",
          body: "",
          abstained: false,
          sources: [],
          candidates: [],
          createdAt,
        };
        setMessages((current) => [...current, assistant]);
        setStreamingId(assistantId);
        await consume(response, assistantId);
        setPhase("idle");
        setStreamingId(null);
        setSendState("key");
      } catch (error) {
        setPhase("failed");
        setSendState("key");
        setStreamingId(null);
        setSendError({ message: messageFor(error), requestId: requestIdFor(error), question });
      }
    },
    [consume, conversation, input, phase, scope],
  );

  function stop(): void {
    stoppedRef.current = true;
    void readerRef.current?.cancel().catch(() => undefined);
  }

  function retry(): void {
    if (!sendError) return;
    void send(sendError.question, { appendUser: false });
  }

  const scopeItems = [
    { value: "all", label: `All ${meetingCount} meetings` },
    { value: "workspace", label: workspaceName ?? "This workspace" },
  ];

  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
  const sourceMessages = [...messages].reverse().find((message) => message.role === "assistant" && message.sources.length > 0);
  const sources = sourceMessages?.sources ?? [];

  let stateName: string;
  if (view.kind === "loading") stateName = "loading";
  else if (view.kind === "error") stateName = "error";
  else if (phase === "streaming") stateName = "streaming";
  else if (phase === "failed") stateName = "error";
  else if (messages.length === 0) stateName = "empty";
  else if (lastAssistant?.abstained) stateName = "no-evidence";
  else stateName = "default";

  return (
    <div data-testid="chat-page" data-state={stateName} data-ready={ready ? "true" : undefined} className="grid gap-6">
      <Header />

      {view.kind === "loading" && <LoadingState />}

      {view.kind === "error" && <LoadError message={view.message} requestId={view.requestId} onRetry={() => void load()} />}

      {view.kind === "ready" && (
        <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_320px]">
          <div role="log" aria-label="Conversation" aria-live="off" className="grid content-start gap-6">
            {messages.length === 0 && phase === "idle" && <EmptyThread onAsk={(question) => void send(question)} />}

            {messages.map((message, index) => {
              if (message.role === "user") return <Message key={message.id} message={message} />;
              const isStreaming = streamingId === message.id && phase === "streaming";
              const used = message.sources.length;
              return (
                <div key={message.id} className="grid max-w-[72ch] gap-2">
                  <Trace
                    state={isStreaming ? "running" : phase === "failed" && index === messages.length - 1 ? "error" : "done"}
                    question={isStreaming ? streamQuestion : questionBefore(messages, index)}
                    searchedMeetings={isStreaming ? streamMeta?.searchedMeetings ?? meetingCount : meetingCount}
                    foundMeetings={isStreaming ? streamMeta?.foundMeetings ?? uniqueMeetings(message.sources) : uniqueMeetings(message.sources)}
                    reading={isStreaming ? streamMeta?.reading ?? used : used}
                    used={used}
                  />
                  <Message message={message} streaming={isStreaming} />
                </div>
              );
            })}

            {phase === "failed" && sendError && (
              <div className="grid max-w-[72ch] gap-3">
                <Trace state="error" question={sendError.question} searchedMeetings={meetingCount} foundMeetings={streamMeta?.foundMeetings ?? 0} reading={streamMeta?.reading ?? 0} used={0} />
                <div role="alert" className="grid gap-2 rounded-[var(--radius-md)] bg-danger-soft p-4 text-danger">
                  <p className="font-semibold">The answer stopped before it finished.</p>
                  <p className="text-sm">Your question is kept. Try again to start a new answer.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" className="rounded-full bg-surface-raised px-4 text-text" onClick={retry}>
                      <Icon shape={ICONS.retry} />
                      Try again
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {sources.length > 0 && (
            <aside aria-label="Sources" className="grid content-start gap-4">
              <p className="text-sm font-medium">Sources</p>
              <ul className="grid gap-2">
                {sources.map((source) => (
                  <SourceCard key={`${source.meetingId}-${source.segmentId}`} source={source} />
                ))}
              </ul>
            </aside>
          )}

          <div className="min-[1200px]:col-start-1">
            <Composer
              value={input}
              onChange={setInput}
              onSubmit={() => void send()}
              onStop={stop}
              streaming={phase === "streaming"}
              sendState={sendState}
              scope={scope}
              scopeItems={scopeItems}
              onScopeChange={(next) => {
                setScope(next);
                setConversation(null);
                setMessages([]);
                setPhase("idle");
              }}
              busy={phase === "sending"}
            />
          </div>
        </div>
      )}

      {announcer && (
        <p data-testid="chat-announcer" role="status" className="sr-only">
          {announcer}
        </p>
      )}
    </div>
  );
}

export { ChatPage };
