"use client";

import { useEffect, useState } from "react";
import { BarChart3, PhoneCall } from "lucide-react";
import { TabPanel, SectionHeading } from "./shared";
import { getAgentAnalytics, type AgentAnalytics } from "@/lib/api/agents";
import { useT } from "@/lib/i18n/language-provider";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AdvancedAnalyticsTab({ agentId }: { agentId: string }) {
  const t = useT();
  const [data, setData] = useState<AgentAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAgentAnalytics(agentId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [agentId]);

  return (
    <TabPanel>
      <SectionHeading icon={BarChart3}>{t("agentStudio.builder.tabs.advancedAnalytics.sectionTitle", "Advanced Analytics")}</SectionHeading>

      {loading ? (
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("common.loading", "Loading…")}</p>
      ) : !data || data.totalCalls === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-base py-10 text-center shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          <PhoneCall className="text-ink-muted dark:text-ink-dark-muted" size={24} />
          <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.builder.tabs.advancedAnalytics.noCalls", "No calls yet for this agent — analytics will populate once real calls start coming in.")}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.totalCalls", "Total Calls")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">{data.totalCalls}</p>
            </div>
            <div className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.answeredCalls", "Answered")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">{data.answeredCalls}</p>
            </div>
            <div className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.avgDuration", "Avg Duration")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">
                {data.avgDurationSec != null ? fmtDuration(data.avgDurationSec) : "—"}
              </p>
            </div>
          </div>

          {data.lastCallAt && (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.advancedAnalytics.lastCall", "Last call")}: {fmtDate(data.lastCallAt)}
            </p>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.advancedAnalytics.dispositionBreakdown", "Disposition Breakdown")}
            </p>
            <div className="flex flex-col divide-y divide-ink/5 rounded-xl bg-base shadow-neu-pressed dark:divide-white/5 dark:bg-base-dark dark:shadow-neu-pressed-dark">
              {Object.entries(data.dispositionBreakdown).map(([disposition, count]) => (
                <div key={disposition} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-ink dark:text-ink-dark">{disposition}</span>
                  <span className="font-mono text-ink-muted dark:text-ink-dark-muted">{count}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </TabPanel>
  );
}
