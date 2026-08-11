import { Sidebar } from "@/components/sidebar";
import { SettingsProvider } from "@/lib/settings-context";
import { IndustryBanner } from "@/components/settings/industry-banner";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SettingsProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-base dark:bg-base-dark">
        <Sidebar />
        <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
          <IndustryBanner />
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {children}
          </div>
        </div>
      </div>
    </SettingsProvider>
  );
}
