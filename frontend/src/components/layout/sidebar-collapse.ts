"use client";

import { useSyncExternalStore } from "react";

// A page can ask the main sidebar to fold to its icon rail while the page needs the room (the Dashboard
// does this while its Add KPI panel is open). The sidebar still keeps the user's own collapsed/expanded
// choice: when the last request is released it simply goes back to that choice.
// Requests are counted, so two pages can never fight over it, and the default (no requests) changes nothing.

let requests = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Ask for the sidebar to collapse. Call the returned function to release the request (it is safe to call twice). */
export function requestSidebarCollapse(): () => void {
  requests += 1;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    requests -= 1;
    emit();
  };
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** True while at least one page is asking the sidebar to collapse. */
export function useSidebarCollapseRequested(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => requests > 0,
    () => false
  );
}
