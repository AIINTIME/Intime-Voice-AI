import { Sidebar } from "@/components/layout/sidebar";
import { AppFrame } from "@/components/layout/app-frame";
import { PageGuard } from "@/components/layout/page-guard";
import { AuthGate } from "@/lib/auth/auth-gate";
import { SettingsProvider } from "@/features/settings/context/settings-context";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGate>
      <SettingsProvider>
        <div className="relative flex h-screen w-screen overflow-hidden font-sans">
          <div className="aurora" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
          <Sidebar />
          <AppFrame>
            <PageGuard>{children}</PageGuard>
          </AppFrame>
        </div>
      </SettingsProvider>
    </AuthGate>
  );
}
