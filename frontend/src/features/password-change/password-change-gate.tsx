"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { MustChangePasswordScreen } from "./must-change-password-screen";

/**
 * Keeps the app behind the forced password change: while an Admin's first login is still on the password the
 * Super Admin emailed them, that screen is shown *instead of* the page (so nothing behind it renders or loads);
 * once they set their own, the page appears. Use inside something that has already checked the person is signed in.
 */
export function PasswordChangeGate({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === "authenticated" && user?.mustChangePassword) return <MustChangePasswordScreen />;
  return <>{children}</>;
}
