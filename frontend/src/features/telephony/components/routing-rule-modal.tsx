"use client";

import { useState } from "react";
import { ArrowRightLeft as PhoneCall, Bot, Phone, PhoneIncoming, PhoneOutgoing } from "lucide-react";
import {
  createAgentRoutingRule,
  updateAgentRoutingRule,
  type AgentRoutingRuleRecord,
  type RoutingDirection,
} from "@/features/telephony/api/agent-routing-rules";
import type { CarrierNumberStatus, PhoneNumberRecord } from "@/features/telephony/api/phone-numbers";
import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { DialogFooter, FormField, GlassDialog, SelectField, Switch, extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** The form mounts only while open, so its state initialises fresh from the props each time. */
export function RoutingRuleModal(props: RoutingRuleModalProps) {
  if (!props.open) return null;
  return <RoutingRuleForm {...props} />;
}

interface RoutingRuleModalProps {
  open: boolean;
  editingRule: AgentRoutingRuleRecord | null;
  /** Pre-selects (and keeps) this phone number when adding a mapping from a number's detail view. */
  presetNumberId?: string;
  agents: AgentRecord[];
  numbers: PhoneNumberRecord[];
  /** Numbers their carrier says cannot make calls yet, by number. A number that is fine is not in it. */
  notReady?: Record<string, CarrierNumberStatus>;
  onClose: () => void;
  onSaved: () => void;
}

function RoutingRuleForm({
  open,
  editingRule,
  presetNumberId,
  agents,
  numbers,
  notReady,
  onClose,
  onSaved,
}: RoutingRuleModalProps) {
  const t = useT();
  const [agentId, setAgentId] = useState(editingRule?.agentId ?? "");
  const [phoneNumberId, setPhoneNumberId] = useState(editingRule?.phoneNumberId ?? presetNumberId ?? "");
  // "both" exists only in the form: it saves as two rules (inbound + outbound) for the same number.
  const [direction, setDirection] = useState<RoutingDirection | "both">(editingRule?.direction ?? "inbound");
  const [enabled, setEnabled] = useState(editingRule?.enabled ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only an outbound mapping needs the number to be able to call out, and only a number its carrier flagged is warned about.
  const chosenNumber = numbers.find((n) => n.id === phoneNumberId)?.number;
  const warnNotReady = direction !== "inbound" && chosenNumber ? notReady?.[chosenNumber] : undefined;

  async function handleSave() {
    if (!agentId || !phoneNumberId) {
      setError(t("telephony.agentMapping.selectBoth", "Select both an agent and a phone number."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const warnings: string[] = [];
      const note = (rule: AgentRoutingRuleRecord) => {
        if (rule.warning) warnings.push(rule.warning);
      };
      if (editingRule) {
        if (direction === "both") {
          // Keep this rule as inbound and add the matching outbound one.
          note(await updateAgentRoutingRule(editingRule.id, { agentId, phoneNumberId, direction: "inbound", enabled }));
          note(await createAgentRoutingRule({ agentId, phoneNumberId, direction: "outbound", enabled }));
        } else {
          note(await updateAgentRoutingRule(editingRule.id, { agentId, phoneNumberId, direction, enabled }));
        }
      } else if (direction === "both") {
        // Inbound first: it is the one that can be refused (the number already has an inbound agent, or the
        // LiveKit line can't be set up), so a refusal leaves no half-saved outbound rule behind.
        note(await createAgentRoutingRule({ agentId, phoneNumberId, direction: "inbound", enabled }));
        note(await createAgentRoutingRule({ agentId, phoneNumberId, direction: "outbound", enabled }));
      } else {
        note(await createAgentRoutingRule({ agentId, phoneNumberId, direction, enabled }));
      }
      onSaved();
      if (warnings.length > 0) {
        // Saved, but the carrier/LiveKit step could not be confirmed: keep the dialog open so the message is read.
        setError(`Saved, but: ${Array.from(new Set(warnings)).join(" ")}`);
        return;
      }
      onClose();
    } catch (e) {
      setError(extractErrorDetail(e) ?? t("telephony.agentMapping.saveError", "Couldn't save this rule."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassDialog
      open={open}
      onClose={onClose}
      icon={Phone}
      title={editingRule ? t("telephony.agentMapping.editRule", "Edit Routing Rule") : t("telephony.agentMapping.addRule", "Add Routing Rule")}
      subtitle={t("telephony.agentMapping.modalSubtitle", "Tie an agent to a phone number for inbound or outbound calls.")}
      footer={<DialogFooter onCancel={onClose} onConfirm={handleSave} saving={saving} confirmLabel={t("common.save", "Save")} />}
    >
      <FormField label={t("telephony.agentMapping.agent", "Agent")} required>
        <SelectField icon={Bot} value={agentId} onChange={setAgentId}>
          <option value="">{t("telephony.agentMapping.selectAgentPlaceholder", "Select an agent…")}</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </SelectField>
      </FormField>

      <FormField
        label={t("telephony.agentMapping.number", "Phone Number")}
        required
        hint={numbers.length === 0 ? t("telephony.agentMapping.noNumbersHint", "Add a number on the Phone Numbers tab first.") : undefined}
      >
        <SelectField icon={Phone} value={phoneNumberId} onChange={setPhoneNumberId}>
          <option value="">{t("telephony.agentMapping.selectNumberPlaceholder", "Select a phone number…")}</option>
          {numbers.map((number) => (
            <option key={number.id} value={number.id}>
              {number.number}
              {number.label ? ` — ${number.label}` : ""}
            </option>
          ))}
        </SelectField>
      </FormField>

      <FormField label={t("telephony.agentMapping.policy", "Policy")}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {(["inbound", "outbound", "both"] as const).map((dir) => {
            const Icon = dir === "inbound" ? PhoneIncoming : dir === "outbound" ? PhoneOutgoing : PhoneCall;
            const label =
              dir === "inbound"
                ? t("telephony.agentMapping.handleInbound", "Handle Inbound")
                : dir === "outbound"
                  ? t("telephony.agentMapping.handleOutbound", "Handle Outbound")
                  : t("telephony.agentMapping.handleBoth", "Both");
            return (
              <button
                key={dir}
                type="button"
                onClick={() => setDirection(dir)}
                aria-pressed={direction === dir}
                className={cn(
                  "flex h-12 items-center justify-center gap-1.5 rounded-[14px] border px-1 text-[12.5px] font-semibold transition-all",
                  direction === dir
                    ? "border-white/35 bg-gradient-accent text-white shadow-[0_10px_22px_rgba(41,123,85,0.32)]"
                    : "border-white bg-white/70 text-ink hover:bg-white"
                )}
              >
                <Icon size={15} className="shrink-0" />
                {label}
              </button>
            );
          })}
        </div>
      </FormField>

      <div className="flex items-center justify-between gap-4 rounded-[14px] border border-white bg-white/50 px-4 py-3">
        <span className="text-[14px] font-semibold text-ink">{t("telephony.agentMapping.ruleEnabled", "Enabled")}</span>
        <Switch checked={enabled} onChange={setEnabled} label={t("telephony.agentMapping.ruleEnabled", "Enabled")} />
      </div>

      {warnNotReady && (
        <p role="status" className="rounded-[12px] border border-status-warning/30 bg-status-warning/10 px-3.5 py-2.5 text-[13px] text-status-warning-text">
          {`${warnNotReady.message ?? t("telephony.agentMapping.notReadyFallback", "The carrier says this number cannot make calls yet.")} ${t("telephony.agentMapping.notReadyHint", "Outbound calls and campaigns from it will be refused until this is fixed.")}`}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
    </GlassDialog>
  );
}
