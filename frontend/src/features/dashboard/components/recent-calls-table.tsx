"use client";

import { GlassCard } from "@/components/ui/glass-card";
import { StatusPill } from "@/components/ui/status-pill";
import { recentCalls, type Disposition } from "@/features/dashboard/data/dashboard";
import { useT } from "@/lib/i18n/language-provider";

const dispositionStatus: Record<
  Disposition,
  "success" | "warning" | "danger" | "neutral" | "info"
> = {
  "Qualified Lead": "success",
  "Follow-up Needed": "info",
  "Not Interested": "neutral",
  Voicemail: "warning",
  "No Answer": "danger",
};

export function RecentCallsTable() {
  const t = useT();
  return (
    <GlassCard className="flex min-h-0 flex-1 flex-col p-0">
      <div className="flex shrink-0 items-center justify-between px-6 pt-5">
        <h3 className="font-display text-base font-bold text-ink dark:text-ink-dark">
          {t("dashboard.recentCallsTable.title", "Recent Calls")}
        </h3>
        <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {t("dashboard.recentCallsTable.callsCount", "{count} calls").replace(
            "{count}",
            String(recentCalls.length)
          )}
        </span>
      </div>

      <div className="scrollbar-thin mt-3 min-h-0 flex-1 overflow-y-auto px-6 pb-5">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-white/85 backdrop-blur dark:bg-[#161B2E]/90">
            <tr className="text-left text-xs text-ink-muted dark:text-ink-dark-muted">
              <th className="pb-2 pr-4 font-medium">{t("dashboard.recentCallsTable.caller", "Caller")}</th>
              <th className="pb-2 pr-4 font-medium">{t("dashboard.recentCallsTable.agent", "Agent")}</th>
              <th className="pb-2 pr-4 font-medium">{t("dashboard.recentCallsTable.duration", "Duration")}</th>
              <th className="pb-2 pr-4 font-medium">{t("dashboard.recentCallsTable.disposition", "Disposition")}</th>
              <th className="pb-2 font-medium">{t("dashboard.recentCallsTable.time", "Time")}</th>
            </tr>
          </thead>
          <tbody>
            {recentCalls.map((call) => (
              <tr
                key={call.id}
                className="border-t border-ink/10 transition-colors duration-150 hover:bg-accent-blue-50/50 dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="py-2.5 pr-4 font-medium text-ink dark:text-ink-dark">
                  {call.caller}
                </td>
                <td className="py-2.5 pr-4 text-ink-muted dark:text-ink-dark-muted">
                  {call.agent}
                </td>
                <td className="py-2.5 pr-4 text-ink-muted dark:text-ink-dark-muted">
                  {call.duration}
                </td>
                <td className="py-2.5 pr-4">
                  <StatusPill status={dispositionStatus[call.disposition]}>
                    {call.disposition}
                  </StatusPill>
                </td>
                <td className="py-2.5 text-ink-muted dark:text-ink-dark-muted">
                  {call.time}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </GlassCard>
  );
}
