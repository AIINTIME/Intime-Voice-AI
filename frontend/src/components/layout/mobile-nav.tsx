"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Below this width (Tailwind's `lg`) the sidebar becomes a slide-in drawer opened from the top bar. */
const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True on screens wide enough to show the sidebar permanently. Server and first paint assume a phone, so the drawer is the default. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false
  );
}

type MobileNav = { open: boolean; setOpen: (open: boolean) => void; toggle: () => void };

const MobileNavContext = createContext<MobileNav>({ open: false, setOpen: () => {}, toggle: () => {} });

export const useMobileNav = () => useContext(MobileNavContext);

/** Holds whether the phone sidebar drawer is open. It closes on every page change, on Escape, and when the screen grows to desktop size. */
export function MobileNavProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const isDesktop = useIsDesktop();

  // A new page closes the drawer. Done during render (the documented way to reset state when a value changes), not in an effect.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (open) setOpen(false);
  }

  const visible = open && !isDesktop;

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    // The page behind the drawer must not scroll while the drawer is open.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [visible]);

  const toggle = useCallback(() => setOpen((o) => !o), []);
  const value = useMemo(() => ({ open: visible, setOpen, toggle }), [visible, toggle]);
  return <MobileNavContext.Provider value={value}>{children}</MobileNavContext.Provider>;
}
