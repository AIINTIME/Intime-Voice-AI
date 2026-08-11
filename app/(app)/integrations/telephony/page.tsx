import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";
import { PageTabs } from "@/components/ui/page-tabs";

export default function TelephonyPage() {
  return (
    <>
      <TopBar title="Telephony" subtitle="Integrations" />
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <PageTabs
          tabs={[
            { label: "Telephony", content: <ComingSoon label="Telephony" /> },
            { label: "Numbers / DIDs", content: <ComingSoon label="Number / DID Management" /> },
          ]}
        />
      </div>
    </>
  );
}
