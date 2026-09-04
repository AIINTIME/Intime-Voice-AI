"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { SettingsSection } from "@/features/settings/components/settings-section";
import {
  SettingsTable,
  SettingsTableRow,
  SettingsTableCell,
} from "@/features/settings/components/settings-table";
import { connectorsSummary, type ConnectorSummary } from "@/features/settings/data/settings";
import { useT } from "@/lib/i18n/language-provider";

const statusVariant: Record<ConnectorSummary["status"], "success" | "warning" | "danger"> = {
  connected: "success",
  degraded: "warning",
  disconnected: "danger",
};

export function ConnectorsPluginsTab() {
  const t = useT();
  return (
    <SettingsSection
      title={t("settings.connectorsPlugins.title", "Connectors & plugins")}
      description={t(
        "settings.connectorsPlugins.description",
        "Read-only status across CRM, Omnichannel, Secondary Carrier, and MCP. Manage each from its owning page."
      )}
      bodyClassName="flex min-h-0 flex-col"
    >
      <SettingsTable
        columns={[
          { key: "connector", label: t("settings.connectorsPlugins.columns.connector", "Connector"), width: "30%" },
          { key: "type", label: t("settings.connectorsPlugins.columns.type", "Type"), width: "20%" },
          { key: "status", label: t("settings.connectorsPlugins.columns.status", "Status"), width: "18%" },
          { key: "checked", label: t("settings.connectorsPlugins.columns.lastChecked", "Last Checked"), width: "16%" },
          { key: "action", label: "", width: "16%", align: "right" },
        ]}
      >
        {connectorsSummary.map((c) => (
          <SettingsTableRow key={c.name}>
            <SettingsTableCell>{c.name}</SettingsTableCell>
            <SettingsTableCell muted>{c.type}</SettingsTableCell>
            <SettingsTableCell>
              <StatusPill status={statusVariant[c.status]}>
                {t(`settings.connectorsPlugins.status.${c.status}`, c.status)}
              </StatusPill>
            </SettingsTableCell>
            <SettingsTableCell muted>{c.lastChecked}</SettingsTableCell>
            <SettingsTableCell align="right">
              <Link
                href={c.manageHref}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent-deepblue-600 hover:underline dark:text-accent-deepblue-400"
              >
                {t("settings.connectorsPlugins.manage", "Manage")} <ArrowUpRight size={12} />
              </Link>
            </SettingsTableCell>
          </SettingsTableRow>
        ))}
      </SettingsTable>
    </SettingsSection>
  );
}
