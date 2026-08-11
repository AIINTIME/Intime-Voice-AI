import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function LeadCostCalculatorPage() {
  return (
    <>
      <TopBar title="Lead Cost Calculator" subtitle="Widgets" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="Lead Cost Calculator" />
      </div>
    </>
  );
}
