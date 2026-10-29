import { Sidebar } from "@/components/layout/sidebar";
import { AppFrame } from "@/components/layout/app-frame";
import { SettingsProvider } from "@/features/settings/context/settings-context";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SettingsProvider>
      <div className="relative flex h-screen w-screen overflow-hidden font-sans">
        <div className="aurora" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <Sidebar />
        <AppFrame>{children}</AppFrame>
      </div>
    </SettingsProvider>
  );
}
