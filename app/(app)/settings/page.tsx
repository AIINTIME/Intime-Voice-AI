import { TopBar } from "@/components/top-bar";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { ProfileTab } from "@/components/settings/tabs/profile-tab";
import { OrganizationTab } from "@/components/settings/tabs/organization-tab";
import { SecurityTab } from "@/components/settings/tabs/security-tab";
import { DataComplianceTab } from "@/components/settings/tabs/data-compliance-tab";
import { NotificationsTab } from "@/components/settings/tabs/notifications-tab";
import { PersonalizationTab } from "@/components/settings/tabs/personalization-tab";
import { ModelAiTab } from "@/components/settings/tabs/model-ai-tab";
import { ConnectorsPluginsTab } from "@/components/settings/tabs/connectors-plugins-tab";
import { BillingUsageTab } from "@/components/settings/tabs/billing-usage-tab";

export default function SettingsPage() {
  return (
    <>
      <TopBar title="Settings" subtitle="Organization, security, and platform configuration" />
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <SettingsTabs
          tabs={[
            { label: "Profile", content: <ProfileTab /> },
            { label: "Organization", content: <OrganizationTab /> },
            { label: "Security", content: <SecurityTab /> },
            { label: "Data Compliance", content: <DataComplianceTab /> },
            { label: "Notifications", content: <NotificationsTab /> },
            { label: "Personalization", content: <PersonalizationTab /> },
            { label: "Model & AI Preferences", content: <ModelAiTab /> },
            { label: "Connectors & Plugins", content: <ConnectorsPluginsTab /> },
            { label: "Billing & Usage", content: <BillingUsageTab /> },
          ]}
        />
      </div>
    </>
  );
}
