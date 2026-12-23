"use client";

import { ClipboardCheck, History, Trash2 } from "lucide-react";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { RetentionCard } from "@/features/settings/components/tabs/retention-card";
import { ConsentPanel } from "@/features/consent/consent-panel";
import { ReadOnlyScope, ViewOnlyNote, useAccess } from "@/lib/auth/use-access";
import { RecycleBinCard } from "@/features/settings/components/recycle-bin/recycle-bin-card";
import { useT } from "@/lib/i18n/language-provider";

/** One policy on the page: an icon tile and a title, then its content. Policies are separated by a line, not boxed, so the page is one card. */
function PolicyBlock({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="py-5 first:pt-0 last:pb-0">
      <div className="mb-3 flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e1f6ea] text-[#067a4f]">{icon}</span>
        <h4 className="font-display text-sm font-bold text-ink">{title}</h4>
      </div>
      {children}
    </section>
  );
}

/** Every data policy of the organization, on one page: Evaluation, then the Recycle Bin. */
export function DataComplianceTab() {
  const t = useT();
  const readOnly = !useAccess().canEdit("settings.data_compliance");
  return (
    <>
      {readOnly && <ViewOnlyNote className="mb-3" />}
      {/* Agreement & consent sits outside the read-only scope, so a person with View access can still read the agreement. Withdraw is Admin only, and is off at View. */}
      <div className="mb-3 shrink-0">
        <ConsentPanel variant="settings-compact" readOnly={readOnly} />
      </div>
      <ReadOnlyScope sub="settings.data_compliance">
    <SettingsSection
      title={t("settings.dataCompliance.title", "Data compliance policy")}
      description={t("settings.dataCompliance.description", "How your data is used for Evaluations, and what happens to an item when it is deleted.")}
      className="flex-1"
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="flex flex-col divide-y divide-[#e3efe8]">
        <PolicyBlock icon={<ClipboardCheck size={17} />} title={t("settings.dataCompliance.evaluationPolicyTitle", "Evaluation Policy")}>
          <p className="text-sm text-ink">
            {t(
              "settings.dataCompliance.evaluationPolicyText",
              "To train an agent in Evaluations, the platform needs access to the data of that agent, such as its calls, transcripts and recordings."
            )}
          </p>
        </PolicyBlock>

        <PolicyBlock icon={<Trash2 size={17} />} title={t("settings.dataCompliance.recycleBinPolicyTitle", "Recycle Bin Policy")}>
          <RecycleBinCard embedded />
        </PolicyBlock>

        <PolicyBlock icon={<History size={17} />} title={t("settings.dataCompliance.retentionPolicyTitle", "Retention Policy")}>
          <RetentionCard embedded />
        </PolicyBlock>
      </div>
    </SettingsSection>
      </ReadOnlyScope>
    </>
  );
}
