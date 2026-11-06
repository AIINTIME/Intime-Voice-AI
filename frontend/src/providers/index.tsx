"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "@/providers/theme-provider";
import { LanguageProvider } from "@/lib/i18n/language-provider";
import { AuthProvider } from "@/lib/auth/auth-context";

/** Composes every app-wide provider (theme, i18n, login session, ...) into one wrapper for the root layout. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>{children}</AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
