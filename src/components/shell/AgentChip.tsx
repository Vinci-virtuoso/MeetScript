"use client";

import * as React from "react";
import { AgentResponseSchema, type AgentDto } from "@/schemas/agent";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, loadSession } from "@/lib/auth-client";

type AgentState = "loading" | "missing" | AgentDto;

/** The sidebar's agent chip: the address and its state, from GET /api/agent. A user without an
 * agent gets the one link that sets it up. */
export function AgentChip() {
  const [agent, setAgent] = React.useState<AgentState>("loading");

  React.useEffect(() => {
    let alive = true;
    void (async () => {
      const session = await loadSession();
      if (!alive || session.status !== "signed-in") return;
      try {
        const response = await apiFetch("/api/agent");
        const parsed = AgentResponseSchema.parse(await response.json());
        if (alive) setAgent(parsed.agent);
      } catch {
        if (alive) setAgent("missing");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (agent === "loading") {
    return <Skeleton className="h-20 w-full rounded-[var(--radius-md)]" aria-hidden="true" />;
  }

  if (agent === "missing") {
    return (
      <a href="/app/agent" className="grid gap-1 rounded-[var(--radius-md)] border border-border bg-surface p-3 text-sm text-text no-underline">
        <b className="font-semibold">Your agent</b>
        <span className="text-text-muted">Set it up to start attending.</span>
      </a>
    );
  }

  const tone =
    agent.status === "ready"
      ? "bg-success-soft text-success"
      : agent.status === "suspended"
        ? "bg-danger-soft text-danger"
        : "bg-warning-soft text-warning";
  const label =
    agent.status === "ready"
      ? "Ready"
      : agent.status === "suspended"
        ? "Suspended"
        : agent.status === "setup_required" || agent.status === "setup-required"
          ? "Set up"
          : "Ready";
  return (
    <a href="/app/agent" className="grid gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-3 text-sm text-text no-underline">
      <span className="flex items-center justify-between gap-2">
        <b className="font-semibold">{agent.displayName}</b>
        <span className={`inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-caption font-medium ${tone}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
            <circle cx="12" cy="12" r="8.5" />
            <path d="m8.5 12.2 2.4 2.4 4.6-4.8" />
          </svg>
          {label}
        </span>
      </span>
      <span className="font-mono text-caption text-text-muted [overflow-wrap:anywhere]">{agent.addressStatus === "pending" ? "Your agent's address is being set up" : agent.address}</span>
    </a>
  );
}
