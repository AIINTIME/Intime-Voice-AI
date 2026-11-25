"use client";

import { TopBar } from "@/components/layout/top-bar";
import { SettingsTabs } from "@/features/settings/components/settings-tabs";
import { ProfileTab } from "@/features/settings/components/tabs/profile-tab";
import { OrganizationTab } from "@/features/settings/components/tabs/organization-tab";
import { DatabaseSetupTab } from "@/features/settings/components/tabs/database-setup-tab";
import { SecurityTab } from "@/features/settings/components/tabs/security-tab";
import { DataComplianceTab } from "@/features/settings/components/tabs/data-compliance-tab";
import { NotificationsTab } from "@/features/settings/components/tabs/notifications-tab";
import { PersonalizationTab } from "@/features/settings/components/tabs/personalization-tab";
import { ModelAiTab } from "@/features/settings/components/tabs/model-ai-tab";
import { ConnectorsPluginsTab } from "@/features/settings/components/tabs/connectors-plugins-tab";
import { BillingUsageTab } from "@/features/settings/components/tabs/billing-usage-tab";
import { UsersAccessTab } from "@/features/settings/components/tabs/users-access-tab";
import { useAuth } from "@/lib/auth/auth-context";
import { isAdmin } from "@/lib/auth/roles";
import { useT } from "@/lib/i18n/language-provider";

export default function SettingsPage() {
  const t = useT();
  const { user } = useAuth();
  const admin = isAdmin(user);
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
            // Admin only.
            ...(admin ? [{ label: t("settings.tabs.databaseSetup", "Database Setup"), content: <DatabaseSetupTab /> }] : []),
            // Only an Admin manages people. The server refuses everyone else too.
            ...(isAdmin(user) ? [{ label: t("settings.tabs.usersAccess", "Users & Access"), content: <UsersAccessTab /> }] : []),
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
