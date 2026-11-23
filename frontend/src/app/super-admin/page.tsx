import type { Metadata } from "next";
import { ComingSoonPanel } from "@/features/super-admin/components/coming-soon-panel";

export const metadata: Metadata = { title: "Super Admin" };

export default function SuperAdminPage() {
  return <ComingSoonPanel />;
}
