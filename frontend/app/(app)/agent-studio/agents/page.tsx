"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
<<<<<<< HEAD:app/(app)/agent-studio/agents/page.tsx
import { Bot, PhoneIncoming, PhoneOutgoing, Pencil, Trash2 } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/components/agent-studio/agent-studio-shell";
=======
import { useRouter } from "next/navigation";
import { Bot, PhoneIncoming, PhoneOutgoing, Pencil, Trash2, Loader2 } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, PurpleButton } from "@/components/agent-studio/agent-studio-shell";
>>>>>>> 4a3f44d2a73afcd5aea6536f8223c156dca01735:frontend/Intime-Voice-AI/app/(app)/agent-studio/agents/page.tsx
import { ToolbarSelect, ToolbarSearch } from "@/components/calls/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { AgentStatusDropdown, RegressionResultPill } from "@/components/agent-studio/badges";
import { listAgents, createAgent, deleteAgent as deleteAgentApi, updateAgentStatus, type AgentRecord, type AgentStatus } from "@/lib/api/agents";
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

export default function AgentsPage() {
  const t = useT();
  const router = useRouter();
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    setLoading(true);
    setError(null);
    listAgents({
      search: search || undefined,
      client: clientFilter !== "all" ? clientFilter : undefined,
      status: statusFilter !== "all" ? (statusFilter as AgentStatus) : undefined,
    })
      .then((res) => setAgents(res.agents))
      .catch(() => setError(t("agentStudio.agents.list.loadError", "Failed to load agents.")))
      .finally(() => setLoading(false));
  };

  useEffect(refresh, [clientFilter, statusFilter, search]);

  const filtered = useMemo(() => agents, [agents]);

  const deleteAgent = (agent: AgentRecord) => {
    setAgents((prev) => prev.filter((a) => a.id !== agent.id));
    deleteAgentApi(agent.id).catch(() => refresh());
  };

  const changeStatus = (agent: AgentRecord, status: AgentStatus) => {
    setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, status } : a)));
    updateAgentStatus(agent.id, status).catch(() => refresh());
  };

  // "Create Agent" opens the exact same builder page used for editing — no separate wizard
  // UI to keep in sync. We create a minimal draft immediately so there's an id to build against.
  const createNewAgent = async () => {
    setCreating(true);
    try {
      const agent = await createAgent({ name: "", client: "" });
      router.push(`/agent-studio/agents/${agent.id}`);
    } catch {
      setError(t("agentStudio.agents.list.createError", "Failed to create agent."));
      setCreating(false);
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
<<<<<<< HEAD:app/(app)/agent-studio/agents/page.tsx
          <BlueButton onClick={() => setNewAgentOpen(true)}>
            <Bot size={15} /> {t("agentStudio.agents.list.newAgent", "New Agent")}
          </BlueButton>
=======
          <PurpleButton onClick={createNewAgent} disabled={creating}>
            {creating ? <Loader2 size={15} className="animate-spin" /> : <Bot size={15} />}
            {t("agentStudio.agents.list.newAgent", "New Agent")}
          </PurpleButton>
>>>>>>> 4a3f44d2a73afcd5aea6536f8223c156dca01735:frontend/Intime-Voice-AI/app/(app)/agent-studio/agents/page.tsx
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("common.loading", "Loading…")}</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <p className="text-sm text-status-danger-text dark:text-status-danger">{error}</p>
          </div>
        ) : filtered.length === 0 ? (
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
                onStatusChange={(status) => changeStatus(a, status)}
              />
            ))}
          </div>
        )}
      </ContentRegion>
    </>
  );
}

function AgentCard({
  agent,
  onDelete,
  onStatusChange,
}: {
  agent: AgentRecord;
  onDelete: () => void;
  onStatusChange: (status: AgentStatus) => void;
}) {
  const t = useT();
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
              {agent.name || t("agentStudio.agents.list.card.untitled", "Untitled Agent")}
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
        <span>{fmtDate(agent.updatedAt)}</span>
      </div>
    </GlassCard>
  );
}
