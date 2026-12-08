"use client";

import type { ReactNode } from "react";
import { GlobalBar } from "@/components/layout/global-bar";
import { RightDock } from "@/components/layout/right-dock";

/** The area right of the sidebar: the global top bar (search, language, notifications, theme, account) on
 *  every page, then the rounded glass content shell. Beside the shell, under the top bar, sits an empty right-hand
 *  slot a page can fill with a side panel (see right-dock.tsx); it is the same height as the shell and takes no
 *  space until something is placed in it. */
export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <main className="relative z-10 flex h-dvh min-w-0 flex-1 flex-col p-2 sm:p-3 lg:pl-3.5">
      <GlobalBar />
      <div className="flex min-h-0 flex-1">
        <div className="glass-shell relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
        <RightDock />
      </div>
    </main>
  );
}
