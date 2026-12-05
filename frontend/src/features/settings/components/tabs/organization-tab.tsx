"use client";

import { useState } from "react";
import { Building2, CheckCircle2, ImageUp } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { FormField, TextInput } from "@/features/settings/components/form-field";
import { SettingsSection, SaveButton } from "@/features/settings/components/settings-section";
import { useSettings } from "@/features/settings/context/settings-context";
import type { IndustryType, OrgStatus } from "@mock/settings/settings";
import { useAuth } from "@/lib/auth/auth-context";
import { useT } from "@/lib/i18n/language-provider";

const statusVariant: Record<OrgStatus, "success" | "warning" | "neutral"> = {
  active: "success",
  onboarding: "warning",
  suspended: "neutral",
};

export function OrganizationTab() {
  const t = useT();
  const { activeOrg, setActiveOrgIndustry } = useSettings();
  // The organization the person actually belongs to. Only an active organization can sign in, so its status is Active.
  const { user } = useAuth();
  const orgName = user?.tenant.name ?? activeOrg.name;

  const [name, setName] = useState(orgName);
  const [industry, setIndustry] = useState<string>(activeOrg.industryType ?? "");
  const [timezone, setTimezone] = useState(activeOrg.timezone);
  const [registrationNo, setRegistrationNo] = useState(activeOrg.registrationNo);
  const [gstin, setGstin] = useState(activeOrg.gstin);
  const [pan, setPan] = useState(activeOrg.pan);
  const [registeredAddress, setRegisteredAddress] = useState(activeOrg.registeredAddress);
  const [confirmation, setConfirmation] = useState(false);

  const handleSave = () => {
    const changed = industry && industry !== (activeOrg.industryType ?? "");
    if (changed) setActiveOrgIndustry(industry as IndustryType);
    setConfirmation(true);
    setTimeout(() => setConfirmation(false), 4000);
  };

  return (
    <SettingsSection
      title={t("settings.organization.title", "Organization")}
      description={t(
        "settings.organization.description",
        "Your organization's identity and statutory registration. Appears on invoices and every record generated in the platform."
      )}
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="max-w-2xl">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-base shadow-neu-raised-sm">
            <Building2 size={26} className="text-ink-muted" />
          </div>
          <div>
            <button className="flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink max-sm:min-h-10">
              <ImageUp size={15} /> {t("settings.organization.uploadLogo", "Upload logo")}
            </button>
            <p className="mt-1.5 text-[11px] text-ink-muted">
              {t("settings.organization.uploadLogoHint", "SVG or PNG · transparent · up to 1 MB.")}
            </p>
          </div>
        </div>

        <div className="mt-6 h-px bg-ink/10" />

        <div className="mt-6 grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
          <FormField label={t("settings.organization.firmName", "Firm name")} className="sm:col-span-2">
            <TextInput value={name} onChange={setName} disabled />
          </FormField>

          <FormField label={t("settings.organization.registrationNo", "Firm registration no. (FRN)")}>
            <TextInput value={registrationNo} onChange={setRegistrationNo} placeholder="FRN-XXXX-YYYY-NNN" />
          </FormField>

          <FormField label={t("settings.organization.gstin", "GSTIN")}>
            <TextInput value={gstin} onChange={setGstin} placeholder="22AAAAA0000A1Z5" />
          </FormField>

          <FormField label={t("settings.organization.pan", "PAN")}>
            <TextInput value={pan} onChange={setPan} placeholder="AAAAA0000A" />
          </FormField>

          <FormField label={t("settings.organization.registeredAddress", "Registered address")}>
            <TextInput value={registeredAddress} onChange={setRegisteredAddress} placeholder="Street, City, State, PIN" />
          </FormField>

          <FormField
            label={t("settings.organization.industry", "Industry")}
            hint={t("settings.organization.industryHint", "Surfaces a platform-wide banner for whoever is working in this org.")}
          >
            <TextInput value={industry} onChange={setIndustry} placeholder="e.g. Education" />
          </FormField>

          <FormField label={t("settings.organization.timezone", "Timezone")}>
            <TextInput value={timezone} onChange={setTimezone} />
          </FormField>

          <FormField
            label={t("settings.organization.region", "Region")}
            hint={t("settings.organization.regionHint", "Locked to India per DPDP — not editable here.")}
          >
            <TextInput value={activeOrg.region} disabled />
          </FormField>

          <FormField label={t("settings.organization.status", "Status")}>
            <div>
              <StatusPill status={statusVariant.active}>
                {t("settings.organization.statusValue.active", "active")}
              </StatusPill>
            </div>
          </FormField>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          {confirmation && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-accent-deepblue-600">
              <CheckCircle2 size={14} />
              {t("settings.organization.industryUpdated", "Industry updated — this now shows across the platform.")}
            </span>
          )}
          <SaveButton onClick={handleSave} label={t("settings.organization.reviewAndSave", "Review & save")} />
        </div>
      </div>
    </SettingsSection>
  );
}
