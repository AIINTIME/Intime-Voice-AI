"use client";

import { Download } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusPill } from "@/components/ui/status-pill";
import { SettingsSection } from "@/features/settings/components/settings-section";
import {
  SettingsTable,
  SettingsTableRow,
  SettingsTableCell,
} from "@/features/settings/components/settings-table";
import {
  billingUsageStrip,
  billingUsageByProvider,
  invoices,
} from "@mock/settings/settings";
import { useT } from "@/lib/i18n/language-provider";

export function BillingUsageTab() {
  const t = useT();

  const strip = [
    { labelKey: "settings.billingUsage.totalMinutes", label: "Total Minutes", value: billingUsageStrip.totalMinutes },
    { labelKey: "settings.billingUsage.estimatedCost", label: "Estimated Cost", value: billingUsageStrip.estimatedCost },
    {
      labelKey: "settings.billingUsage.daysLeftInPeriod",
      label: "Days Left in Period",
      value: String(billingUsageStrip.daysLeftInPeriod),
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scrollbar-thin">
      <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {strip.map((s) => (
          <GlassCard key={s.labelKey} className="p-5">
            <p className="text-xs font-medium text-ink-muted">{t(s.labelKey, s.label)}</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">{s.value}</p>
          </GlassCard>
        ))}
      </div>

      <SettingsSection
        title={t("settings.billingUsage.usageByProvider", "Usage by provider")}
        description={t(
          "settings.billingUsage.usageByProviderDescription",
          "Current period — Vobiz, Sarvam, ElevenLabs, and LLM providers billed separately."
        )}
        className="max-sm:shrink-0" bodyClassName="flex min-h-0 flex-col"
      >
        <SettingsTable
          columns={[
            { key: "provider", label: t("settings.billingUsage.columns.provider", "Provider"), width: "34%" },
            { key: "metric", label: t("settings.billingUsage.columns.metric", "Metric"), width: "18%" },
            { key: "usage", label: t("settings.billingUsage.columns.usage", "Usage"), width: "24%" },
            { key: "cost", label: t("settings.billingUsage.columns.estimatedCost", "Estimated Cost"), width: "24%", align: "right" },
          ]}
        >
          {billingUsageByProvider.map((row) => (
            <SettingsTableRow key={row.provider}>
              <SettingsTableCell>{row.provider}</SettingsTableCell>
              <SettingsTableCell muted>{row.metric}</SettingsTableCell>
              <SettingsTableCell muted>{row.usage}</SettingsTableCell>
              <SettingsTableCell align="right">{row.estimatedCost}</SettingsTableCell>
            </SettingsTableRow>
          ))}
        </SettingsTable>
      </SettingsSection>

      <SettingsSection title={t("settings.billingUsage.invoiceHistory", "Invoice history")} className="max-sm:shrink-0" bodyClassName="flex min-h-0 flex-col">
        <SettingsTable
          columns={[
            { key: "period", label: t("settings.billingUsage.columns.period", "Period"), width: "34%" },
            { key: "amount", label: t("settings.billingUsage.columns.amount", "Amount"), width: "22%" },
            { key: "status", label: t("settings.billingUsage.columns.status", "Status"), width: "22%" },
            { key: "action", label: "", width: "22%", align: "right" },
          ]}
        >
          {invoices.map((inv) => (
            <SettingsTableRow key={inv.id}>
              <SettingsTableCell>{inv.period}</SettingsTableCell>
              <SettingsTableCell muted>{inv.amount}</SettingsTableCell>
              <SettingsTableCell>
                <StatusPill status={inv.status === "paid" ? "success" : "warning"}>
                  {t(`settings.billingUsage.invoiceStatus.${inv.status}`, inv.status)}
                </StatusPill>
              </SettingsTableCell>
              <SettingsTableCell align="right">
                <a
                  href={inv.pdfUrl}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-deepblue-600 hover:underline max-sm:-my-2 max-sm:py-2.5"
                >
                  <Download size={13} /> {t("settings.billingUsage.download", "Download")}
                </a>
              </SettingsTableCell>
            </SettingsTableRow>
          ))}
        </SettingsTable>
      </SettingsSection>
    </div>
  );
}
