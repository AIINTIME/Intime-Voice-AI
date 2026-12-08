"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Open state for a dropdown that animates out as well as in. `open` drives the animation (data-state); `mounted` says whether the
 *  menu is in the page at all, and stays true for `exitMs` after closing so the exit animation can finish. */
export function useMenuPresence(exitMs = 130) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = useCallback(() => {
    window.clearTimeout(timer.current);
    setMounted(true);
    setOpen(true);
  }, []);

  const hide = useCallback(() => {
    setOpen(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMounted(false), exitMs);
  }, [exitMs]);

  const toggle = useCallback(() => (open ? hide() : show()), [open, hide, show]);

  return { open, mounted, show, hide, toggle };
}
