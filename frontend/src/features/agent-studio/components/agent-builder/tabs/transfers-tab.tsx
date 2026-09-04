"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight, Plus, PhoneForwarded, Pencil, Trash2 } from "lucide-react";
import { SectionHeading, TabPanel } from "./shared";
import { AddAgentTransferModal } from "./add-agent-transfer-modal";
import { AddCallTransferModal } from "./add-call-transfer-modal";
import { listAgents, type AgentRecord, type AgentTransfer, type CallTransfer } from "@/features/agent-studio/api/agents";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

type Mode = "agent" | "phone";

export function TransfersTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("agent");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [agentNames, setAgentNames] = useState<Record<string, string>>({});

  const agentTransfers = agent.agentTransfers ?? [];
  const callTransfers = agent.callTransfers ?? [];

  // Transfers store a target agent id; the list needs to show a name.
  useEffect(() => {
    if (agentTransfers.length === 0) return;
    listAgents({ pageSize: 100 })
      .then((res) => setAgentNames(Object.fromEntries(res.agents.map((a) => [a.id, a.name]))))
      .catch(() => setAgentNames({}));
  }, [agentTransfers.length]);

  function openNew() {
    setEditingIndex(null);
    setModalOpen(true);
  }

  function openEdit(index: number) {
    setEditingIndex(index);
    setModalOpen(true);
  }

  function saveAgentTransfer(transfer: AgentTransfer) {
    const next =
      editingIndex === null
        ? [...agentTransfers, transfer]
        : agentTransfers.map((tr, i) => (i === editingIndex ? transfer : tr));
    onChange({ agentTransfers: next });
    setModalOpen(false);
  }

  function saveCallTransfer(transfer: CallTransfer) {
    const next =
      editingIndex === null
        ? [...callTransfers, transfer]
        : callTransfers.map((tr, i) => (i === editingIndex ? transfer : tr));
    onChange({ callTransfers: next });
    setModalOpen(false);
  }

  const isAgentMode = mode === "agent";
  const items = isAgentMode ? agentTransfers : callTransfers;

  return (
    <TabPanel>
      <div className="flex w-fit items-center gap-1 rounded-xl bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
        {(
          [
            { key: "agent" as const, label: t("agentStudio.builder.tabs.transfers.toAgent", "To Agent") },
            { key: "phone" as const, label: t("agentStudio.builder.tabs.transfers.toPhone", "To Phone / Human") },
          ]
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setMode(tab.key)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              mode === tab.key
                ? "bg-accent-purple-500 text-white"
                : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <SectionHeading
        icon={isAgentMode ? ArrowLeftRight : PhoneForwarded}
        action={
          <button
            onClick={openNew}
            className="flex items-center gap-1.5 rounded-lg bg-accent-teal-50 px-3 py-1.5 text-xs font-medium text-accent-teal-700 hover:brightness-95 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
          >
            <Plus size={13} /> {t("agentStudio.builder.tabs.transfers.addTransfer", "Add Transfer")}
          </button>
        }
      >
        {isAgentMode
          ? t("agentStudio.builder.tabs.transfers.agentTransfers", "Agent Transfers")
          : t("agentStudio.builder.tabs.transfers.callTransfers", "Call Transfers")}
      </SectionHeading>

      <p className="-mt-2 text-xs text-ink-muted dark:text-ink-dark-muted">
        {isAgentMode
          ? t(
              "agentStudio.builder.tabs.transfers.agentTransfersHint",
              "Configure which agents this agent can transfer conversations to"
            )
          : t(
              "agentStudio.builder.tabs.transfers.callTransfersHint",
              "Configure how this agent hands live calls off to a human"
            )}
      </p>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl bg-base px-6 py-12 text-center shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          {isAgentMode ? (
            <ArrowLeftRight className="text-ink-muted dark:text-ink-dark-muted" size={26} />
          ) : (
            <PhoneForwarded className="text-ink-muted dark:text-ink-dark-muted" size={26} />
          )}
          <p className="max-w-sm text-sm text-ink-muted dark:text-ink-dark-muted">
            {isAgentMode
              ? t(
                  "agentStudio.builder.tabs.transfers.agentEmpty",
                  "No transfers configured. Add a transfer to allow this agent to hand off conversations to other agents."
                )
              : t(
                  "agentStudio.builder.tabs.transfers.callEmpty",
                  "No call transfers configured. Add one to let this agent escalate a live call to a human."
                )}
          </p>
          <button
            onClick={openNew}
            className="flex items-center gap-1.5 rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-95"
          >
            <Plus size={14} /> {t("agentStudio.builder.tabs.transfers.addFirst", "Add First Transfer")}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {isAgentMode
            ? agentTransfers.map((transfer, index) => (
                <TransferRow
                  key={index}
                  title={transfer.toolName || t("agentStudio.builder.tabs.transfers.untitled", "Untitled transfer")}
                  subtitle={`→ ${agentNames[transfer.targetAgentId] ?? t("agentStudio.builder.tabs.transfers.unknownAgent", "Unknown agent")}`}
                  description={transfer.description}
                  onEdit={() => openEdit(index)}
                  onDelete={() => onChange({ agentTransfers: agentTransfers.filter((_, i) => i !== index) })}
                />
              ))
            : callTransfers.map((transfer, index) => (
                <TransferRow
                  key={index}
                  title={transfer.name}
                  subtitle={
                    transfer.destinationMode === "dynamic"
                      ? t("agentStudio.builder.tabs.transfers.dynamicRouting", "Dynamic Routing")
                      : `→ ${transfer.phoneNumber}${transfer.extension ? ` ext. ${transfer.extension}` : ""}`
                  }
                  description={transfer.description}
                  badge={
                    transfer.handoffMode === "warm"
                      ? t("agentStudio.builder.tabs.transfers.warm", "Warm")
                      : t("agentStudio.builder.tabs.transfers.cold", "Cold")
                  }
                  onEdit={() => openEdit(index)}
                  onDelete={() => onChange({ callTransfers: callTransfers.filter((_, i) => i !== index) })}
                />
              ))}
        </div>
      )}

      {modalOpen && isAgentMode && (
        <AddAgentTransferModal
          currentAgentId={agent.id}
          initial={editingIndex !== null ? agentTransfers[editingIndex] : undefined}
          onCancel={() => setModalOpen(false)}
          onSave={saveAgentTransfer}
        />
      )}
      {modalOpen && !isAgentMode && (
        <AddCallTransferModal
          initial={editingIndex !== null ? callTransfers[editingIndex] : undefined}
          onCancel={() => setModalOpen(false)}
          onSave={saveCallTransfer}
        />
      )}
    </TabPanel>
  );
}

function TransferRow({
  title,
  subtitle,
  description,
  badge,
  onEdit,
  onDelete,
}: {
  title: string;
  subtitle: string;
  description: string;
  badge?: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-medium text-ink dark:text-ink-dark">{title}</span>
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{subtitle}</span>
          {badge && (
            <span className="rounded-full bg-accent-teal-50 px-2 py-0.5 text-[10px] font-semibold text-accent-teal-700 dark:bg-accent-teal-500/15 dark:text-accent-teal-300">
              {badge}
            </span>
          )}
        </div>
        {description && <p className="mt-1 text-xs text-ink-muted dark:text-ink-dark-muted">{description}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          onClick={onEdit}
          className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/5"
        >
          <Pencil size={13} />
        </button>
        <button
          onClick={onDelete}
          className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}
