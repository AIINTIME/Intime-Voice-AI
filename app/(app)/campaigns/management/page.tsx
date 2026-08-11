import { TopBar } from "@/components/top-bar";
import { CampaignKanban } from "@/components/campaigns/campaign-kanban";

export default function CampaignManagementPage() {
  return (
    <>
      <TopBar title="Campaign Management" subtitle="Campaigns" />
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <CampaignKanban />
      </div>
    </>
  );
}
