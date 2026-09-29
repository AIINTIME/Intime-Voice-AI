"use client";

import { useEffect, useState } from "react";
import { PhoneCall, PhoneIncoming, PhoneOutgoing, Pencil, Trash2, Plus, Loader2 } from "lucide-react";
import { TelephonyPageHeader, ContentRegion, BlueButton } from "@/features/telephony/components/telephony-shell";
import { GlassCard } from "@/components/ui/glass-card";
import {
  listAgentRoutingRules,
  createAgentRoutingRule,
  updateAgentRoutingRule,
  deleteAgentRoutingRule,
  type AgentRoutingRuleRecord,
  type RoutingDirection,
} from "@/features/telephony/api/agent-routing-rules";
import { listPhoneNumbers, type PhoneNumberRecord } from "@/features/telephony/api/phone-numbers";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

/** Backend errors arrive as the raw FastAPI JSON body ({"detail": "..."}) inside Error.message
 *  (see ApiError in lib/api/client.ts) — this pulls the human-readable detail back out so a real
 *  validation message (e.g. the 409 "another agent already handles inbound calls…" conflict)
 *  shows cleanly instead of raw JSON. */
function extractErrorDetail(e: unknown): string | null {
  if (!(e instanceof Error) || !e.message) return null;
  try {
    const parsed = JSON.parse(e.message);
    if (parsed && typeof parsed.detail === "string") return parsed.detail;
  } catch {
    // not JSON — fall through to the raw message
  }
  return e.message;
}

export default function AgentMappingPage() {
  const t = useT();
  const [rules, setRules] = useState<AgentRoutingRuleRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [numbers, setNumbers] = useState<PhoneNumberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AgentRoutingRuleRecord | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  function reload() {
    Promise.all([listAgentRoutingRules(), listAgents({ pageSize: 100 }), listPhoneNumbers()])
      .then(([rules, agentsRes, numbers]) => {
        setRules(rules);
        setAgents(agentsRes.agents);
        setNumbers(numbers);
      })
      .catch(() => {
        setRules([]);
        setAgents([]);
        setNumbers([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  function openNew() {
    setEditingRule(null);
    setModalOpen(true);
  }

  function openEdit(rule: AgentRoutingRuleRecord) {
    setEditingRule(rule);
    setModalOpen(true);
  }

  async function handleToggleEnabled(rule: AgentRoutingRuleRecord) {
    setTogglingId(rule.id);
    const previous = rule.enabled;
    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: !previous } : r)));
    try {
      const updated = await updateAgentRoutingRule(rule.id, { enabled: !previous });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch {
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: previous } : r)));
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(rule: AgentRoutingRuleRecord) {
    setRules((prev) => prev.filter((r) => r.id !== rule.id));
    try {
      await deleteAgentRoutingRule(rule.id);
    } catch {
      reload();
    }
  }

  return (
    <>
      <TelephonyPageHeader title={t("telephony.agentMapping.title", "Agent Mapping")} />

      <ContentRegion className="p-6">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
            {t(
              "telephony.agentMapping.hint",
              "Each rule ties one agent to one phone number for either inbound or outbound calls. A number can have several outbound rules (shared as Caller ID across agents) but only one active inbound rule."
            )}
          </p>
          <BlueButton onClick={openNew}>
            <Plus size={15} /> {t("telephony.agentMapping.addRule", "Add Routing Rule")}
          </BlueButton>
        </div>

        {!loading && rules.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <PhoneCall className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t(
                "telephony.agentMapping.emptyState",
                "No routing rules yet — add one to let an agent handle inbound or outbound calls on a number."
              )}
            </p>
          </div>
        ) : (
          <GlassCard className="flex flex-col divide-y divide-ink/10 p-0 dark:divide-white/10">
            <div className="grid grid-cols-[1fr_1.4fr_1fr_auto] gap-3 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              <span>{t("telephony.agentMapping.agent", "Agent")}</span>
              <span>{t("telephony.agentMapping.policy", "Policy")}</span>
              <span>{t("telephony.agentMapping.number", "Phone Number")}</span>
              <span className="text-right">{t("telephony.agentMapping.actions", "Actions")}</span>
            </div>
            {rules.map((rule) => (
              <div key={rule.id} className="grid grid-cols-[1fr_1.4fr_1fr_auto] items-center gap-3 px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${rule.enabled ? "bg-accent-teal-500" : "bg-ink/20 dark:bg-white/20"}`} />
                  <span className="truncate text-sm font-medium text-ink dark:text-ink-dark">
                    {rule.agentName ?? t("telephony.agentMapping.unknownAgent", "Unknown agent")}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm text-ink-muted dark:text-ink-dark-muted">
                  {rule.direction === "inbound" ? <PhoneIncoming size={14} /> : <PhoneOutgoing size={14} />}
                  {rule.direction === "inbound"
                    ? t("telephony.agentMapping.handlesInbound", "Handles inbound calls to")
                    : t("telephony.agentMapping.makesOutbound", "Makes outbound calls via")}
                </div>
                <span className="truncate font-mono text-sm text-ink dark:text-ink-dark">
                  {rule.phoneNumber ?? t("telephony.agentMapping.unknownNumber", "Unknown number")}
                </span>
                <div className="flex items-center justify-end gap-2">
                  {togglingId === rule.id && <Loader2 size={14} className="animate-spin text-ink-muted" />}
                  <label className="flex cursor-pointer items-center" title={t("telephony.agentMapping.enabled", "Enabled")}>
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={() => handleToggleEnabled(rule)}
                      className="h-4 w-4 rounded accent-accent-teal-500"
                    />
                  </label>
                  <button
                    onClick={() => openEdit(rule)}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => handleDelete(rule)}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </GlassCard>
        )}
      </ContentRegion>

      <RoutingRuleModal
        open={modalOpen}
        editingRule={editingRule}
        agents={agents}
        numbers={numbers}
        onClose={() => setModalOpen(false)}
        onSaved={reload}
      />
    </>
  );
}

