"use client";

import type { ReactNode } from "react";
import { LanguageProvider } from "@/lib/i18n/language-provider";
import { AuthProvider } from "@/lib/auth/auth-context";
import { PwaRegister } from "@/features/pwa/pwa-register";

/** Composes every app-wide provider (i18n, login session, ...) into one wrapper for the root layout. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <LanguageProvider>
      <AuthProvider>
        <PwaRegister />
        {children}
      </AuthProvider>
    </LanguageProvider>
  );
}
