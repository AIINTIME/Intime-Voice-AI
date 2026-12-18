"use client";

import { GlassCard } from "@/components/ui/glass-card";
import { useT } from "@/lib/i18n/language-provider";

/** No billing data is connected yet, so the tab is one card that says so. When a billing API exists, build the usage and invoice views here. */
export function BillingUsageTab() {
  const t = useT();
  return (
    <GlassCard className="flex min-h-0 flex-1 items-center justify-center p-6 max-sm:p-6">
      <p className="text-sm font-medium text-ink-muted">{t("settings.billingUsage.empty", "No billing yet")}</p>
    </GlassCard>
  );
}
