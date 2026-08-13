"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { TopBar } from "@/components/top-bar";
import { GlassCard } from "@/components/ui/glass-card";
import { KpiTable } from "@/components/dashboard/kpi-table";
import { CallVolumeChart } from "@/components/dashboard/call-volume-chart";
import { CountryDetailPanel } from "@/components/dashboard/country-detail-panel";
import { useT } from "@/lib/i18n/language-provider";

const InteractiveGlobe = dynamic(
  () => import("@/components/dashboard/interactive-globe").then((m) => m.InteractiveGlobe),
  { ssr: false }
);

export default function DashboardPage() {
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const t = useT();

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
        showDateRange
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 bg-gradient-hero bg-base p-6 dark:bg-gradient-hero-dark dark:bg-base-dark">
        {/* KPI table */}
        <div className="shrink-0">
          <KpiTable />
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
                <CallVolumeChart />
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
                  <InteractiveGlobe selected={selectedCountry} onSelect={setSelectedCountry} />
                </div>
                <div className="flex min-h-0 w-[260px] shrink-0 flex-col">
                  <CountryDetailPanel selected={selectedCountry} />
                </div>
              </div>
            </GlassCard>
          </div>
        </div>
      </div>
    </div>
  );
}
