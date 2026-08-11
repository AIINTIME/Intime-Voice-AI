"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import {
  SettingsTable,
  SettingsTableRow,
  SettingsTableCell,
} from "@/components/settings/settings-table";
import { FormField, TextInput, Toggle } from "@/components/settings/form-field";
import { SettingsSection, SaveButton } from "@/components/settings/settings-section";
import { securityConfig, activeSessions } from "@/lib/mock-data";

export function SecurityTab() {
  const [mfaRequired, setMfaRequired] = useState(securityConfig.mfaRequired);
  const [ssoEnabled, setSsoEnabled] = useState(securityConfig.ssoEnabled);
  const [ssoProvider, setSsoProvider] = useState(securityConfig.ssoProvider);
  const [ssoMetadataUrl, setSsoMetadataUrl] = useState(securityConfig.ssoMetadataUrl);
  const [sessionTimeout, setSessionTimeout] = useState(String(securityConfig.sessionTimeoutMinutes));
  const [ipAllowlist, setIpAllowlist] = useState(securityConfig.ipAllowlist);
  const [newCidr, setNewCidr] = useState("");
  const [saved, setSaved] = useState(false);
  const [sessions, setSessions] = useState(activeSessions);

  const addCidr = () => {
    if (!newCidr.trim()) return;
    setIpAllowlist((prev) => [...prev, newCidr.trim()]);
    setNewCidr("");
  };

  const removeCidr = (cidr: string) => {
    setIpAllowlist((prev) => prev.filter((c) => c !== cidr));
  };

  const revoke = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scrollbar-thin">
      <SettingsSection title="Access policy" description="MFA, SSO, session, and network controls for this org.">
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
            <div>
              <p className="text-sm font-medium text-ink dark:text-ink-dark">
                Require MFA for all users in this org
              </p>
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                Baseline for multi-tenant access to recorded voice data and DPDP-relevant PII.
              </p>
            </div>
            <Toggle checked={mfaRequired} onChange={setMfaRequired} />
          </div>

          <div className="rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-ink dark:text-ink-dark">Single Sign-On</p>
              <Toggle checked={ssoEnabled} onChange={setSsoEnabled} />
            </div>
            {ssoEnabled && (
              <div className="mt-4 grid grid-cols-2 gap-4">
                <FormField label="Provider">
                  <TextInput value={ssoProvider} onChange={setSsoProvider} placeholder="Okta, Azure AD…" />
                </FormField>
                <FormField label="Metadata URL">
                  <TextInput value={ssoMetadataUrl} onChange={setSsoMetadataUrl} placeholder="https://…" />
                </FormField>
              </div>
            )}
          </div>

          <div className="grid max-w-md grid-cols-1 gap-4">
            <FormField label="Session Timeout (minutes)">
              <TextInput type="number" value={sessionTimeout} onChange={setSessionTimeout} />
            </FormField>
          </div>

          <FormField label="IP Allowlist" hint="CIDR ranges permitted to access this org.">
            <div className="flex flex-wrap gap-2">
              {ipAllowlist.map((cidr) => (
                <span
                  key={cidr}
                  className="flex items-center gap-1.5 rounded-lg bg-base px-2.5 py-1.5 text-xs font-medium text-ink shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
                >
                  {cidr}
                  <button onClick={() => removeCidr(cidr)} aria-label={`Remove ${cidr}`}>
                    <X size={12} className="text-ink-muted hover:text-status-danger dark:text-ink-dark-muted" />
                  </button>
                </span>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <TextInput value={newCidr} onChange={setNewCidr} placeholder="e.g. 203.0.113.0/24" />
              <button
                onClick={addCidr}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark"
              >
                <Plus size={13} /> Add
              </button>
            </div>
          </FormField>

          <div className="flex items-center gap-3">
            <SaveButton onClick={handleSave} saved={saved} />
          </div>
        </div>
      </SettingsSection>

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
