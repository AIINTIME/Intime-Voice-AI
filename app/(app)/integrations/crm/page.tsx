import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";
import { PageTabs } from "@/components/ui/page-tabs";

export default function CrmPage() {
  return (
    <>
      <TopBar title="CRM" subtitle="Integrations" />
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <PageTabs
          tabs={[
            { label: "CRM", content: <ComingSoon label="CRM" /> },
            { label: "Clients / Tenants", content: <ComingSoon label="Client / Tenant Management" /> },
          ]}
        />
      </div>
    </>
  );
}
