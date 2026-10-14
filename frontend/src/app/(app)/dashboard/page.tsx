"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Calendar, Check, ChevronDown } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { GlassCard } from "@/components/ui/glass-card";
import { KpiTable } from "@/features/dashboard/components/kpi-table";
import { CallVolumeChart } from "@/features/dashboard/components/call-volume-chart";
import { CountryDetailPanel } from "@/features/dashboard/components/country-detail-panel";
import { getDashboardKpis, getCallVolume, getCountryVolume, type DashboardKpis, type CallVolumePoint, type CountryVolumeItem } from "@/features/dashboard/api/dashboard";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const dateRangePresets: { key: number | null; label: string }[] = [
  { key: 1, label: "Today" },
  { key: 7, label: "Last 7 days" },
  { key: 30, label: "Last 30 days" },
  { key: 90, label: "Last 90 days" },
  { key: null, label: "All Time" },
];

const InteractiveGlobe = dynamic(
  () => import("@/features/dashboard/components/interactive-globe").then((m) => m.InteractiveGlobe),
  { ssr: false }
);

const EMPTY_KPIS: DashboardKpis = {
  totalCalls: 0,
  totalBilledDurationMin: 0,
  totalContactsCreated: 0,
  successRate: 0,
  dials: 0,
  connects: 0,
  connectRate: 0,
  voicemails: 0,
  outreaches: 0,
  reached: 0,
  reachRate: 0,
  qualifiedLeads: 0,
  received: 0,
  answered: 0,
  answerRate: 0,
  missed: 0,
};

export default function DashboardPage() {
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const [kpis, setKpis] = useState<DashboardKpis>(EMPTY_KPIS);
  const [callVolume, setCallVolume] = useState<CallVolumePoint[]>([]);
  const [countryData, setCountryData] = useState<CountryVolumeItem[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [dateRange, setDateRange] = useState<number | null>(7);
  const [agentId, setAgentId] = useState<string | null>(null);
  const t = useT();

  useEffect(() => {
    listAgents({ pageSize: 100 }).then((res) => setAgents(res.agents)).catch(() => setAgents([]));
  }, []);

  useEffect(() => {
    getDashboardKpis(dateRange, agentId).then(setKpis).catch(() => setKpis(EMPTY_KPIS));
    getCallVolume(agentId).then((res) => setCallVolume(res.data)).catch(() => setCallVolume([]));
    getCountryVolume(dateRange, agentId).then((res) => setCountryData(res.countries)).catch(() => setCountryData([]));
  }, [dateRange, agentId]);

  function fmtRangeLabel(days: number | null) {
    if (days === null) return "All Time";
    if (days === 1) return "Today";
    return `Last ${days} days`;
  }

  return (
    <div
      className="contents"
      style={
        {
          "--font-merriweather": "var(--font-montserrat)",
          "--font-inter": "var(--font-montserrat)",
        } as React.CSSProperties
      }
    >
      <TopBar
        title={t("dashboard.title", "Dashboard")}
        subtitle={t("dashboard.subtitle", "Live overview of your voice AI operations")}
        actions={
          <>
            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
                <Calendar size={15} />
                <span>{fmtRangeLabel(dateRange)}</span>
                <ChevronDown size={14} />
              </summary>
              <div className="absolute right-0 top-full z-20 mt-2 w-56 rounded-xl border border-ink/10 bg-white p-2 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
                {dateRangePresets.map((preset) => (
                  <button
                    key={String(preset.key)}
                    onClick={(e) => {
                      setDateRange(preset.key);
                      (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink/5 dark:hover:bg-white/5",
                      dateRange === preset.key ? "font-semibold text-ink dark:text-ink-dark" : "text-ink-muted dark:text-ink-dark-muted"
                    )}
                  >
                    {dateRange === preset.key && <Check size={13} className="text-accent-blue-500" />}
                    {preset.label}
                  </button>
                ))}
              </div>
            </details>

            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
                <span>{agentId ? agents.find((a) => a.id === agentId)?.name ?? "Agent" : "All Agents"}</span>
                <ChevronDown size={14} />
              </summary>
              <div className="absolute right-0 top-full z-20 mt-2 w-56 max-h-72 overflow-y-auto rounded-xl border border-ink/10 bg-white p-2 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
                <button
                  onClick={(e) => {
                    setAgentId(null);
                    (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink/5 dark:hover:bg-white/5",
                    agentId === null ? "font-semibold text-ink dark:text-ink-dark" : "text-ink-muted dark:text-ink-dark-muted"
                  )}
                >
                  {agentId === null && <Check size={13} className="text-accent-blue-500" />}
                  All Agents
                </button>
                {agents.map((a) => (
                  <button
                    key={a.id}
                    onClick={(e) => {
                      setAgentId(a.id);
                      (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink/5 dark:hover:bg-white/5",
                      agentId === a.id ? "font-semibold text-ink dark:text-ink-dark" : "text-ink-muted dark:text-ink-dark-muted"
                    )}
                  >
                    {agentId === a.id && <Check size={13} className="text-accent-blue-500" />}
                    {a.name}
                  </button>
                ))}
              </div>
            </details>
          </>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 bg-gradient-hero bg-base p-6 dark:bg-gradient-hero-dark dark:bg-base-dark">
        {/* KPI table */}
        <div className="shrink-0">
          <KpiTable data={kpis} />
        </div>

        {/* Charts row — fills remaining space */}
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="flex min-h-0 min-w-0 flex-col gap-4 xl:col-span-1">
            <GlassCard className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-2 border-ink/30 p-5 dark:border-white/25">
              <div className="pointer-events-none absolute inset-0 bg-grid-pattern bg-grid-sm [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_85%)] dark:bg-grid-pattern-dark" />
              <h3 className="relative font-display text-base font-bold text-ink dark:text-ink-dark">
                {t("dashboard.callVolume.title", "Call Volume")}
              </h3>
              <p className="relative text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("dashboard.callVolume.subtitle", "Inbound vs. outbound, last 24h")}
              </p>
              <div className="relative mt-3 min-h-0 flex-1">
                <CallVolumeChart data={callVolume} />
              </div>
            </GlassCard>
          </div>

          <div className="flex min-h-0 min-w-0 flex-col gap-4 xl:col-span-2">
            <GlassCard className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-2 border-ink/30 p-5 dark:border-white/25">
              <div className="pointer-events-none absolute inset-0 bg-grid-pattern bg-grid-sm [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_85%)] dark:bg-grid-pattern-dark" />
              <h3 className="relative font-display text-base font-bold text-ink dark:text-ink-dark">
                {t("dashboard.globalDistribution.title", "Global Call Distribution")}
              </h3>
              <p className="relative text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("dashboard.globalDistribution.subtitle", "Drag to rotate — click a country for its disposition breakdown")}
              </p>
              <div className="relative mt-3 flex min-h-0 flex-1 gap-4 rounded-2xl bg-base/40 p-3 dark:bg-white/[0.03]">
                <div className="min-h-0 min-w-0 flex-1">
                  <InteractiveGlobe selected={selectedCountry} onSelect={setSelectedCountry} countryData={countryData} />
                </div>
                <div className="flex min-h-0 w-[260px] shrink-0 flex-col">
                  <CountryDetailPanel selected={selectedCountry} countryData={countryData} />
                </div>
              </div>
            </GlassCard>
          </div>
        </div>
      </div>
    </div>
  );
}
