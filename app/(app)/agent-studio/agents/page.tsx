"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bot, PhoneIncoming, PhoneOutgoing, Pencil, Trash2 } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { ToolbarSelect, ToolbarSearch } from "@/components/calls/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { AgentStatusDropdown, RegressionResultPill } from "@/components/agent-studio/badges";
import { NewAgentModal, AGENTS_STORAGE_KEY } from "@/components/agent-studio/new-agent-modal";
import { agents as mockAgents, type Agent, type AgentStatus } from "@/lib/agent-studio-data";
import { clients } from "@/lib/calls-data";
import { useT } from "@/lib/i18n/language-provider";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

function loadStoredAgents(): Agent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(AGENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as Agent[];
  } catch {
    return [];
  }
}

export default function AgentsPage() {
  const t = useT();
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [newAgentOpen, setNewAgentOpen] = useState(false);
  const [storedAgents, setStoredAgents] = useState<Agent[]>([]);
  const [hiddenMockIds, setHiddenMockIds] = useState<string[]>([]);
  const [mockStatusOverrides, setMockStatusOverrides] = useState<Record<string, AgentStatus>>({});

  useEffect(() => {
    setStoredAgents(loadStoredAgents());
  }, []);

  const allAgents = useMemo(
    () => [
      ...mockAgents
        .filter((a) => !hiddenMockIds.includes(a.id))
        .map((a) => (mockStatusOverrides[a.id] ? { ...a, status: mockStatusOverrides[a.id] } : a)),
      ...storedAgents,
    ],
    [storedAgents, hiddenMockIds, mockStatusOverrides]
  );

  const filtered = useMemo(() => {
    return allAgents.filter((a) => {
      if (clientFilter !== "all" && a.client !== clientFilter) return false;
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (search && !a.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [allAgents, clientFilter, statusFilter, search]);

  const deleteAgent = (agent: Agent) => {
    const isStored = storedAgents.some((a) => a.id === agent.id);
    if (isStored) {
      setStoredAgents((prev) => {
        const next = prev.filter((a) => a.id !== agent.id);
        window.localStorage.setItem(AGENTS_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    } else {
      setHiddenMockIds((prev) => [...prev, agent.id]);
    }
  };

  const updateAgentStatus = (agent: Agent, status: AgentStatus) => {
    const isStored = storedAgents.some((a) => a.id === agent.id);
    if (isStored) {
      setStoredAgents((prev) => {
        const next = prev.map((a) => (a.id === agent.id ? { ...a, status } : a));
        window.localStorage.setItem(AGENTS_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    } else {
      setMockStatusOverrides((prev) => ({ ...prev, [agent.id]: status }));
    }
  };

  return (
    <>
      <AgentStudioPageHeader title={t("agentStudio.agents.list.title", "Agents")} />

      <ToolbarRow>
        <ToolbarSelect
          value={clientFilter}
          onChange={setClientFilter}
          options={[{ label: t("agentStudio.agents.list.allClients", "All Clients"), value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <ToolbarSelect
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: t("agentStudio.agents.list.allStatuses", "All Statuses"), value: "all" },
            { label: t("agentStudio.agents.list.status.draft", "Draft"), value: "draft" },
            { label: t("agentStudio.agents.list.status.active", "Active"), value: "active" },
            { label: t("agentStudio.agents.list.status.paused", "Paused"), value: "paused" },
          ]}
        />
        <ToolbarSearch value={search} onChange={setSearch} placeholder={t("agentStudio.agents.list.searchPlaceholder", "Search by name…")} />
        <div className="ml-auto">
          <PurpleButton onClick={() => setNewAgentOpen(true)}>
            <Bot size={15} /> {t("agentStudio.agents.list.newAgent", "New Agent")}
          </PurpleButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Bot className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.agents.list.emptyState", "No agents match these filters.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((a) => (
              <AgentCard
                key={a.id}
                agent={a}
                onDelete={() => deleteAgent(a)}
                onStatusChange={(status) => updateAgentStatus(a, status)}
              />
            ))}
          </div>
        )}
      </ContentRegion>

      <NewAgentModal
        open={newAgentOpen}
        onClose={() => setNewAgentOpen(false)}
        onCreated={(agent) => setStoredAgents((prev) => [...prev, agent])}
      />
    </>
  );
}

function AgentCard({
  agent,
  onDelete,
  onStatusChange,
}: {
  agent: Agent;
  onDelete: () => void;
  onStatusChange: (status: AgentStatus) => void;
}) {
  const t = useT();
  const createdIso = agent.createdAt ?? agent.lastEditedAt;
  const TypeIcon = agent.type === "inbound" ? PhoneIncoming : PhoneOutgoing;

  return (
    <GlassCard className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-purple-50 dark:bg-accent-purple-500/10">
            <TypeIcon size={18} className="text-accent-purple-600 dark:text-accent-purple-300" />
          </div>
          <div className="min-w-0">
            <Link
              href={`/agent-studio/agents/${agent.id}`}
              className="block truncate font-display text-base font-bold text-ink hover:text-accent-purple-600 dark:text-ink-dark dark:hover:text-accent-purple-300"
            >
              {agent.name}
            </Link>
            <p className="truncate text-xs text-ink-muted dark:text-ink-dark-muted">
              {agent.client} · {agent.industry ?? t("agentStudio.agents.list.card.noIndustry", "No industry set")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Link
            href={`/agent-studio/agents/${agent.id}`}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
            aria-label={t("agentStudio.agents.list.rowActions.edit", "Edit agent")}
            title={t("agentStudio.agents.list.rowActions.edit", "Edit agent")}
          >
            <Pencil size={15} />
          </Link>
          <button
            onClick={onDelete}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/15 dark:hover:text-status-danger"
            aria-label={t("agentStudio.agents.list.rowActions.delete", "Delete agent")}
            title={t("agentStudio.agents.list.rowActions.delete", "Delete agent")}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <AgentStatusDropdown status={agent.status} onChange={onStatusChange} />
        <RegressionResultPill result={agent.latestRegressionResult} />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {agent.languages && agent.languages.length > 0 ? (
          agent.languages.map((lang) => (
            <span key={lang} className="rounded-full bg-ink/5 px-2.5 py-1 text-[11px] text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
              {lang}
            </span>
          ))
        ) : (
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.agents.list.card.noLanguages", "No languages set")}
          </span>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-ink/10 pt-3 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
        <span>
          {t("agentStudio.agents.list.columns.liveVersion", "Live Version")}{" "}
          <span className="font-mono text-ink dark:text-ink-dark">{agent.currentPublishedVersion ?? "—"}</span>
        </span>
        <span>{fmtDate(createdIso)}</span>
      </div>
    </GlassCard>
  );
}
