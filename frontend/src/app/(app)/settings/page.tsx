"use client";

import type { ReactNode } from "react";
import {
  Bell,
  CreditCard,
  Database,
  FileCheck2,
  PenLine,
  Puzzle,
  Settings as SettingsIcon,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { SettingsTabs } from "@/features/settings/components/settings-tabs";
import { ProfileOrganizationTab } from "@/features/settings/components/tabs/profile-organization-tab";
import { DatabaseSetupTab } from "@/features/settings/components/tabs/database-setup-tab";
import { DataComplianceTab } from "@/features/settings/components/tabs/data-compliance-tab";
import { NotificationsTab } from "@/features/settings/components/tabs/notifications-tab";
import { PersonalizationTab } from "@/features/settings/components/tabs/personalization-tab";
import { ModelAiTab } from "@/features/settings/components/tabs/model-ai-tab";
import { BillingUsageTab } from "@/features/settings/components/tabs/billing-usage-tab";
import { UsersAccessTab } from "@/features/settings/components/tabs/users-access-tab";
import { ReadOnlyScope, useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";

function ConnectorsPluginsTab() {
  return (
    <section className="glass-card flex min-h-[220px] flex-col items-center justify-center gap-3 p-8 text-center">
      <span className="glass-tile flex h-14 w-14 items-center justify-center rounded-2xl text-[#079653]"><Puzzle className="h-7 w-7" /></span>
      <h2 className="font-display text-lg font-bold text-ink">Connectors &amp; Plugins</h2>
      <p className="max-w-md text-sm text-ink-muted">Connect your business systems and platform extensions from the Integrations workspace.</p>
      <a href="/integrations" className="rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm">Open integrations</a>
    </section>
  );
}

export default function SettingsPage() {
  const t = useT();
  const { canView } = useAccess();

  // Profile (name, password) is open to everyone in a company that has the Settings page. Every other tab needs its own
  // access: an Admin has every tab the company has (Database Setup and Users & Access are the Admin's alone), a User has what
  // their Admin gave them. A tab a person may only View has its controls switched off (these tabs are mock or local only
  // today, so the permission only shows or hides them; the server refuses the rest).
  const gated = (sub: string, label: string, content: ReactNode, icon: ReactNode) =>
    canView(sub) ? [{ label, icon, content: <ReadOnlyScope sub={sub}>{content}</ReadOnlyScope> }] : [];

  return (
    <>
      <TopBar
        title={t("settings.page.title", "Settings")}
        subtitle={t("settings.page.subtitle", "Configure your organization, users, security, integrations and more.")}
        icon={<SettingsIcon size={23} strokeWidth={2.2} />}
      />
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-2 sm:px-6 sm:pb-4 sm:pt-3">
        <SettingsTabs
          tabs={[
            { label: t("settings.tabs.profileOrganization", "Profile & Organization"), icon: <UsersRound size={15} />, content: <ProfileOrganizationTab showOrganization={canView("settings.organization")} /> },
            ...(canView("settings.database_setup") ? [{ label: t("settings.tabs.databaseSetup", "Database Setup"), icon: <Database size={15} />, content: <DatabaseSetupTab /> }] : []),
            // Only an Admin manages people, and only if the company has the Settings page. The server refuses everyone else too.
            ...(canView("settings.users_access") ? [{ label: t("settings.tabs.usersAccess", "Users & Access"), icon: <UsersRound size={15} />, content: <UsersAccessTab /> }] : []),
            ...gated("settings.data_compliance", t("settings.tabs.dataCompliance", "Data Compliance"), <DataComplianceTab />, <FileCheck2 size={15} />),
            ...gated("settings.notifications", t("settings.tabs.notifications", "Notifications"), <NotificationsTab />, <Bell size={15} />),
            ...gated("settings.personalization", t("settings.tabs.personalization", "Personalization"), <PersonalizationTab />, <PenLine size={15} />),
            ...gated("settings.model_ai", t("settings.tabs.modelAi", "Models & AI"), <ModelAiTab />, <Sparkles size={15} />),
            ...gated("settings.connectors_plugins", t("settings.tabs.connectorsPlugins", "Connectors & Plugins"), <ConnectorsPluginsTab />, <Puzzle size={15} />),
            ...gated("settings.billing_usage", t("settings.tabs.billingUsage", "Billing & Usage"), <BillingUsageTab />, <CreditCard size={15} />),
          ]}
        />
      </div>
    </>
  );
}
