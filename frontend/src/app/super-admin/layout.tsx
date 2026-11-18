import { AppFrame } from "@/components/layout/app-frame";
import { SuperAdminGate } from "@/features/super-admin/components/super-admin-gate";
import { SuperAdminSidebar } from "@/features/super-admin/components/super-admin-sidebar";

/** The Super Admin dashboard: the same glass shell as the app, but its own gate and sidebar, kept apart from the
 *  tenant (Admin) app in (app)/. */
export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <SuperAdminGate>
      <div className="relative flex h-screen w-screen overflow-hidden font-sans">
        <div className="aurora" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <SuperAdminSidebar />
        <AppFrame>{children}</AppFrame>
      </div>
    </SuperAdminGate>
  );
}
