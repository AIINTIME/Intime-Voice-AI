import { TopBar } from "@/components/top-bar";
import { ComingSoon } from "@/components/ui/coming-soon";

export default function WebhooksPage() {
  return (
    <>
      <TopBar title="Webhooks" subtitle="Developers" />
      <div className="min-h-0 flex-1 p-6">
        <ComingSoon label="Webhooks" />
      </div>
    </>
  );
}
