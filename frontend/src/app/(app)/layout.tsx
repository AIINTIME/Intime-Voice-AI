import { Sidebar } from "@/components/layout/sidebar";
import { MobileNavProvider } from "@/components/layout/mobile-nav";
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
        <MobileNavProvider>
        <div className="relative flex h-dvh w-full overflow-hidden font-sans">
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
        </MobileNavProvider>
      </SettingsProvider>
    </AuthGate>
  );
}
