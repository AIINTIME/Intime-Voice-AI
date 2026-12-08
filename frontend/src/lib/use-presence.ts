"use client";

import { useEffect, useState } from "react";

/**
 * Keeps a panel in the page while it plays its closing animation. Returns `present`: true from the moment `open` becomes
 * true until the close animation has finished. Render the panel while `present` is true, and give it the in or the out
 * animation by `open`. With "reduce motion" on, the panel leaves at once.
 */
export function usePresence(open: boolean, closeMs: number): boolean {
  const [present, setPresent] = useState(open);

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the panel mounted until its closing animation ends
      setPresent(true);
      return;
    }
    if (!present) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => setPresent(false), reduce ? 0 : closeMs);
    return () => window.clearTimeout(id);
  }, [open, present, closeMs]);

  return present;
}
