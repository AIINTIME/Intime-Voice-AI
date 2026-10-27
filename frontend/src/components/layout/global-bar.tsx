"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, CalendarDays, Check, ChevronDown, Command, Globe, Search } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { userProfile } from "@/features/settings/data/settings";
import { languageOptions, localeLabels } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const pillBtn =
  "glass-pill flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[14px] px-3.5 text-[13px] text-[#34507c] transition-shadow hover:shadow-neu-raised dark:text-ink-dark-muted";
const iconBtn =
  "relative flex h-10 w-10 items-center justify-center rounded-[14px] text-[#34507c] transition-all hover:bg-white/65 active:scale-95 dark:text-ink-dark-muted dark:hover:bg-white/10";

function weekRangeLabel() {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 6);
  const f = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `${f(start)} – ${f(end)}`;
}

function LanguageMenu() {
  const { locale, setLocale } = useLanguage();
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

  return (
    <div className="relative" ref={ref}>
      <button type="button" className={pillBtn} aria-label="Language" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Globe size={18} />
        <span className="text-[13.5px] font-medium text-ink dark:text-ink-dark">{localeLabels[locale].replace(/\s*\(.*\)$/, "")}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <ul className="absolute right-0 top-full z-50 mt-1.5 min-w-[180px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95" role="menu">
          {languageOptions.map((opt) => (
            <li key={opt.value} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setLocale(opt.value);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600 dark:text-ink-dark dark:hover:bg-white/10"
              >
                <span className="flex w-4 justify-center text-accent-violet-500">{opt.value === locale && <Check size={14} />}</span>
                {opt.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GlobalBar() {
  const searchRef = useRef<HTMLInputElement>(null);
  const range = weekRangeLabel();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex shrink-0 items-center justify-between gap-3 pb-2.5 pr-0.5">
      <label className="glass-pill flex h-10 max-w-[480px] flex-1 items-center gap-2.5 rounded-[14px] px-3 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
        <Search size={17} />
        <input
          ref={searchRef}
          type="search"
          placeholder="Search agents, campaigns, contacts..."
          aria-label="Global search"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
        />
        <span className="hidden items-center gap-0.5 rounded-lg border border-accent-violet-500/15 bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted lg:inline-flex dark:border-white/10 dark:bg-white/10">
          <Command size={11} /> K
        </span>
      </label>

      <div className="flex items-center gap-2.5">
        <button type="button" className={cn(pillBtn, "hidden xl:flex")}>
          <CalendarDays size={17} className="text-accent-violet-500" />
          <span suppressHydrationWarning className="text-[13.5px] font-medium text-ink dark:text-ink-dark">{range}</span>
          <ChevronDown size={15} />
        </button>
        <span className="hidden h-7 w-px bg-accent-violet-500/20 xl:block dark:bg-white/10" aria-hidden="true" />
        <LanguageMenu />
        <button type="button" className={iconBtn} aria-label="Notifications">
          <Bell size={19} />
          <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-status-danger dark:border-[#0b1530]">
            <span className="absolute -inset-0.5 animate-ping rounded-full bg-status-danger opacity-50" />
          </span>
        </button>
        <span className="hidden h-7 w-px bg-accent-violet-500/20 lg:block dark:bg-white/10" aria-hidden="true" />
        <ThemeToggle />
        <button type="button" className="flex items-center gap-3 px-0.5" aria-label="Account menu">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-accent text-[15px] font-bold text-white shadow-[0_6px_14px_rgba(37,99,235,0.35),0_0_0_3px_rgba(255,255,255,0.8)] dark:shadow-[0_6px_14px_rgba(0,0,0,0.4),0_0_0_3px_rgba(255,255,255,0.12)]">
            {userProfile.name.charAt(0)}
          </span>
          <span className="hidden flex-col text-left leading-tight xl:flex">
            <strong className="text-[13.5px] text-ink dark:text-ink-dark">{userProfile.name}</strong>
            <small className="max-w-[140px] truncate text-[11.5px] text-ink-muted dark:text-ink-dark-muted">{userProfile.role}</small>
          </span>
          <ChevronDown size={15} className="hidden text-[#34507c] xl:block dark:text-ink-dark-muted" />
        </button>
      </div>
    </div>
  );
}
