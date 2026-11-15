"use client";

import { useSyncExternalStore } from "react";

/**
 * Install support for the app (PWA). The browser offers installation through a `beforeinstallprompt` event that fires once, early;
 * we keep it so the /install page can trigger the real prompt from a button. Nothing here shows UI by itself.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Snapshot = { canPrompt: boolean; installed: boolean };
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let started = false;
let snapshot: Snapshot = { canPrompt: false, installed: false };
const listeners = new Set<() => void>();

function publish() {
  const next = { canPrompt: deferred !== null, installed };
  if (next.canPrompt !== snapshot.canPrompt || next.installed !== snapshot.installed) {
    snapshot = next;
    listeners.forEach((l) => l());
  }
}

/** True when this page is running as an installed app (its own window / home-screen icon) rather than in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function initInstallPrompt() {
  if (started || typeof window === "undefined") return;
  started = true;
  installed = isStandalone();
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // hold it back; the /install page decides when to show it
    deferred = e as BeforeInstallPromptEvent;
    publish();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    publish();
  });
  publish();
}

/** Opens the browser's own install dialog. Returns whether the person accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const ev = deferred;
  deferred = null; // the event can be used once
  publish();
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  return outcome === "accepted";
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useInstallState(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
