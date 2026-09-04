"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AgentStudioPageHeader } from "@/features/agent-studio/components/agent-studio-shell";
import { AgentBuilder } from "@/features/agent-studio/components/agent-builder/agent-builder";
import { getAgent, updateAgentStatus, type AgentRecord, type AgentStatus } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

export default function AgentBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const [agent, setAgent] = useState<AgentRecord | null | undefined>(undefined);

  useEffect(() => {
    setAgent(undefined);
    getAgent(id)
      .then(setAgent)
      .catch(() => setAgent(null));
  }, [id]);

  const updateStatus = (status: AgentStatus) => {
    setAgent((prev) => (prev ? { ...prev, status } : prev));
    updateAgentStatus(id, status).catch(() => {
      // Revert on failure by re-fetching the authoritative state.
      getAgent(id).then(setAgent).catch(() => {});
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
      <AgentStudioPageHeader
        title={agent.name}
        subtitle={agent.client ? `Agent Studio · ${agent.client}` : "Agent Studio"}
      />
      <AgentBuilder agent={agent} onStatusChange={updateStatus} />
    </div>
  );
}
