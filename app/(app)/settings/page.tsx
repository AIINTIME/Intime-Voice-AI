"use client";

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
import { useT } from "@/lib/i18n/language-provider";

export default function SettingsPage() {
  const t = useT();
  return (
    <>
      <TopBar
        title={t("settings.page.title", "Settings")}
        subtitle={t("settings.page.subtitle", "Organization, security, and platform configuration")}
      />
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <SettingsTabs
          tabs={[
            { label: t("settings.tabs.profile", "Profile"), content: <ProfileTab /> },
            { label: t("settings.tabs.organization", "Organization"), content: <OrganizationTab /> },
            { label: t("settings.tabs.security", "Security"), content: <SecurityTab /> },
            { label: t("settings.tabs.dataCompliance", "Data Compliance"), content: <DataComplianceTab /> },
            { label: t("settings.tabs.notifications", "Notifications"), content: <NotificationsTab /> },
            { label: t("settings.tabs.personalization", "Personalization"), content: <PersonalizationTab /> },
            { label: t("settings.tabs.modelAi", "Model & AI Preferences"), content: <ModelAiTab /> },
            { label: t("settings.tabs.connectorsPlugins", "Connectors & Plugins"), content: <ConnectorsPluginsTab /> },
            { label: t("settings.tabs.billingUsage", "Billing & Usage"), content: <BillingUsageTab /> },
          ]}
        />
      </div>
    </>
  );
}
