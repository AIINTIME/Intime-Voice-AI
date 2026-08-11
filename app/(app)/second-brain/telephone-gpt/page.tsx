import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function TelephoneGptPage() {
  return (
    <>
      <TopBar title="Telephone GPT" subtitle="Second Brain" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="Telephone GPT" />
      </div>
    </>
  );
}
