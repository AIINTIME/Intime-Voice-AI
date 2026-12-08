"use client";

import { useSyncExternalStore } from "react";

// A slot at the far right of the app shell, a sibling of the main frame exactly like the left navigation is on the
// other side. A page can portal a side panel into it (the Dashboard's Add KPI panel does). While nothing is placed
// in it, the slot is empty and takes no space, so every other page is laid out exactly as before.

let dockEl: HTMLElement | null = null;
const listeners = new Set<() => void>();

function registerRightDock(node: HTMLElement | null) {
  dockEl = node;
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** The dock element once it has mounted (null on the server and for the first render). */
export function useRightDockElement(): HTMLElement | null {
  return useSyncExternalStore(
    subscribe,
    () => dockEl,
    () => null
  );
}

export function RightDock() {
  return <div ref={registerRightDock} id="app-right-dock" className="relative z-20 flex shrink-0" />;
}
