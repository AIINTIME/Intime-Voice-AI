import { Download } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusPill } from "@/components/ui/status-pill";
import { SettingsSection } from "@/components/settings/settings-section";
import {
  SettingsTable,
  SettingsTableRow,
  SettingsTableCell,
} from "@/components/settings/settings-table";
import {
  billingUsageStrip,
  billingUsageByProvider,
  invoices,
} from "@/lib/mock-data";

const strip = [
  { label: "Total Minutes", value: billingUsageStrip.totalMinutes },
  { label: "Estimated Cost", value: billingUsageStrip.estimatedCost },
  { label: "Days Left in Period", value: String(billingUsageStrip.daysLeftInPeriod) },
];

export function BillingUsageTab() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scrollbar-thin">
      <div className="grid shrink-0 grid-cols-3 gap-4">
        {strip.map((s) => (
          <GlassCard key={s.label} className="p-5">
            <p className="text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{s.label}</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">{s.value}</p>
          </GlassCard>
        ))}
      </div>

      <SettingsSection
        title="Usage by provider"
        description="Current period — Vobiz, Sarvam, ElevenLabs, and LLM providers billed separately."
        bodyClassName="flex min-h-0 flex-col"
      >
        <SettingsTable
          columns={[
            { key: "provider", label: "Provider", width: "34%" },
            { key: "metric", label: "Metric", width: "18%" },
            { key: "usage", label: "Usage", width: "24%" },
            { key: "cost", label: "Estimated Cost", width: "24%", align: "right" },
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

      <SettingsSection title="Invoice history" bodyClassName="flex min-h-0 flex-col">
        <SettingsTable
          columns={[
            { key: "period", label: "Period", width: "34%" },
            { key: "amount", label: "Amount", width: "22%" },
            { key: "status", label: "Status", width: "22%" },
            { key: "action", label: "", width: "22%", align: "right" },
          ]}
        >
          {invoices.map((inv) => (
            <SettingsTableRow key={inv.id}>
              <SettingsTableCell>{inv.period}</SettingsTableCell>
              <SettingsTableCell muted>{inv.amount}</SettingsTableCell>
              <SettingsTableCell>
                <StatusPill status={inv.status === "paid" ? "success" : "warning"}>
                  {inv.status}
                </StatusPill>
              </SettingsTableCell>
              <SettingsTableCell align="right">
                <a
                  href={inv.pdfUrl}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-deepblue-600 hover:underline dark:text-accent-deepblue-400"
                >
                  <Download size={13} /> Download
                </a>
              </SettingsTableCell>
            </SettingsTableRow>
          ))}
        </SettingsTable>
      </SettingsSection>
    </div>
  );
}
