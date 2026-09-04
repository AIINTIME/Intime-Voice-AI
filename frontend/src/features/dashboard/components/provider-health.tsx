"use client";

import { GlassCard } from "@/components/ui/glass-card";
import { StatusPill } from "@/components/ui/status-pill";
import { providerHealth } from "@/features/dashboard/data/dashboard";
import { useT } from "@/lib/i18n/language-provider";

export function ProviderHealth() {
  const t = useT();
  return (
    <GlassCard className="flex h-full flex-col p-5">
      <h3 className="font-display text-base font-bold text-ink dark:text-ink-dark">
        {t("dashboard.providerHealth.title", "Provider & Fallback Health")}
      </h3>
      <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
        {providerHealth.map((p) => (
          <div
            key={p.layer}
            className="flex items-center justify-between rounded-2xl bg-base/60 px-4 py-3 dark:bg-white/5"
          >
            <div>
              <p className="text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
                {p.layer}
              </p>
              <p className="text-sm font-semibold text-ink dark:text-ink-dark">
                {p.status === "primary" ? p.primary : p.fallback}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <StatusPill status={p.status === "primary" ? "success" : "warning"}>
                {p.status === "primary"
                  ? t("dashboard.providerHealth.primaryActive", "Primary Active")
                  : t("dashboard.providerHealth.fallbackActive", "Fallback Active")}
              </StatusPill>
              <span className="text-[11px] text-ink-muted dark:text-ink-dark-muted">
                {p.latency} · {p.uptime} {t("dashboard.providerHealth.uptime", "uptime")}
              </span>
            </div>
          </div>
        ))}
      </div>
    </GlassCard>
  );
}
