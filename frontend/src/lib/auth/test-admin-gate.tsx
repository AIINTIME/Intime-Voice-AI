"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { ShieldOff, X } from "lucide-react";
import { Portal } from "@/components/ui/portal";

/** One popup, mounted once (see AppLayout), that any menu item, tab or button can trigger when a test_admin account
 *  clicks something it cannot actually use. Nothing navigates or runs — the current screen stays exactly as it was. */
const ShowLockedContext = createContext<(() => void) | null>(null);

export function TestAdminGateProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  return (
    <ShowLockedContext.Provider value={show}>
      {children}
      {open && <NotAvailablePopup onClose={() => setOpen(false)} />}
    </ShowLockedContext.Provider>
  );
}

/** Call to pop up "not available for a test account". Outside the provider this is a no-op, so it is always safe to call. */
export function useShowTestAdminLocked(): () => void {
  return useContext(ShowLockedContext) ?? (() => {});
}

function NotAvailablePopup({ onClose }: { onClose: () => void }) {
  return (
    <Portal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
        onClick={onClose}
      >
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="test-admin-locked-title"
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-sm rounded-[22px] border border-white bg-white/95 p-6 text-center shadow-glass-lg backdrop-blur-2xl"
        >
          <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 text-ink-muted hover:text-ink">
            <X size={18} />
          </button>
          <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-status-danger-bg text-status-danger-text">
            <ShieldOff size={20} strokeWidth={2} />
          </span>
          <p id="test-admin-locked-title" className="text-base font-semibold text-ink">
            Not available for a test account
          </p>
          <p className="mt-1.5 text-sm text-ink-muted">This feature is not available on a test account.</p>
          <button
            onClick={onClose}
            className="mt-5 inline-flex rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-5 py-2 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(16,45,31,0.25)] transition hover:brightness-110"
          >
            Got it
          </button>
        </div>
      </div>
    </Portal>
  );
}
