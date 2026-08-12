"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AgentStudioPageHeader } from "@/components/agent-studio/agent-studio-shell";
import { AgentBuilder } from "@/components/agent-studio/agent-builder/agent-builder";
import { agents as mockAgents, type Agent, type AgentStatus } from "@/lib/agent-studio-data";
import { AGENTS_STORAGE_KEY } from "@/components/agent-studio/new-agent-modal";
import { useT } from "@/lib/i18n/language-provider";

function loadStoredAgent(id: string): Agent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AGENTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return (parsed as Agent[]).find((a) => a.id === id) ?? null;
  } catch {
    return null;
  }
}

export default function AgentBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const [agent, setAgent] = useState<Agent | null | undefined>(undefined);

  useEffect(() => {
    const fromMock = mockAgents.find((a) => a.id === id);
    setAgent(fromMock ?? loadStoredAgent(id));
  }, [id]);

  const updateStatus = (status: AgentStatus) => {
    setAgent((prev) => {
      if (!prev) return prev;
      const next = { ...prev, status };
      // Persist for locally-created agents; the seeded mock agents have no backing store to write to.
      try {
        const raw = window.localStorage.getItem(AGENTS_STORAGE_KEY);
        const stored = raw ? (JSON.parse(raw) as Agent[]) : [];
        if (Array.isArray(stored) && stored.some((a) => a.id === next.id)) {
          const updated = stored.map((a) => (a.id === next.id ? next : a));
          window.localStorage.setItem(AGENTS_STORAGE_KEY, JSON.stringify(updated));
        }
      } catch {
        // ignore malformed storage
      }
      return next;
    });
  };

  if (agent === undefined) return null;

  if (agent === null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-display text-lg font-bold text-ink dark:text-ink-dark">
          {t("agentStudio.builder.notFound.title", "Agent not found")}
        </p>
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.builder.notFound.subtitle", "This agent doesn't exist or may have been deleted.")}
        </p>
        <Link
          href="/agent-studio/agents"
          className="mt-2 flex items-center gap-1.5 text-sm font-medium text-accent-purple-600 hover:underline dark:text-accent-purple-400"
        >
          <ArrowLeft size={14} /> {t("agentStudio.builder.notFound.backLink", "Back to Agents")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AgentStudioPageHeader title={agent.name} subtitle={`Agent Studio · ${agent.client}`} />
      <AgentBuilder agent={agent} onStatusChange={updateStatus} />
    </div>
  );
}
