"use client";

import { useState } from "react";
import { Plus, PhoneForwarded, Pencil, Trash2 } from "lucide-react";
import { SectionHeading, TabPanel } from "./shared";
import { AddCallTransferModal } from "./add-call-transfer-modal";
import type { AgentRecord, CallTransfer } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

export function TransfersTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const callTransfers = agent.callTransfers ?? [];

  function openNew() {
    setEditingIndex(null);
    setModalOpen(true);
  }

  function openEdit(index: number) {
    setEditingIndex(index);
    setModalOpen(true);
  }

  function saveCallTransfer(transfer: CallTransfer) {
    const next =
      editingIndex === null
        ? [...callTransfers, transfer]
        : callTransfers.map((tr, i) => (i === editingIndex ? transfer : tr));
    onChange({ callTransfers: next });
    setModalOpen(false);
  }

  return (
    <TabPanel>
      <SectionHeading
        icon={PhoneForwarded}
        action={
          <button
            onClick={openNew}
            className="flex items-center gap-1.5 rounded-lg bg-accent-violet-50 px-3 py-1.5 text-xs font-medium text-accent-violet-700 hover:brightness-95 dark:bg-accent-violet-500/15 dark:text-accent-violet-300"
          >
            <Plus size={13} /> {t("agentStudio.builder.tabs.transfers.addTransfer", "Add Transfer")}
          </button>
        }
      >
        {t("agentStudio.builder.tabs.transfers.callTransfers", "Call Transfers")}
      </SectionHeading>

      <p className="-mt-2 text-xs text-ink-muted dark:text-ink-dark-muted">
        {t("agentStudio.builder.tabs.transfers.callTransfersHint", "Configure how this agent hands live calls off to a human")}
      </p>

      {callTransfers.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center rounded-[18px] border border-white bg-white/50 shadow-[inset_0_2px_8px_rgba(37,99,235,0.05)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          <PhoneForwarded className="text-ink-muted dark:text-ink-dark-muted" size={26} />
          <p className="max-w-sm text-sm text-ink-muted dark:text-ink-dark-muted">
            {t(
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
          {callTransfers.map((transfer, index) => (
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

      {modalOpen && (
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
    <div className="flex items-start justify-between gap-3 p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-medium text-ink dark:text-ink-dark">{title}</span>
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{subtitle}</span>
          {badge && (
            <span className="rounded-full bg-accent-violet-50 px-2 py-0.5 text-[10px] font-semibold text-accent-violet-700 dark:bg-accent-violet-500/15 dark:text-accent-violet-300">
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
