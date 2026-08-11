import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function ApiKeysPage() {
  return (
    <>
      <TopBar title="API Keys" subtitle="Developers" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="API Keys" />
      </div>
    </>
  );
}
