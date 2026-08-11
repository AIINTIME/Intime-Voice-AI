import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function TemplateBuildersPage() {
  return (
    <>
      <TopBar title="Template Builders" subtitle="Second Brain" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="Template Builders" />
      </div>
    </>
  );
}
