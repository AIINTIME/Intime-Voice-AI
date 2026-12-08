"use client";

import type { ReactNode } from "react";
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
import { ReadOnlyScope, useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";

export default function SettingsPage() {
  const t = useT();
  const { canView } = useAccess();

  // Profile (name, password) is open to everyone in a company that has the Settings page. Every other tab needs its own
  // access: an Admin has every tab the company has (Database Setup and Users & Access are the Admin's alone), a User has what
  // their Admin gave them. A tab a person may only View has its controls switched off (these tabs are mock or local only
  // today, so the permission only shows or hides them; the server refuses the rest).
  const gated = (sub: string, label: string, content: ReactNode) =>
    canView(sub) ? [{ label, content: <ReadOnlyScope sub={sub}>{content}</ReadOnlyScope> }] : [];

  return (
    <>
      <TopBar
        title={t("settings.page.title", "Settings")}
        subtitle={t("settings.page.subtitle", "Organization, security, and platform configuration")}
      />
      <div className="flex min-h-0 flex-1 flex-col p-3 sm:p-6">
        <SettingsTabs
          tabs={[
            { label: t("settings.tabs.profile", "Profile"), content: <ProfileTab /> },
            ...gated("settings.organization", t("settings.tabs.organization", "Organization"), <OrganizationTab />),
            ...(canView("settings.database_setup") ? [{ label: t("settings.tabs.databaseSetup", "Database Setup"), content: <DatabaseSetupTab /> }] : []),
            // Only an Admin manages people, and only if the company has the Settings page. The server refuses everyone else too.
            ...(canView("settings.users_access") ? [{ label: t("settings.tabs.usersAccess", "Users & Access"), content: <UsersAccessTab /> }] : []),
            ...gated("settings.security", t("settings.tabs.security", "Security"), <SecurityTab />),
            ...gated("settings.data_compliance", t("settings.tabs.dataCompliance", "Data Compliance"), <DataComplianceTab />),
            ...gated("settings.notifications", t("settings.tabs.notifications", "Notifications"), <NotificationsTab />),
            ...gated("settings.personalization", t("settings.tabs.personalization", "Personalization"), <PersonalizationTab />),
            ...gated("settings.model_ai", t("settings.tabs.modelAi", "Model & AI Preferences"), <ModelAiTab />),
            ...gated("settings.connectors_plugins", t("settings.tabs.connectorsPlugins", "Connectors & Plugins"), <ConnectorsPluginsTab />),
            ...gated("settings.billing_usage", t("settings.tabs.billingUsage", "Billing & Usage"), <BillingUsageTab />),
          ]}
        />
      </div>
    </>
  );
}
