import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";
import { PageTabs } from "@/components/ui/page-tabs";

export default function SettingsPage() {
  return (
    <>
      <TopBar title="Settings" subtitle="Workspace configuration" />
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <PageTabs
          tabs={[
            { label: "Workspace", content: <ComingSoon label="Workspace — Team & RBAC" /> },
            { label: "Billing & Usage", content: <ComingSoon label="Billing & Usage" /> },
          ]}
        />
      </div>
    </>
  );
}
