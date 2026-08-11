"use client";

import { useState } from "react";
import { Building2, CheckCircle2, ImageUp } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import {
  SettingsTable,
  SettingsTableRow,
  SettingsTableCell,
} from "@/components/settings/settings-table";
import { FormField, TextInput, Select } from "@/components/settings/form-field";
import { SettingsSection, SaveButton } from "@/components/settings/settings-section";
import { useSettings } from "@/lib/settings-context";
import { industryTypes, type IndustryType, type OrgStatus } from "@/lib/mock-data";

const statusVariant: Record<OrgStatus, "success" | "warning" | "neutral"> = {
  active: "success",
  onboarding: "warning",
  suspended: "neutral",
};

export function OrganizationTab() {
  const { orgs, activeOrgId, setActiveOrgId, activeOrg, setActiveOrgIndustry } = useSettings();
  const multiOrg = orgs.length > 1;
  const [viewingList, setViewingList] = useState(multiOrg);

  const [name, setName] = useState(activeOrg.name);
  const [industry, setIndustry] = useState<string>(activeOrg.industryType ?? "");
  const [timezone, setTimezone] = useState(activeOrg.timezone);
  const [registrationNo, setRegistrationNo] = useState(activeOrg.registrationNo);
  const [gstin, setGstin] = useState(activeOrg.gstin);
  const [pan, setPan] = useState(activeOrg.pan);
  const [registeredAddress, setRegisteredAddress] = useState(activeOrg.registeredAddress);
  const [confirmation, setConfirmation] = useState(false);

  const openOrg = (id: string) => {
    setActiveOrgId(id);
    setViewingList(false);
  };

  const handleSave = () => {
    const changed = industry && industry !== (activeOrg.industryType ?? "");
    if (changed) setActiveOrgIndustry(industry as IndustryType);
    setConfirmation(true);
    setTimeout(() => setConfirmation(false), 4000);
  };

  if (viewingList) {
    return (
      <SettingsSection
        title="Organizations"
        description="Every client org in the platform — HIT, PS Voice AI, AI For Everyone, and pending clients. Select one to edit."
      >
        <SettingsTable
          columns={[
            { key: "org", label: "Organization", width: "34%" },
            { key: "industry", label: "Industry", width: "22%" },
            { key: "status", label: "Status", width: "18%" },
            { key: "created", label: "Created", width: "26%" },
          ]}
        >
          {orgs.map((o) => (
            <SettingsTableRow key={o.id}>
              <SettingsTableCell>
                <button
                  onClick={() => openOrg(o.id)}
                  className="text-left font-medium text-ink hover:text-accent-deepblue-600 dark:text-ink-dark dark:hover:text-accent-deepblue-400"
                >
                  {o.name}
                </button>
              </SettingsTableCell>
              <SettingsTableCell muted>{o.industryType ?? "—"}</SettingsTableCell>
              <SettingsTableCell>
                <StatusPill status={statusVariant[o.status]}>{o.status}</StatusPill>
              </SettingsTableCell>
              <SettingsTableCell muted>{o.createdAt}</SettingsTableCell>
            </SettingsTableRow>
          ))}
        </SettingsTable>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      title="Organization"
      description="Your organization's identity and statutory registration. Appears on invoices and every record generated in the platform."
      action={
        multiOrg && (
          <button
            onClick={() => setViewingList(true)}
            className="text-xs font-medium text-accent-deepblue-600 hover:underline dark:text-accent-deepblue-400"
          >
            ← All organizations
          </button>
        )
      }
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="max-w-2xl">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-base shadow-neu-raised-sm dark:bg-base-dark dark:shadow-neu-raised-dark">
            <Building2 size={26} className="text-ink-muted dark:text-ink-dark-muted" />
          </div>
          <div>
            <button className="flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark">
              <ImageUp size={15} /> Upload logo
            </button>
            <p className="mt-1.5 text-[11px] text-ink-muted dark:text-ink-dark-muted">
              SVG or PNG · transparent · up to 1 MB.
            </p>
          </div>
        </div>

        <div className="mt-6 h-px bg-ink/10 dark:bg-white/10" />

        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5">
          <FormField label="Firm name" className="col-span-2">
            <TextInput value={name} onChange={setName} />
          </FormField>

          <FormField label="Firm registration no. (FRN)">
            <TextInput value={registrationNo} onChange={setRegistrationNo} placeholder="FRN-XXXX-YYYY-NNN" />
          </FormField>

          <FormField label="GSTIN">
            <TextInput value={gstin} onChange={setGstin} placeholder="22AAAAA0000A1Z5" />
          </FormField>

          <FormField label="PAN">
            <TextInput value={pan} onChange={setPan} placeholder="AAAAA0000A" />
          </FormField>

          <FormField label="Registered address">
            <TextInput value={registeredAddress} onChange={setRegisteredAddress} placeholder="Street, City, State, PIN" />
          </FormField>

          <FormField
            label="Industry"
            hint="Selecting this surfaces a platform-wide banner for whoever is working in this org."
          >
            <Select
              value={industry}
              onChange={setIndustry}
              options={[
                { label: "Select industry…", value: "" },
                ...industryTypes.map((i) => ({ label: i, value: i })),
              ]}
            />
          </FormField>

          <FormField label="Timezone">
            <TextInput value={timezone} onChange={setTimezone} />
          </FormField>

          <FormField label="Region" hint="Locked to India per DPDP — not editable here.">
            <TextInput value={activeOrg.region} disabled />
          </FormField>

          <FormField label="Status">
            <div>
              <StatusPill status={statusVariant[activeOrg.status]}>{activeOrg.status}</StatusPill>
            </div>
          </FormField>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          {confirmation && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-accent-deepblue-600 dark:text-accent-deepblue-400">
              <CheckCircle2 size={14} />
              Industry updated — this now shows across the platform.
            </span>
          )}
          <SaveButton onClick={handleSave} label="Review & save" />
        </div>
      </div>
    </SettingsSection>
  );
}
