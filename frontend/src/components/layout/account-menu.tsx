"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { initials, useAuth } from "@/lib/auth/auth-context";
import { canUseApp } from "@/lib/auth/roles";

/** The avatar + name button in the top bar, with a menu to open Settings or log out. Shows the signed-in user. */
export function AccountMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!user) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="flex items-center gap-3 px-0.5"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-accent text-[15px] font-bold text-white shadow-[0_6px_14px_rgba(41,123,85,0.35),0_0_0_3px_rgba(255,255,255,0.8)]">
          {initials(user.name)}
        </span>
        <span className="hidden flex-col text-left leading-tight xl:flex">
          <strong className="max-w-[160px] truncate text-[13.5px] text-ink">{user.name}</strong>
          <small className="max-w-[160px] truncate text-[11.5px] text-ink-muted">{user.roleLabel}</small>
        </span>
        <ChevronDown size={15} className="hidden text-[#345746] xl:block" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-[250px] rounded-[14px] border border-white bg-white p-1.5 shadow-glass-lg"
        >
          <div className="border-b border-accent-violet-500/10 px-2.5 pb-2 pt-1.5">
            <p className="truncate text-[13.5px] font-semibold text-ink">{user.name}</p>
            <p className="truncate text-[12px] text-ink-muted">{user.email}</p>
          </div>
          {/* Settings belongs to the tenant app; the Super Admin dashboard has none yet */}
          {canUseApp(user) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                router.push("/settings");
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
            >
              <Settings size={15} /> Settings
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              logout(); // clears the session and returns to the landing page
            }}
            className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
          >
            <LogOut size={15} /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
