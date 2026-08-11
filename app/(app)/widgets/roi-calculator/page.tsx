import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function RoiCalculatorPage() {
  return (
    <>
      <TopBar title="ROI Calculator" subtitle="Widgets" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="ROI Calculator" />
      </div>
    </>
  );
}
