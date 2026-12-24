"use client";

import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import {
  CreditCard,
  Database,
  FileCheck2,
  Lock,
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
import { ReadOnlyScope, useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";

/** A tab of a company that has Settings at View only: a notice, then the content greyed out. `inert` switches off everything
 *  in it, clickable cards included, not just buttons and fields. The outer box does the scrolling, which inert content cannot. */
function RestrictedTab({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div role="alert" className="flex shrink-0 items-center gap-4 rounded-[14px] border border-l-4 border-[#fecaca] border-l-[#b91c1c] bg-white px-4 py-3 shadow-[0_2px_10px_rgba(19,43,32,0.06)]">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fee2e2] text-[#b91c1c]">
          <Lock size={17} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold text-[#7f1d1d]">{t("settings.restricted.title", "Access restricted")}</p>
          <p className="mt-0.5 text-[13px] text-[#475569]">
            {t("settings.restricted.body", "You are not authorised to modify these settings. Please contact your service provider to request access.")}
          </p>
        </div>
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <div inert aria-disabled className="select-none opacity-50 grayscale">
          {children}
        </div>
      </div>
    </div>
  );
}

// useSearchParams needs a Suspense boundary above it.
export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsContent />
    </Suspense>
  );
}

function SettingsContent() {
  const t = useT();
  const initialTab = useSearchParams().get("tab");
  const { canView, settingsViewOnly } = useAccess();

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
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-2 sm:px-4 sm:pb-4 sm:pt-3">
        {/* Settings at View for the company: the tabs can still be switched, but everything inside each one is off. */}
        <SettingsTabs
          initialId={initialTab}
          tabs={[
            { label: t("settings.tabs.profileOrganization", "Profile & Organization"), icon: <UsersRound size={15} />, content: <ProfileOrganizationTab showOrganization={canView("settings.organization")} /> },
            ...(canView("settings.database_setup") ? [{ id: "database-setup", label: t("settings.tabs.databaseSetup", "Database Setup"), icon: <Database size={15} />, content: <DatabaseSetupTab /> }] : []),
            // Only an Admin manages people, and only if the company has the Settings page. The server refuses everyone else too.
            ...(canView("settings.users_access") ? [{ label: t("settings.tabs.usersAccess", "Users & Access"), icon: <UsersRound size={15} />, content: <UsersAccessTab /> }] : []),
            // Data Compliance wraps its own policies in ReadOnlyScope, so the consent panel on it stays usable at View.
            ...(canView("settings.data_compliance") ? [{ label: t("settings.tabs.dataCompliance", "Data Compliance"), icon: <FileCheck2 size={15} />, content: <DataComplianceTab /> }] : []),
            ...gated("settings.model_ai", t("settings.tabs.modelAi", "Models & AI"), <ModelAiTab />, <Sparkles size={15} />),
            ...gated("settings.billing_usage", t("settings.tabs.billingUsage", "Billing & Usage"), <BillingUsageTab />, <CreditCard size={15} />),
          ].map((tab) => ({
            ...tab,
            content: settingsViewOnly ? <RestrictedTab>{tab.content}</RestrictedTab> : tab.content,
          }))}
        />
      </div>
    </>
  );
}
