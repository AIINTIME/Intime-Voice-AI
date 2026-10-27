"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Field, KeyValueRows, LabeledSelect, RadioGroup, SliderField, TextAreaField, Toggle } from "./shared";
import type { CallTransfer } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";
import { Portal } from "@/components/ui/portal";

function toToolName(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Best-effort E.164 normalisation for the static destination. Digits only, one leading "+";
 *  a bare 10-digit number is assumed Indian, matching the rest of the product's assumptions. */
function toE164(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

function emptyTransfer(): CallTransfer {
  return {
    name: "transfer_call",
    description: "Transfer the call to a human agent.",
    destinationMode: "static",
    phoneNumber: "",
    phoneFormat: "e164",
    extension: "",
    handoffMode: "cold",
    sipMethod: "invite",
    displayedCallerId: "agent",
    ringDurationSec: 30,
    customSipHeaders: [],
    talkWhileWaiting: false,
    talkWhileWaitingMessage: "",
  };
}

export function AddCallTransferModal({
  initial,
  onCancel,
  onSave,
}: {
  initial?: CallTransfer;
  onCancel: () => void;
  onSave: (transfer: CallTransfer) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState<CallTransfer>(initial ?? emptyTransfer());

  function patch(p: Partial<CallTransfer>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  const canSave =
    draft.name.trim() !== "" && (draft.destinationMode === "dynamic" || draft.phoneNumber.trim() !== "");

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="scrollbar-thin max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[22px] border border-white bg-white/95 p-6 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#161B2E]">
        <div className="mb-1 flex items-start justify-between">
          <h2 className="font-display text-lg font-bold text-ink dark:text-ink-dark">
            {t("agentStudio.builder.tabs.transfers.addCallTitle", "Add Call Transfer")}
          </h2>
          <button onClick={onCancel} className="text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark">
            <X size={18} />
          </button>
        </div>
        <p className="mb-5 text-xs text-ink-muted dark:text-ink-dark-muted">
          {t(
            "agentStudio.builder.tabs.transfers.addCallDescription",
            "Configure how this agent hands a call off to a human. The LLM uses the name and description to decide when to transfer."
          )}
        </p>

        <div className="flex flex-col gap-4">
          <Field
            label={t("agentStudio.builder.tabs.transfers.name", "Name")}
            hint={t("agentStudio.builder.tabs.transfers.nameHint", "Function name the LLM calls (lowercase, underscores only)")}
          >
            <input
              value={draft.name}
              onChange={(e) => patch({ name: toToolName(e.target.value) })}
              className="px-3.5 py-2.5 font-mono text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
            />
          </Field>

          <TextAreaField
            label={t("agentStudio.builder.tabs.transfers.description", "Description")}
            value={draft.description}
            onChange={(v) => patch({ description: v })}
            rows={2}
          />

          <div className="flex flex-col gap-3 p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
            <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#34507c] dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.transfers.transferTo", "Transfer to")}
            </p>
            <RadioGroup
              value={draft.destinationMode}
              onChange={(v) => patch({ destinationMode: v })}
              options={[
                {
                  value: "static",
                  label: t("agentStudio.builder.tabs.transfers.staticDestination", "Static Destination"),
                  description: t("agentStudio.builder.tabs.transfers.staticHint", "Always dial the same number."),
                },
                {
                  value: "dynamic",
                  label: t("agentStudio.builder.tabs.transfers.dynamicRouting", "Dynamic Routing"),
                  description: t(
                    "agentStudio.builder.tabs.transfers.dynamicHint",
                    "The LLM supplies the destination at call time."
                  ),
                },
              ]}
            />

            {draft.destinationMode === "static" && (
              <>
                <div className="flex items-center gap-2">
                  <input
                    value={draft.phoneNumber}
                    onChange={(e) => patch({ phoneNumber: e.target.value })}
                    onBlur={() => draft.phoneFormat === "e164" && patch({ phoneNumber: toE164(draft.phoneNumber) })}
                    placeholder="+15551234567"
                    className="flex-1 px-3.5 py-2.5 font-mono text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                  />
                  <LabeledSelect
                    value={draft.phoneFormat}
                    onChange={(v) => patch({ phoneFormat: v })}
                    options={[
                      { value: "e164", label: "Format to E.164" },
                      { value: "raw", label: "Leave as typed" },
                    ]}
                  />
                </div>
                <Field label={t("agentStudio.builder.tabs.transfers.extension", "Extension Number (optional)")}>
                  <input
                    value={draft.extension}
                    onChange={(e) => patch({ extension: e.target.value })}
                    placeholder="e.g. 1024"
                    className="px-3.5 py-2.5 font-mono text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                  />
                </Field>
              </>
            )}
          </div>

          <Field label={t("agentStudio.builder.tabs.transfers.handleTransfer", "How should the AI handle the transfer?")}>
            <RadioGroup
              value={draft.handoffMode}
              onChange={(v) => patch({ handoffMode: v })}
              options={[
                {
                  value: "cold",
                  label: t("agentStudio.builder.tabs.transfers.coldTransfer", "Cold Transfer"),
                  description: t("agentStudio.builder.tabs.transfers.coldHint", "AI transfers immediately"),
                },
                {
                  value: "warm",
                  label: t("agentStudio.builder.tabs.transfers.warmTransfer", "Warm Transfer"),
                  description: t("agentStudio.builder.tabs.transfers.warmHint", "AI briefs the agent, then bridges the caller in"),
                },
              ]}
            />
          </Field>

          <Field
            label={t("agentStudio.builder.tabs.transfers.sipMethod", "SIP Transfer Method")}
            hint={t("agentStudio.builder.tabs.transfers.sipMethodHint", "REFER requires trunk/provider support; bridge works everywhere.")}
          >
            <LabeledSelect
              value={draft.sipMethod}
              onChange={(v) => patch({ sipMethod: v })}
              options={[
                { value: "invite", label: "SIP INVITE (bridge)" },
                { value: "refer", label: "SIP REFER" },
              ]}
            />
          </Field>

          <Field label={t("agentStudio.builder.tabs.transfers.displayedCallerId", "Displayed Caller ID")}>
            <LabeledSelect
              value={draft.displayedCallerId}
              onChange={(v) => patch({ displayedCallerId: v })}
              options={[
                { value: "agent", label: "Agent's Number" },
                { value: "caller", label: "Original Caller's Number" },
              ]}
            />
          </Field>

          <SliderField
            label={t("agentStudio.builder.tabs.transfers.ringDuration", "Transfer Ring Duration")}
            value={draft.ringDurationSec}
            onChange={(v) => patch({ ringDurationSec: v })}
            min={5}
            max={120}
            step={5}
            unit="s"
          />

          <KeyValueRows
            label={t("agentStudio.builder.tabs.transfers.customSipHeaders", "Custom SIP Headers")}
            rows={draft.customSipHeaders}
            onChange={(rows) => patch({ customSipHeaders: rows })}
            emptyLabel={t(
              "agentStudio.builder.tabs.transfers.sipHeadersHint",
              "Add key/value pairs for call routing, metadata, or carrier integration."
            )}
          />

          <Toggle
            label={t("agentStudio.builder.tabs.transfers.talkWhileWaiting", "Talk while waiting")}
            checked={draft.talkWhileWaiting}
            onChange={(v) => patch({ talkWhileWaiting: v })}
            description={t(
              "agentStudio.builder.tabs.transfers.talkWhileWaitingHint",
              "Say a short phrase to fill the silence, like \"let me look that up for you.\""
            )}
          />

          {draft.talkWhileWaiting && (
            <TextAreaField
              label={t("agentStudio.builder.tabs.transfers.talkWhileWaitingMessage", "Waiting Message")}
              value={draft.talkWhileWaitingMessage}
              onChange={(v) => patch({ talkWhileWaitingMessage: v })}
              rows={2}
              placeholder="Let me connect you — please hold for just a moment."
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
    </Portal>
  );
}