function RoutingRuleModal({
  open,
  editingRule,
  agents,
  numbers,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingRule: AgentRoutingRuleRecord | null;
  agents: AgentRecord[];
  numbers: PhoneNumberRecord[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const [agentId, setAgentId] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [direction, setDirection] = useState<RoutingDirection>("inbound");
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAgentId(editingRule?.agentId ?? "");
      setPhoneNumberId(editingRule?.phoneNumberId ?? "");
      setDirection(editingRule?.direction ?? "inbound");
      setEnabled(editingRule?.enabled ?? true);
      setError(null);
    }
  }, [open, editingRule]);

  if (!open) return null;

  async function handleSave() {
    if (!agentId || !phoneNumberId) {
      setError(t("telephony.agentMapping.selectBoth", "Select both an agent and a phone number."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editingRule) {
        await updateAgentRoutingRule(editingRule.id, { agentId, phoneNumberId, direction, enabled });
      } else {
        await createAgentRoutingRule({ agentId, phoneNumberId, direction, enabled });
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(extractErrorDetail(e) ?? t("telephony.agentMapping.saveError", "Couldn't save this rule."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px] dark:bg-black/60" onClick={onClose} />
      <div className="relative z-10 flex w-[440px] flex-col gap-4 rounded-2xl bg-white p-6 shadow-2xl dark:bg-[#161B2E]">
        <h3 className="font-display text-lg font-bold text-ink dark:text-ink-dark">
          {editingRule
            ? t("telephony.agentMapping.editRule", "Edit Routing Rule")
            : t("telephony.agentMapping.addRule", "Add Routing Rule")}
        </h3>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("telephony.agentMapping.agent", "Agent")}
          </label>
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          >
            <option value="">{t("telephony.agentMapping.selectAgentPlaceholder", "Select an agent…")}</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("telephony.agentMapping.number", "Phone Number")}
          </label>
          <select
            value={phoneNumberId}
            onChange={(e) => setPhoneNumberId(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          >
            <option value="">{t("telephony.agentMapping.selectNumberPlaceholder", "Select a phone number…")}</option>
            {numbers.map((number) => (
              <option key={number.id} value={number.id}>
                {number.number}
                {number.label ? ` — ${number.label}` : ""}
              </option>
            ))}
          </select>
          {numbers.length === 0 && (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t("telephony.agentMapping.noNumbersHint", "Add a number on the Phone Numbers tab first.")}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("telephony.agentMapping.policy", "Policy")}
          </label>
          <div className="flex gap-2">
            {(["inbound", "outbound"] as RoutingDirection[]).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setDirection(dir)}
                className={`flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  direction === dir
                    ? "bg-accent-blue-500 text-white"
                    : "bg-ink/5 text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
                }`}
              >
                {dir === "inbound"
                  ? t("telephony.agentMapping.handleInbound", "Handle Inbound")
                  : t("telephony.agentMapping.handleOutbound", "Handle Outbound")}
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-accent-teal-500"
          />
          {t("telephony.agentMapping.ruleEnabled", "Enabled")}
        </label>

        {error && <p className="text-xs text-status-danger-text dark:text-status-danger">{error}</p>}

        <div className="mt-2 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 dark:text-ink-dark-muted dark:hover:bg-white/10"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-medium text-white hover:brightness-95 disabled:opacity-50"
          >
            {saving && <Loader2 size={13} className="animate-spin" />}
            {t("common.save", "Save")}
          </button>
        </div>
      </div>
    </div>
  );
}
