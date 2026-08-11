import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function CustomerSupportPage() {
  return (
    <>
      <TopBar title="Customer Support" subtitle="Campaigns" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="Customer Support" />
      </div>
    </>
  );
}
