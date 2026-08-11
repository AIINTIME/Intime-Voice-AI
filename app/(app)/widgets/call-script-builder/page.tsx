import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function CallScriptBuilderPage() {
  return (
    <>
      <TopBar title="Call Script Builder" subtitle="Widgets" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="Call Script Builder" />
      </div>
    </>
  );
}
