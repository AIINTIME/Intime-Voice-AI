"use client";

import { useRef, useState } from "react";
import { Plus, PhoneForwarded, Pencil, Trash2 } from "lucide-react";
import { Expandable, SectionHeading, keepCardInView } from "./shared";
import { TransferForm } from "./transfer-form";
import type { AgentRecord, CallTransfer } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** Which form is open: the new-transfer card, an existing transfer's row (by index), or none. Only one at a time. */
type OpenForm = "new" | number | null;

/** Transfers tab. It fills the whole tab with the same 16px side gap as Basic Settings. Adding or editing a transfer expands a form in place
 *  (it used to open a popup): the new-transfer card opens above the list, an existing row opens its own form inside itself. */
export function TransfersTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [openForm, setOpenForm] = useState<OpenForm>(null);
  const newCardRef = useRef<HTMLDivElement>(null);

  const callTransfers = agent.callTransfers ?? [];
  const creating = openForm === "new";

  function openNew() {
    setOpenForm("new");
    // Follow the card as it grows so the whole form comes into view.
    requestAnimationFrame(() => newCardRef.current && keepCardInView(newCardRef.current));
  }

  function save(transfer: CallTransfer) {
    const next =
      typeof openForm === "number" ? callTransfers.map((tr, i) => (i === openForm ? transfer : tr)) : [...callTransfers, transfer];
    onChange({ callTransfers: next });
    setOpenForm(null);
  }

  return (
    <div className="cols-split flex w-full flex-col px-4 pb-10 pt-[18px]">
      {/* No gap on the column itself: each block below carries its own 20px of space inside it, so a folded-away block takes no room. */}
      <SectionHeading
        icon={PhoneForwarded}
        hint={t("agentStudio.builder.tabs.transfers.callTransfersHint", "Configure how this agent hands live calls off to a human")}
      >
        {t("agentStudio.builder.tabs.transfers.callTransfers", "Call Transfers")}
      </SectionHeading>

      {/* Nothing configured yet: the empty state folds away while the new-transfer form opens, and returns if it is cancelled. */}
      <Expandable open={callTransfers.length === 0 && !creating}>
        <div className="mt-5 flex flex-col items-center justify-center gap-3 rounded-[18px] border border-white bg-white/50 px-6 py-12 text-center shadow-[inset_0_2px_8px_rgba(41,123,85,0.05)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          <PhoneForwarded className="text-ink-muted dark:text-ink-dark-muted" size={26} />
          <p className="max-w-sm text-sm text-ink-muted dark:text-ink-dark-muted">
            {t(
              "agentStudio.builder.tabs.transfers.callEmpty",
              "No call transfers configured. Add one to let this agent escalate a live call to a human."
            )}
          </p>
          <button
            type="button"
            onClick={openNew}
            className="flex items-center gap-1.5 rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-95"
          >
            <Plus size={14} /> {t("agentStudio.builder.tabs.transfers.addFirst", "Add First Transfer")}
          </button>
        </div>
      </Expandable>

      {callTransfers.length > 0 && (
        <div className="mt-5 flex flex-col gap-2">
          {callTransfers.map((transfer, index) => (
            <TransferRow
              key={index}
              transfer={transfer}
              editing={openForm === index}
              onEdit={() => setOpenForm(openForm === index ? null : index)}
              onCancel={() => setOpenForm(null)}
              onSave={save}
              onDelete={() => {
                setOpenForm(null);
                onChange({ callTransfers: callTransfers.filter((_, i) => i !== index) });
              }}
            />
          ))}
        </div>
      )}
      {/* With transfers in place, a dashed button below the list adds another; it folds away while the form is open. */}
      <Expandable open={callTransfers.length > 0 && !creating}>
        <button
          type="button"
          onClick={openNew}
          className="mt-3 flex h-[46px] w-full items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-accent-violet-500/35 bg-white/40 text-[13.5px] font-semibold text-accent-violet-600 transition-colors hover:border-accent-violet-500 hover:bg-accent-violet-500/10 dark:border-accent-violet-400/35 dark:bg-white/[0.03] dark:text-accent-violet-300"
        >
          <Plus size={15} /> {t("agentStudio.builder.tabs.transfers.addTransfer", "Add Transfer")}
        </button>
      </Expandable>

      {/* The new-transfer form, expanding in place below the list. */}
      <div ref={newCardRef}>
        <Expandable open={creating}>
          <div className="pt-5">
            <div className="rounded-2xl border border-accent-violet-500/25 bg-white/70 dark:border-white/10 dark:bg-white/[0.04]">
              <TransferForm showHeading onCancel={() => setOpenForm(null)} onSave={save} />
            </div>
          </div>
        </Expandable>
      </div>
    </div>
  );
}

function TransferRow({
  transfer,
  editing,
  onEdit,
  onCancel,
  onSave,
  onDelete,
}: {
  transfer: CallTransfer;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (transfer: CallTransfer) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const cardRef = useRef<HTMLDivElement>(null);
  const subtitle =
    transfer.destinationMode === "dynamic"
      ? t("agentStudio.builder.tabs.transfers.dynamicRouting", "Dynamic Routing")
      : `→ ${transfer.phoneNumber}${transfer.extension ? ` ext. ${transfer.extension}` : ""}`;
  const badge =
    transfer.handoffMode === "warm" ? t("agentStudio.builder.tabs.transfers.warm", "Warm") : t("agentStudio.builder.tabs.transfers.cold", "Cold");

  return (
    <div
      ref={cardRef}
      className={cn(
        "rounded-2xl border bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] transition-colors duration-300 dark:bg-white/[0.04] dark:shadow-none",
        editing ? "border-accent-violet-500/30 dark:border-white/20" : "border-white dark:border-white/10"
      )}
    >
      <div className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-medium text-ink dark:text-ink-dark">{transfer.name}</span>
            <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{subtitle}</span>
            <span className="rounded-full bg-accent-violet-50 px-2 py-0.5 text-[10px] font-semibold text-accent-violet-700 dark:bg-accent-violet-500/15 dark:text-accent-violet-300">
              {badge}
            </span>
          </div>
          {transfer.description && <p className="mt-1 text-xs text-ink-muted dark:text-ink-dark-muted">{transfer.description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={t("agentStudio.builder.tabs.transfers.editTransfer", "Edit transfer")}
            title={t("agentStudio.builder.tabs.transfers.editTransfer", "Edit transfer")}
            aria-expanded={editing}
            onClick={() => {
              onEdit();
              if (!editing) requestAnimationFrame(() => cardRef.current && keepCardInView(cardRef.current));
            }}
            className={cn(
              "rounded-lg p-1.5 hover:bg-ink/5 hover:text-ink dark:hover:bg-white/5",
              editing ? "bg-accent-violet-500/10 text-accent-violet-600 dark:text-accent-violet-300" : "text-ink-muted dark:text-ink-dark-muted"
            )}
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            aria-label={t("agentStudio.builder.tabs.transfers.deleteTransfer", "Delete transfer")}
            title={t("agentStudio.builder.tabs.transfers.deleteTransfer", "Delete transfer")}
            onClick={onDelete}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <Expandable open={editing}>
        <div className="border-t border-ink/5 dark:border-white/5">
          <TransferForm initial={transfer} onCancel={onCancel} onSave={onSave} />
        </div>
      </Expandable>
    </div>
  );
}
