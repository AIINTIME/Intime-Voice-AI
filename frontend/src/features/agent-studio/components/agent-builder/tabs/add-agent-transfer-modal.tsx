"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Field, TextAreaField, Toggle } from "./shared";
import { listAgents, type AgentRecord, type AgentTransfer } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

/** Function names reach the LLM as tool names, which only accept this shape. */
function toToolName(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
}

function emptyTransfer(): AgentTransfer {
  return {
    targetAgentId: "",
    toolName: "",
    description: "",
    speakBeforeTransfer: false,
    speakMessage: "",
    preserveChatContext: true,
    excludeSystemMessages: true,
    customHandoffInstructions: "",
  };
}

export function AddAgentTransferModal({
  currentAgentId,
  initial,
  onCancel,
  onSave,
}: {
  currentAgentId: string;
  initial?: AgentTransfer;
  onCancel: () => void;
  onSave: (transfer: AgentTransfer) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState<AgentTransfer>(initial ?? emptyTransfer());
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    listAgents({ pageSize: 100 })
      .then((res) => setAgents(res.agents.filter((a) => a.id !== currentAgentId)))
      .catch(() => setAgents([]));
  }, [currentAgentId]);

  function patch(p: Partial<AgentTransfer>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  const canSave = draft.targetAgentId !== "" && draft.toolName.trim() !== "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="scrollbar-thin max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-base p-6 shadow-2xl dark:bg-[#161B2E]">
        <div className="mb-1 flex items-start justify-between">
          <h2 className="font-display text-lg font-bold text-ink dark:text-ink-dark">
            {t("agentStudio.builder.tabs.transfers.addAgentTitle", "Add Transfer")}
          </h2>
          <button onClick={onCancel} className="text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark">
            <X size={18} />
          </button>
        </div>
        <p className="mb-5 text-xs text-ink-muted dark:text-ink-dark-muted">
          {t(
            "agentStudio.builder.tabs.transfers.addAgentDescription",
            "Configure a new agent transfer. The LLM will use the tool name and description to decide when to transfer."
          )}
        </p>

        <div className="flex flex-col gap-4">
          <Field
            label={t("agentStudio.builder.tabs.transfers.targetAgent", "Target Agent")}
            hint={t("agentStudio.builder.tabs.transfers.targetAgentHint", "The agent that will take over the conversation")}
          >
            <select
              value={draft.targetAgentId}
              onChange={(e) => patch({ targetAgentId: e.target.value })}
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            >
              <option value="" disabled>
                {t("agentStudio.builder.tabs.transfers.selectAgent", "Select an agent to transfer to")}
              </option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            {agents.length === 0 && (
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.builder.tabs.transfers.noOtherAgents", "No other agents exist yet — create one first.")}
              </p>
            )}
          </Field>

          <Field
            label={t("agentStudio.builder.tabs.transfers.toolName", "Tool Name")}
            hint={t("agentStudio.builder.tabs.transfers.toolNameHint", "Function name the LLM will call (lowercase, underscores only)")}
          >
            <input
              value={draft.toolName}
              onChange={(e) => patch({ toolName: toToolName(e.target.value) })}
              placeholder="transfer_to_billing"
              className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </Field>

          <TextAreaField
            label={t("agentStudio.builder.tabs.transfers.description", "Description")}
            value={draft.description}
            onChange={(v) => patch({ description: v })}
            rows={3}
            placeholder="Transfer the customer to a billing specialist for account and payment questions."
            hint={t("agentStudio.builder.tabs.transfers.descriptionHint", "The LLM reads this to decide when to trigger the transfer")}
          />

          <Toggle
            label={t("agentStudio.builder.tabs.transfers.speakBefore", "Speak Before Transfer")}
            checked={draft.speakBeforeTransfer}
            onChange={(v) => patch({ speakBeforeTransfer: v })}
            description={t("agentStudio.builder.tabs.transfers.speakBeforeHint", "Say something before handing off")}
          />

          {draft.speakBeforeTransfer && (
            <TextAreaField
              label={t("agentStudio.builder.tabs.transfers.speakMessage", "Handoff Message")}
              value={draft.speakMessage}
              onChange={(v) => patch({ speakMessage: v })}
              rows={2}
              placeholder="Let me connect you with the right person — one moment."
            />
          )}

          <Toggle
            label={t("agentStudio.builder.tabs.transfers.preserveContext", "Preserve Chat Context")}
            checked={draft.preserveChatContext}
            onChange={(v) => patch({ preserveChatContext: v })}
            description={t("agentStudio.builder.tabs.transfers.preserveContextHint", "Pass conversation history to the target agent")}
          />

          {draft.preserveChatContext && (
            <div className="pl-4">
              <Toggle
                label={t("agentStudio.builder.tabs.transfers.excludeSystem", "Exclude System Messages")}
                checked={draft.excludeSystemMessages}
                onChange={(v) => patch({ excludeSystemMessages: v })}
                description={t("agentStudio.builder.tabs.transfers.excludeSystemHint", "Filter out system prompts from chat history")}
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowAdvanced((s) => !s)}
            className="self-start text-xs font-semibold text-accent-purple-600 hover:underline dark:text-accent-purple-300"
          >
            {showAdvanced ? "▾" : "▸"} {t("agentStudio.builder.tabs.transfers.advancedOptions", "Advanced Options")}
          </button>

          {showAdvanced && (
            <TextAreaField
              label={t("agentStudio.builder.tabs.transfers.customHandoff", "Custom Handoff Instructions")}
              value={draft.customHandoffInstructions}
              onChange={(v) => patch({ customHandoffInstructions: v })}
              rows={3}
              placeholder={t(
                "agentStudio.builder.tabs.transfers.customHandoffPlaceholder",
                "[Optional] Custom instructions for the target agent about this transfer. Leave empty to use default instructions."
              )}
              hint={t(
                "agentStudio.builder.tabs.transfers.customHandoffHint",
                "Override the default transfer context message sent to the target agent"
              )}
            />
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-xl bg-ink/5 px-4 py-2 text-sm font-medium text-ink hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            onClick={() => onSave(draft)}
            disabled={!canSave}
            className="rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {initial
              ? t("agentStudio.builder.tabs.transfers.saveTransfer", "Save Transfer")
              : t("agentStudio.builder.tabs.transfers.createTransfer", "Create Transfer")}
          </button>
        </div>
      </div>
    </div>
  );
}
