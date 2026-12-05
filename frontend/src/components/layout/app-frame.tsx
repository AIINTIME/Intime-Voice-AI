"use client";

import type { ReactNode } from "react";
import { GlobalBar } from "@/components/layout/global-bar";

/** The area right of the sidebar: the global top bar (search, language, notifications, theme, account) on
 *  every page, then the rounded glass content shell. */
export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <main className="relative z-10 flex h-dvh min-w-0 flex-1 flex-col p-2 sm:p-3 lg:pl-3.5">
      <GlobalBar />
      <div className="glass-shell relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </main>
  );
}
