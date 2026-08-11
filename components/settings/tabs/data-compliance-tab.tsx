"use client";

import { useState } from "react";
import Link from "next/link";
import { FormField, TextInput } from "@/components/settings/form-field";
import { SettingsSection, SaveButton } from "@/components/settings/settings-section";
import { dataComplianceConfig } from "@/lib/mock-data";

export function DataComplianceTab() {
  const [retentionDays, setRetentionDays] = useState(String(dataComplianceConfig.recordingRetentionDays));
  const [consentLanguage, setConsentLanguage] = useState(dataComplianceConfig.defaultConsentLanguage);
  const [dpdpEmail, setDpdpEmail] = useState(dataComplianceConfig.dpdpContactEmail);
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <SettingsSection
      title="Data compliance policy"
      description="Retention, consent, and residency policy — Evaluations → Compliance & Audit monitors live adherence to what's set here."
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="grid max-w-2xl grid-cols-2 gap-4">
        <FormField
          label="Recording Retention (days)"
          hint="Recordings past this age become eligible for deletion."
        >
          <TextInput type="number" value={retentionDays} onChange={setRetentionDays} />
        </FormField>

        <FormField label="Default Consent Language">
          <TextInput value={consentLanguage} onChange={setConsentLanguage} />
        </FormField>

        <FormField label="DPDP Contact Email" hint="Erasure requests get routed here.">
          <TextInput type="email" value={dpdpEmail} onChange={setDpdpEmail} />
        </FormField>

        <FormField label="Data Residency" hint="India-region hosting is an operational migration, not a settings toggle.">
          <TextInput value={dataComplianceConfig.dataResidencyRegion} disabled />
        </FormField>
      </div>

      <p className="mt-4 max-w-2xl text-xs text-ink-muted dark:text-ink-dark-muted">
        Retention Overdue items are tracked in{" "}
        <Link
          href="/evaluations/compliance-audit"
          className="font-medium text-accent-deepblue-600 hover:underline dark:text-accent-deepblue-400"
        >
          Evaluations → Compliance & Audit
        </Link>
        .
      </p>

      <div className="mt-6 flex items-center gap-3">
        <SaveButton onClick={handleSave} saved={saved} />
      </div>
    </SettingsSection>
  );
}
