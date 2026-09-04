"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LogoMark } from "@/features/landing/components/logo-mark";

const NAV_ITEMS = [
  { label: "Features", href: "#features" },
  { label: "Solutions", href: "#solutions" },
  { label: "Pricing", href: "#pricing" },
  { label: "Contact", href: "#contact" },
];

export function LandingNavbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-4 z-50 flex justify-center px-4 sm:top-6">
      <div className="relative flex w-full max-w-4xl items-center justify-between rounded-2xl border border-white/60 bg-white/40 px-4 py-3 shadow-glass backdrop-blur-xl dark:border-white/10 dark:bg-surface-dark/40 dark:shadow-glass-dark sm:px-5">
        <Link
          href="/"
          className="flex items-center gap-2 sm:gap-2.5"
          onClick={() => setOpen(false)}
        >
          <LogoMark size={34} />
          <span className="hidden font-display text-base font-bold tracking-tight text-ink dark:text-ink-dark xs:inline sm:text-lg">
            Omni Bound
          </span>
        </Link>

        <ul className="hidden items-center gap-7 md:flex">
          {NAV_ITEMS.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="text-sm font-medium text-ink-muted transition-colors duration-200 ease-soft hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2 sm:gap-3">
          <ThemeToggle />
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-xl border border-accent-blue-500 bg-accent-blue-500 px-3 py-2 text-xs font-semibold text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:bg-white hover:text-accent-blue-500 hover:shadow-neu-raised active:shadow-neu-pressed dark:shadow-none dark:hover:shadow-none sm:px-5 sm:py-2.5 sm:text-sm"
          >
            <span className="sm:hidden">Start</span>
            <span className="hidden sm:inline">Get Started</span>
          </Link>
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-base text-ink shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark dark:active:shadow-neu-pressed-dark md:hidden"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {/* Mobile dropdown */}
        {open && (
          <div className="absolute inset-x-0 top-full mt-2 flex flex-col gap-1 rounded-2xl border border-white/60 bg-white/95 p-3 shadow-glass backdrop-blur-xl dark:border-white/10 dark:bg-surface-dark/95 dark:shadow-glass-dark md:hidden">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-4 py-2.5 text-sm font-medium text-ink-muted transition-colors duration-200 ease-soft hover:bg-black/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/5 dark:hover:text-ink-dark"
              >
                {item.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
