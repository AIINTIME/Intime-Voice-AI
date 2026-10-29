"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const subscribe = () => () => {};

/** Renders children into document.body. Dialogs need this: the glass panels around them use
 *  backdrop-filter, which makes `position: fixed` relative to the panel instead of the screen. */
export function Portal({ children }: { children: ReactNode }) {
  const body = useSyncExternalStore(
    subscribe,
    () => document.body,
    () => null
  );
  return body ? createPortal(children, body) : null;
}
