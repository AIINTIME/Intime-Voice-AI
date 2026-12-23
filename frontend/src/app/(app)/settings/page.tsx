"use client";

import type { ReactNode } from "react";
import {
  CreditCard,
  Database,
  FileCheck2,
  Settings as SettingsIcon,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { SettingsTabs } from "@/features/settings/components/settings-tabs";
import { ProfileOrganizationTab } from "@/features/settings/components/tabs/profile-organization-tab";
import { DatabaseSetupTab } from "@/features/settings/components/tabs/database-setup-tab";
import { DataComplianceTab } from "@/features/settings/components/tabs/data-compliance-tab";
import { ModelAiTab } from "@/features/settings/components/tabs/model-ai-tab";
import { BillingUsageTab } from "@/features/settings/components/tabs/billing-usage-tab";
import { UsersAccessTab } from "@/features/settings/components/tabs/users-access-tab";
import { LockedScope, ReadOnlyScope, useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";

export default function SettingsPage() {
  const t = useT();
  const { canView, canEdit, settingsViewOnly } = useAccess();

  // Profile (name, password) is open to everyone in a company that has the Settings page. Every other tab needs its own
  // access: an Admin has every tab the company has (Database Setup and Users & Access are the Admin's alone), a User has what
  // their Admin gave them. A tab a person may only View has its controls switched off (these tabs are mock or local only
  // today, so the permission only shows or hides them; the server refuses the rest). With the Settings page at View for the
  // company, every tab is look-only, the person's own profile included.
  const gated = (sub: string, label: string, content: ReactNode, icon: ReactNode) =>
    canView(sub) ? [{ label, icon, content: <ReadOnlyScope sub={sub} note>{content}</ReadOnlyScope> }] : [];

  return (
    <>
      <TopBar
        title={t("settings.page.title", "Settings")}
        subtitle={t("settings.page.subtitle", "Configure your organization, users, security, integrations and more.")}
        icon={<SettingsIcon size={23} strokeWidth={2.2} />}
      />
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-2 sm:px-4 sm:pb-4 sm:pt-3">
        <SettingsTabs
          tabs={[
            { label: t("settings.tabs.profileOrganization", "Profile & Organization"), icon: <UsersRound size={15} />, content: <LockedScope locked={settingsViewOnly} note><ProfileOrganizationTab showOrganization={canView("settings.organization")} /></LockedScope> },
            ...(canView("settings.database_setup") ? [{ label: t("settings.tabs.databaseSetup", "Database Setup"), icon: <Database size={15} />, content: <DatabaseSetupTab readOnly={!canEdit("settings.database_setup")} /> }] : []),
            // Only an Admin manages people, and only if the company has the Settings page. The server refuses everyone else too.
            ...(canView("settings.users_access") ? [{ label: t("settings.tabs.usersAccess", "Users & Access"), icon: <UsersRound size={15} />, content: <UsersAccessTab readOnly={!canEdit("settings.users_access")} /> }] : []),
            // Data Compliance wraps its own policies in ReadOnlyScope, so the consent panel on it stays usable at View.
            ...(canView("settings.data_compliance") ? [{ label: t("settings.tabs.dataCompliance", "Data Compliance"), icon: <FileCheck2 size={15} />, content: <DataComplianceTab /> }] : []),
            ...gated("settings.model_ai", t("settings.tabs.modelAi", "Models & AI"), <ModelAiTab />, <Sparkles size={15} />),
            ...gated("settings.billing_usage", t("settings.tabs.billingUsage", "Billing & Usage"), <BillingUsageTab />, <CreditCard size={15} />),
          ]}
        />
      </div>
    </>
  );
}
