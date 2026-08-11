import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function WidgetMarketplacePage() {
  return (
    <>
      <TopBar title="Widget Marketplace" subtitle="Widgets" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="Widget Marketplace" />
      </div>
    </>
  );
}
