"use client";

import { useState } from "react";
import {
  SettingsTable,
  SettingsTableRow,
  SettingsTableCell,
} from "@/components/settings/settings-table";
import { SettingsSection } from "@/components/settings/settings-section";
import { activeSessions } from "@/lib/mock-data";

export function SecurityTab() {
  const [sessions, setSessions] = useState(activeSessions);

  const revoke = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scrollbar-thin">
      <SettingsSection
        title="Active sessions"
        description="Devices currently signed in to this account."
        className="flex-1"
        bodyClassName="flex min-h-0 flex-col"
      >
        <SettingsTable
          columns={[
            { key: "device", label: "Device", width: "34%" },
            { key: "location", label: "Location", width: "24%" },
            { key: "active", label: "Last Active", width: "22%" },
            { key: "action", label: "", width: "20%", align: "right" },
          ]}
        >
          {sessions.map((s) => (
            <SettingsTableRow key={s.id}>
              <SettingsTableCell>{s.device}</SettingsTableCell>
              <SettingsTableCell muted>{s.location}</SettingsTableCell>
              <SettingsTableCell muted>{s.lastActive}</SettingsTableCell>
              <SettingsTableCell align="right">
                {s.isCurrent ? (
                  <span className="text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
                    this device
                  </span>
                ) : (
                  <button
                    onClick={() => revoke(s.id)}
                    className="text-xs font-medium text-status-danger-text hover:underline dark:text-status-danger"
                  >
                    Revoke
                  </button>
                )}
              </SettingsTableCell>
            </SettingsTableRow>
          ))}
        </SettingsTable>
      </SettingsSection>
    </div>
  );
}
