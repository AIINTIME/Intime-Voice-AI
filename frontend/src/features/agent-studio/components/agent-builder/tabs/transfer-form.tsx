"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Field, KeyValueRows, LabeledSelect, RadioGroup, SliderField, TextAreaField, Toggle } from "./shared";
import type { CallTransfer } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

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

const INPUT_CLS =
  "px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10";

/** The call-transfer form, shown inline inside an expanding card (it used to be a popup). Two columns once the tab is wide
 *  enough (the `cols-2` rule follows the tab's own width), one column below that. Escape cancels. */
export function TransferForm({
  initial,
  showHeading = false,
  onCancel,
  onSave,
}: {
  initial?: CallTransfer;
  /** A title and short description above the fields (the "new transfer" card has one; an edited row already has its own header). */
  showHeading?: boolean;
  onCancel: () => void;
  onSave: (transfer: CallTransfer) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState<CallTransfer>(initial ?? emptyTransfer());
  const nameRef = useRef<HTMLInputElement>(null);

  // Put the cursor in the first field as the form opens, without letting the browser jump the page.
  useEffect(() => {
    nameRef.current?.focus({ preventScroll: true });
  }, []);

  function patch(p: Partial<CallTransfer>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  const canSave = draft.name.trim() !== "" && (draft.destinationMode === "dynamic" || draft.phoneNumber.trim() !== "");

  return (
    <div
      className="px-4 py-4"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      {showHeading && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[17px] font-bold tracking-[-0.01em] text-accent-violet-600 dark:text-accent-violet-300">
              {t("agentStudio.builder.tabs.transfers.addCallTitle", "Add Call Transfer")}
            </h3>
            <p className="mt-0.5 text-[13px] text-[#3f5170] dark:text-ink-dark-muted">
              {t(
                "agentStudio.builder.tabs.transfers.addCallDescription",
                "Configure how this agent hands a call off to a human. The LLM uses the name and description to decide when to transfer."
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t("common.cancel", "Cancel")}
            className="rounded-lg p-1 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            <X size={18} />
          </button>
        </div>
      )}

      <div className="cols-2 gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-4">
          <Field
            label={t("agentStudio.builder.tabs.transfers.name", "Name")}
            hint={t("agentStudio.builder.tabs.transfers.nameHint", "Function name the LLM calls (lowercase, underscores only)")}
          >
            <input
              ref={nameRef}
              value={draft.name}
              onChange={(e) => patch({ name: toToolName(e.target.value) })}
              className={`font-mono ${INPUT_CLS}`}
            />
          </Field>

          <TextAreaField
            label={t("agentStudio.builder.tabs.transfers.description", "Description")}
            value={draft.description}
            onChange={(v) => patch({ description: v })}
            rows={2}
          />

          <div className="flex flex-col gap-3 rounded-2xl border border-white bg-white/60 p-4 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
            <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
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
                  description: t("agentStudio.builder.tabs.transfers.dynamicHint", "The LLM supplies the destination at call time."),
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
                    className={`min-w-0 flex-1 font-mono ${INPUT_CLS}`}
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
                    className={`font-mono ${INPUT_CLS}`}
                  />
                </Field>
              </>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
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
      </div>

      <div className="mt-5 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl bg-ink/5 px-4 py-2 text-sm font-medium text-ink hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark"
        >
          {t("common.cancel", "Cancel")}
        </button>
        <button
          type="button"
          // The transfer always shows the agent's own number as caller ID (the option was removed: carriers refuse a
          // number the account doesn't own). Normalising here also fixes older transfers saved as "caller".
          onClick={() => onSave({ ...draft, displayedCallerId: "agent" })}
          disabled={!canSave}
          className="rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {initial
            ? t("agentStudio.builder.tabs.transfers.saveTransfer", "Save Transfer")
            : t("agentStudio.builder.tabs.transfers.createTransfer", "Create Transfer")}
        </button>
      </div>
    </div>
  );
}
