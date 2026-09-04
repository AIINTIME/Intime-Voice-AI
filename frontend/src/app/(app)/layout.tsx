import { Sidebar } from "@/components/layout/sidebar";
import { SettingsProvider } from "@/features/settings/context/settings-context";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SettingsProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-base font-montserrat dark:bg-base-dark">
        <Sidebar />
        <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {children}
          </div>
        </div>
      </div>
    </SettingsProvider>
  );
}
