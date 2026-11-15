"use client";

import { useEffect } from "react";
import { initInstallPrompt } from "@/features/pwa/install-prompt";

/**
 * Mounted once for the app (never on the public website, which is a different host with no service worker or manifest).
 * Registers the offline-page service worker and starts listening for the browser's install offer. Shows nothing.
 */
export function PwaRegister() {
  useEffect(() => {
    initInstallPrompt();
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* no service worker (private mode, blocked): the app works the same, it just can't show the offline page */
    });
  }, []);
  return null;
}
