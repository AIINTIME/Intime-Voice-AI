"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "@/providers/theme-provider";
import { LanguageProvider } from "@/lib/i18n/language-provider";
import { AuthProvider } from "@/lib/auth/auth-context";
import { PwaRegister } from "@/features/pwa/pwa-register";

/** Composes every app-wide provider (theme, i18n, login session, ...) into one wrapper for the root layout. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <PwaRegister />
          {children}
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
