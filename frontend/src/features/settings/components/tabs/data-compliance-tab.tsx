"use client";

import { useState } from "react";
import Link from "next/link";
import { FormField, TextInput } from "@/features/settings/components/form-field";
import { SettingsSection, SaveButton } from "@/features/settings/components/settings-section";
import { dataComplianceConfig } from "@mock/settings/settings";
import { useT } from "@/lib/i18n/language-provider";

export function DataComplianceTab() {
  const t = useT();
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
      title={t("settings.dataCompliance.title", "Data compliance policy")}
      description={t(
        "settings.dataCompliance.description",
        "Retention, consent, and residency policy — Evaluations → Compliance & Audit monitors live adherence to what's set here."
      )}
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField
          label={t("settings.dataCompliance.retentionDays", "Recording Retention (days)")}
          hint={t("settings.dataCompliance.retentionDaysHint", "Recordings past this age become eligible for deletion.")}
        >
          <TextInput type="number" value={retentionDays} onChange={setRetentionDays} />
        </FormField>

        <FormField label={t("settings.dataCompliance.consentLanguage", "Default Consent Language")}>
          <TextInput value={consentLanguage} onChange={setConsentLanguage} />
        </FormField>

        <FormField
          label={t("settings.dataCompliance.dpdpEmail", "DPDP Contact Email")}
          hint={t("settings.dataCompliance.dpdpEmailHint", "Erasure requests get routed here.")}
        >
          <TextInput type="email" value={dpdpEmail} onChange={setDpdpEmail} />
        </FormField>

        <FormField
          label={t("settings.dataCompliance.dataResidency", "Data Residency")}
          hint={t(
            "settings.dataCompliance.dataResidencyHint",
            "India-region hosting is an operational migration, not a settings toggle."
          )}
        >
          <TextInput value={dataComplianceConfig.dataResidencyRegion} disabled />
        </FormField>
      </div>

      <p className="mt-4 max-w-2xl text-xs text-ink-muted">
        {t("settings.dataCompliance.retentionOverduePrefix", "Retention Overdue items are tracked in")}{" "}
        <Link
          href="/evaluations/compliance-audit"
          className="font-medium text-accent-deepblue-600 hover:underline"
        >
          {t("settings.dataCompliance.complianceAuditLink", "Evaluations → Compliance & Audit")}
        </Link>
        .
      </p>

      <p className="mt-2 max-w-2xl text-xs text-ink-muted">
        {t("settings.dataCompliance.recycleBinPrefix", "Does a deleted agent, number, tool, knowledge base or contact go to a recycle bin, or happen for good right away? Set per kind in")}{" "}
        <Link href="/settings/recycle-bin" className="font-medium text-accent-deepblue-600 hover:underline">
          {t("settings.dataCompliance.recycleBinLink", "Recycle Bin settings")}
        </Link>
        .
      </p>

      <div className="mt-6 flex items-center gap-3">
        <SaveButton onClick={handleSave} saved={saved} />
      </div>
    </SettingsSection>
  );
}
