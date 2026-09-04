"use client";

import { TopBar } from "@/components/layout/top-bar";
import { CampaignKanban } from "@/features/campaigns/components/campaign-kanban";
import { useT } from "@/lib/i18n/language-provider";

export default function CampaignManagementPage() {
  const t = useT();

  return (
    <>
      <TopBar title={t("campaigns.management.title", "Campaign Management")} subtitle={t("campaigns.management.subtitle", "Campaigns")} />
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <CampaignKanban />
      </div>
    </>
  );
}
