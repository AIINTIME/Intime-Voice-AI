"use client";

import { Globe2, PhoneCall, PhoneOff, PhoneIncoming } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import type { CountryVolumeItem } from "@/features/dashboard/api/dashboard";
import { useT } from "@/lib/i18n/language-provider";

export function CountryDetailPanel({ selected, countryData }: { selected: string | null; countryData: CountryVolumeItem[] }) {
  const t = useT();
  const data = selected
    ? countryData.find((c) => c.country === selected)
    : undefined;

  if (!selected) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-base shadow-neu-raised-sm dark:bg-base-dark dark:shadow-neu-raised-dark">
          <Globe2 size={22} className="text-accent-violet-500" />
        </div>
        <div>
          <p className="text-sm font-medium text-ink dark:text-ink-dark">
            {t("dashboard.countryDetailPanel.noSelection", "No country selected")}
          </p>
          <p className="mt-1 max-w-[220px] text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "dashboard.countryDetailPanel.noSelectionHint",
              "Drag the globe and click any country to see its disposition breakdown here."
            )}
          </p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
        <p className="text-sm font-medium text-ink dark:text-ink-dark">{selected}</p>
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {t("dashboard.countryDetailPanel.noData", "No call data recorded for this country yet.")}
        </p>
      </div>
    );
  }

  const rows = [
    { label: t("dashboard.countryDetailPanel.totalCalls", "Total Calls"), value: data.calls, icon: PhoneCall, tone: "text-accent-blue-500" },
    { label: t("dashboard.countryDetailPanel.answered", "Answered"), value: data.answered, icon: PhoneIncoming, tone: "text-status-success" },
    { label: t("dashboard.countryDetailPanel.dropped", "Dropped"), value: data.dropped, icon: PhoneOff, tone: "text-status-danger" },
  ];

  const chartData = [
    { name: t("dashboard.countryDetailPanel.qualifiedLead", "Qualified Lead"), value: data.qualifiedLead, color: "#3B9EFF" },
    { name: t("dashboard.countryDetailPanel.followUpNeeded", "Follow-up Needed"), value: data.followUpNeeded, color: "#7C5CFC" },
    { name: t("dashboard.countryDetailPanel.voicemail", "Voicemail"), value: data.voicemail, color: "#F5B94D" },
    { name: t("dashboard.countryDetailPanel.notInterested", "Not Interested"), value: data.notInterested, color: "#34D399" },
    { name: t("dashboard.countryDetailPanel.dropped", "Dropped"), value: data.dropped, color: "#F87171" },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-hidden">
      <div>
        <h3 className="font-display text-base font-bold text-ink dark:text-ink-dark">
          {t("dashboard.countryDetailPanel.title", "Disposition Breakdown")}
        </h3>
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {data.country}
        </p>
      </div>

      <div className="h-32 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              innerRadius="55%"
              outerRadius="80%"
              paddingAngle={3}
              cornerRadius={6}
              stroke="none"
            >
              {chartData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                borderRadius: 12,
                border: "1px solid rgba(124,92,252,0.15)",
                background: "rgba(255,255,255,0.92)",
                backdropFilter: "blur(8px)",
                fontSize: 12,
              }}
            />
            <Legend
              layout="vertical"
              verticalAlign="middle"
              align="right"
              iconType="circle"
              iconSize={7}
              wrapperStyle={{ fontSize: 10, lineHeight: "16px" }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="flex shrink-0 flex-col gap-1.5">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between rounded-2xl bg-base/60 px-4 py-1.5 dark:bg-white/5"
          >
            <div className="flex items-center gap-2">
              <row.icon size={13} className={row.tone} />
              <span className="text-[11px] font-medium text-ink-muted dark:text-ink-dark-muted">
                {row.label}
              </span>
            </div>
            <span className="font-display text-sm font-bold text-ink dark:text-ink-dark">
              {row.value.toLocaleString()}
            </span>
          </div>
        ))}
      </div>

      <div className="shrink-0 rounded-2xl bg-gradient-accent-soft px-4 py-2">
        <p className="text-[11px] font-medium text-accent-violet-600 dark:text-accent-blue-300">
          {t("dashboard.countryDetailPanel.successRate", "Success Rate")}
        </p>
        <p className="font-display text-base font-bold text-ink dark:text-ink-dark">
          {data.successRate}%
        </p>
      </div>
    </div>
  );
}
