"use client";

import { useEffect, useState } from "react";
import { PhoneCall, Loader2 } from "lucide-react";
import { TelephonyPageHeader, ContentRegion } from "@/features/telephony/components/telephony-shell";
import { GlassCard } from "@/components/ui/glass-card";
import {
  listPhoneNumbers,
  updatePhoneNumber,
  type PhoneNumberCallType,
  type PhoneNumberRecord,
} from "@/features/telephony/api/phone-numbers";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

const CALL_TYPE_OPTIONS: { value: PhoneNumberCallType; label: string }[] = [
  { value: "inbound", label: "Handle Inbound Calls" },
  { value: "outbound", label: "Handle Outbound Calls" },
  { value: "both", label: "Handle Both" },
];

export default function AgentMappingPage() {
  const t = useT();
  const [numbers, setNumbers] = useState<PhoneNumberRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([listPhoneNumbers(), listAgents({ pageSize: 100 })])
      .then(([numbers, agentsRes]) => {
        setNumbers(numbers);
        setAgents(agentsRes.agents);
      })
      .catch(() => {
        setNumbers([]);
        setAgents([]);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleAgentChange(number: PhoneNumberRecord, agentId: string) {
    setSavingId(number.id);
    const previous = number.agentId;
    setNumbers((prev) => prev.map((n) => (n.id === number.id ? { ...n, agentId: agentId || null } : n)));
    try {
      const updated = await updatePhoneNumber(number.id, { agentId: agentId || null });
      setNumbers((prev) => prev.map((n) => (n.id === number.id ? updated : n)));
    } catch {
      setNumbers((prev) => prev.map((n) => (n.id === number.id ? { ...n, agentId: previous } : n)));
    } finally {
      setSavingId(null);
    }
  }

  async function handleCallTypeChange(number: PhoneNumberRecord, callType: PhoneNumberCallType) {
    setSavingId(number.id);
    const previous = number.callType;
    setNumbers((prev) => prev.map((n) => (n.id === number.id ? { ...n, callType } : n)));
    try {
      const updated = await updatePhoneNumber(number.id, { callType });
      setNumbers((prev) => prev.map((n) => (n.id === number.id ? updated : n)));
    } catch {
      setNumbers((prev) => prev.map((n) => (n.id === number.id ? { ...n, callType: previous } : n)));
    } finally {
      setSavingId(null);
    }
  }

  async function handleEnabledChange(number: PhoneNumberRecord, enabled: boolean) {
    setSavingId(number.id);
    setNumbers((prev) => prev.map((n) => (n.id === number.id ? { ...n, enabled } : n)));
    try {
      const updated = await updatePhoneNumber(number.id, { enabled });
      setNumbers((prev) => prev.map((n) => (n.id === number.id ? updated : n)));
    } catch {
      setNumbers((prev) => prev.map((n) => (n.id === number.id ? { ...n, enabled: !enabled } : n)));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <>
      <TelephonyPageHeader title={t("telephony.agentMapping.title", "Agent Mapping")} />

      <ContentRegion className="p-6">
        {!loading && numbers.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <PhoneCall className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t(
                "telephony.agentMapping.emptyState",
                "No phone numbers yet — add one on the Phone Numbers tab first."
              )}
            </p>
          </div>
        ) : (
          <GlassCard className="flex flex-col divide-y divide-ink/10 p-0 dark:divide-white/10">
            <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-3 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              <span>{t("telephony.agentMapping.number", "Phone Number")}</span>
              <span>{t("telephony.agentMapping.agent", "Assigned Agent")}</span>
              <span>{t("telephony.agentMapping.type", "Type")}</span>
              <span>{t("telephony.agentMapping.enabled", "Enabled")}</span>
            </div>
            {numbers.map((number) => (
              <div key={number.id} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-3 px-5 py-4">
                <div>
                  <p className="font-mono text-sm font-medium text-ink dark:text-ink-dark">{number.number}</p>
                  {number.label && <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{number.label}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={number.agentId ?? ""}
                    onChange={(e) => handleAgentChange(number, e.target.value)}
                    className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                  >
                    <option value="">{t("telephony.agentMapping.selectAgent", "No agent — won't answer calls")}</option>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name}
                      </option>
                    ))}
                  </select>
                  {savingId === number.id && <Loader2 size={14} className="shrink-0 animate-spin text-ink-muted" />}
                </div>
                <select
                  value={number.callType}
                  onChange={(e) => handleCallTypeChange(number, e.target.value as PhoneNumberCallType)}
                  className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                >
                  {CALL_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(`telephony.agentMapping.callType.${opt.value}`, opt.label)}
                    </option>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    checked={number.enabled}
                    onChange={(e) => handleEnabledChange(number, e.target.checked)}
                    className="h-4 w-4 rounded accent-accent-teal-500"
                  />
                </label>
              </div>
            ))}
          </GlassCard>
        )}
      </ContentRegion>
    </>
  );
}
