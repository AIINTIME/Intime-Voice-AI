import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { SettingsSection } from "@/components/settings/settings-section";
import {
  SettingsTable,
  SettingsTableRow,
  SettingsTableCell,
} from "@/components/settings/settings-table";
import { connectorsSummary, type ConnectorSummary } from "@/lib/mock-data";

const statusVariant: Record<ConnectorSummary["status"], "success" | "warning" | "danger"> = {
  connected: "success",
  degraded: "warning",
  disconnected: "danger",
};

export function ConnectorsPluginsTab() {
  return (
    <SettingsSection
      title="Connectors & plugins"
      description="Read-only status across CRM, Omnichannel, Secondary Carrier, and MCP. Manage each from its owning page."
      bodyClassName="flex min-h-0 flex-col"
    >
      <SettingsTable
        columns={[
          { key: "connector", label: "Connector", width: "30%" },
          { key: "type", label: "Type", width: "20%" },
          { key: "status", label: "Status", width: "18%" },
          { key: "checked", label: "Last Checked", width: "16%" },
          { key: "action", label: "", width: "16%", align: "right" },
        ]}
      >
        {connectorsSummary.map((c) => (
          <SettingsTableRow key={c.name}>
            <SettingsTableCell>{c.name}</SettingsTableCell>
            <SettingsTableCell muted>{c.type}</SettingsTableCell>
            <SettingsTableCell>
              <StatusPill status={statusVariant[c.status]}>{c.status}</StatusPill>
            </SettingsTableCell>
            <SettingsTableCell muted>{c.lastChecked}</SettingsTableCell>
            <SettingsTableCell align="right">
              <Link
                href={c.manageHref}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent-deepblue-600 hover:underline dark:text-accent-deepblue-400"
              >
                Manage <ArrowUpRight size={12} />
              </Link>
            </SettingsTableCell>
          </SettingsTableRow>
        ))}
      </SettingsTable>
    </SettingsSection>
  );
}
