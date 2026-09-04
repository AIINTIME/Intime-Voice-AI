import {
  Phone,
  PhoneIncoming,
  Bot,
  ShieldAlert,
  Timer,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { IconChip } from "@/components/ui/icon-chip";
import { Sparkline } from "@/features/dashboard/components/sparkline";
import { cn } from "@/lib/utils";
import type { kpis } from "@/features/dashboard/data/dashboard";

const iconMap = {
  Phone,
  PhoneIncoming,
  Bot,
  ShieldAlert,
  Timer,
  Wallet,
};

type Kpi = (typeof kpis)[number];

export function KpiCard({ kpi }: { kpi: Kpi }) {
  const Icon = iconMap[kpi.icon];
  const sparkColor = kpi.trendUp ? "#3B9EFF" : "#F87171";

  return (
    <GlassCard className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between">
        <IconChip icon={Icon} size={18} className="h-9 w-9 text-accent-violet-500 dark:text-white" />
        <span
          className={cn(
            "flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold",
            kpi.trendUp
              ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
              : "bg-status-danger-bg text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger"
          )}
        >
          {kpi.trendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
          {kpi.trend}
        </span>
      </div>

      <div>
        <p className="font-display text-2xl font-bold text-ink dark:text-ink-dark">
          {kpi.value}
        </p>
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{kpi.label}</p>
      </div>

      <div className="h-8 w-full">
        <Sparkline data={kpi.spark} color={sparkColor} />
      </div>
    </GlassCard>
  );
}
