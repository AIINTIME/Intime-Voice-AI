"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { GlobalBar } from "@/components/layout/global-bar";
import { usesGlobalBar } from "@/config/shell";

/** The area right of the sidebar: optional global top bar, then the rounded glass content shell. */
export function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const withBar = usesGlobalBar(pathname);

  return (
    <main className="relative z-10 flex h-screen min-w-0 flex-1 flex-col p-3 pl-3.5">
      {withBar && <GlobalBar />}
      <div className="glass-shell relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </main>
  );
}
