"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bot, PhoneIncoming, PhoneOutgoing, MoreVertical } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { ToolbarSelect, ToolbarSearch } from "@/components/calls/form-controls";
import { AgentStatusPill, RegressionResultPill } from "@/components/agent-studio/badges";
import { agents, type Agent } from "@/lib/agent-studio-data";
import { clients } from "@/lib/calls-data";
import { cn } from "@/lib/utils";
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
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    return agents.filter((a) => {
      if (clientFilter !== "all" && a.client !== clientFilter) return false;
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (search && !a.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [clientFilter, statusFilter, search]);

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
          <PurpleButton>
            <Bot size={15} /> {t("agentStudio.agents.list.newAgent", "New Agent")}
          </PurpleButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b border-ink/10 bg-ink/[0.03] text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-dark-muted">
                <th className="w-[22%] px-4 py-3">{t("agentStudio.agents.list.columns.name", "Name")}</th>
                <th className="w-[13%] px-4 py-3">{t("agentStudio.agents.list.columns.client", "Client")}</th>
                <th className="w-[10%] px-4 py-3">{t("agentStudio.agents.list.columns.type", "Type")}</th>
                <th className="w-[11%] px-4 py-3">{t("agentStudio.agents.list.columns.status", "Status")}</th>
                <th className="w-[11%] px-4 py-3">{t("agentStudio.agents.list.columns.liveVersion", "Live Version")}</th>
                <th className="w-[14%] px-4 py-3">{t("agentStudio.agents.list.columns.lastRegression", "Last Regression")}</th>
                <th className="w-[14%] px-4 py-3">{t("agentStudio.agents.list.columns.lastEdited", "Last Edited")}</th>
                <th className="w-[5%] px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <AgentRow key={a.id} agent={a} />
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                    {t("agentStudio.agents.list.emptyState", "No agents match these filters.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </ContentRegion>
    </>
  );
}

function AgentRow({ agent }: { agent: Agent }) {
  const TypeIcon = agent.type === "inbound" ? PhoneIncoming : PhoneOutgoing;
  return (
    <tr className="border-b border-ink/10 transition-colors hover:bg-accent-purple-50/40 dark:border-white/10 dark:hover:bg-accent-purple-500/[0.06]">
      <td className="truncate px-4 py-3">
        <Link href={`/agent-studio/agents/${agent.id}`} className="font-medium text-ink hover:text-accent-purple-600 dark:text-ink-dark dark:hover:text-accent-purple-300">
          {agent.name}
        </Link>
      </td>
      <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{agent.client}</td>
      <td className="px-4 py-3">
        <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-ink-dark-muted">
          <TypeIcon size={13} />
          {agent.type}
        </span>
      </td>
      <td className="px-4 py-3">
        <AgentStatusPill status={agent.status} />
      </td>
      <td className="px-4 py-3 font-mono text-xs text-ink dark:text-ink-dark">
        {agent.currentPublishedVersion ?? "—"}
      </td>
      <td className="px-4 py-3">
        <RegressionResultPill result={agent.latestRegressionResult} />
      </td>
      <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{fmtDate(agent.lastEditedAt)}</td>
      <td className="px-4 py-3 text-right">
        <RowMenu agent={agent} />
      </td>
    </tr>
  );
}

function RowMenu({ agent }: { agent: Agent }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
        aria-label={t("agentStudio.agents.list.rowActions", "Row actions")}
      >
        <MoreVertical size={15} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-xl border border-ink/10 bg-white py-1 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
            <Link
              href={`/agent-studio/agents/${agent.id}`}
              className={cn("block px-3 py-2 text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5")}
            >
              {t("agentStudio.agents.list.rowMenu.open", "Open")}
            </Link>
            <button className="block w-full px-3 py-2 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5">
              {t("agentStudio.agents.list.rowMenu.duplicate", "Duplicate")}
            </button>
            <button className="block w-full px-3 py-2 text-left text-sm text-status-danger-text hover:bg-status-danger-bg dark:text-status-danger dark:hover:bg-status-danger/10">
              {t("agentStudio.agents.list.rowMenu.archive", "Archive")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
