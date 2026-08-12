"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bot, Pencil, Trash2 } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { ToolbarSelect, ToolbarSearch } from "@/components/calls/form-controls";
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
        <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b border-ink/10 bg-ink/[0.03] text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-dark-muted">
                <th className="w-[18%] px-4 py-3">{t("agentStudio.agents.list.columns.name", "Name")}</th>
                <th className="w-[11%] px-4 py-3">{t("agentStudio.agents.list.columns.client", "Client")}</th>
                <th className="w-[12%] px-4 py-3">{t("agentStudio.agents.list.columns.industry", "Industry")}</th>
                <th className="w-[13%] px-4 py-3">{t("agentStudio.agents.list.columns.languages", "Languages")}</th>
                <th className="w-[10%] px-4 py-3">{t("agentStudio.agents.list.columns.status", "Status")}</th>
                <th className="w-[10%] px-4 py-3">{t("agentStudio.agents.list.columns.liveVersion", "Live Version")}</th>
                <th className="w-[13%] px-4 py-3">{t("agentStudio.agents.list.columns.lastRegression", "Last Regression")}</th>
                <th className="w-[8%] px-4 py-3">{t("agentStudio.agents.list.columns.created", "Created")}</th>
                <th className="w-[5%] px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <AgentRow
                  key={a.id}
                  agent={a}
                  onDelete={() => deleteAgent(a)}
                  onStatusChange={(status) => updateAgentStatus(a, status)}
                />
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                    {t("agentStudio.agents.list.emptyState", "No agents match these filters.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </ContentRegion>

      <NewAgentModal
        open={newAgentOpen}
        onClose={() => setNewAgentOpen(false)}
        onCreated={(agent) => setStoredAgents((prev) => [...prev, agent])}
      />
    </>
  );
}

function AgentRow({
  agent,
  onDelete,
  onStatusChange,
}: {
  agent: Agent;
  onDelete: () => void;
  onStatusChange: (status: AgentStatus) => void;
}) {
  const createdIso = agent.createdAt ?? agent.lastEditedAt;
  return (
    <tr className="border-b border-ink/10 transition-colors hover:bg-accent-purple-50/40 dark:border-white/10 dark:hover:bg-accent-purple-500/[0.06]">
      <td className="truncate px-4 py-3">
        <Link href={`/agent-studio/agents/${agent.id}`} className="font-medium text-ink hover:text-accent-purple-600 dark:text-ink-dark dark:hover:text-accent-purple-300">
          {agent.name}
        </Link>
      </td>
      <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{agent.client}</td>
      <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{agent.industry ?? "—"}</td>
      <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">
        {agent.languages && agent.languages.length > 0 ? agent.languages.join(", ") : "—"}
      </td>
      <td className="px-4 py-3">
        <AgentStatusDropdown status={agent.status} onChange={onStatusChange} />
      </td>
      <td className="px-4 py-3 font-mono text-xs text-ink dark:text-ink-dark">
        {agent.currentPublishedVersion ?? "—"}
      </td>
      <td className="px-4 py-3">
        <RegressionResultPill result={agent.latestRegressionResult} />
      </td>
      <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{fmtDate(createdIso)}</td>
      <td className="px-4 py-3">
        <RowActions agent={agent} onDelete={onDelete} />
      </td>
    </tr>
  );
}

function RowActions({ agent, onDelete }: { agent: Agent; onDelete: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center justify-end gap-1">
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
  );
}
