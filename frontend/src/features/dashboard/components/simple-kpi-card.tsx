import {
  Phone,
  PhoneOutgoing,
  PhoneIncoming,
  PhoneCall,
  PhoneMissed,
  Percent,
  Voicemail,
  CheckCircle2,
  Timer,
  Users,
  Info,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";

const iconMap = {
  Phone,
  PhoneOutgoing,
  PhoneIncoming,
  PhoneCall,
  PhoneMissed,
  Percent,
  Voicemail,
  CheckCircle2,
  Timer,
  Users,
};

export type SimpleKpi = {
  label: string;
  value: string;
  icon: keyof typeof iconMap;
};

export function SimpleKpiCard({
  kpi,
  size = "default",
}: {
  kpi: SimpleKpi;
  size?: "default" | "hero";
}) {
  const Icon = iconMap[kpi.icon];

  return (
    <GlassCard className="flex items-center gap-3 p-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-base shadow-neu-raised-sm dark:bg-base-dark dark:shadow-neu-raised-dark">
        <Icon size={14} strokeWidth={2} />
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1 truncate text-[11px] font-medium text-ink-muted dark:text-ink-dark-muted">
          {kpi.label}
          <Info size={11} className="shrink-0 text-ink-muted/60 dark:text-ink-dark-muted/60" />
        </span>
        <p
          className={cn(
            "font-display font-bold leading-tight text-ink dark:text-ink-dark",
            size === "hero" ? "text-xl" : "text-lg"
          )}
        >
          {kpi.value}
        </p>
      </div>
    </GlassCard>
  );
}
