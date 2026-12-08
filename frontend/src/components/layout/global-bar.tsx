"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, Bot, Check, ChevronDown, ChevronsRight, Command, Globe, Search, Sparkles, UserRound, X } from "lucide-react";
import { AccountMenu } from "@/components/layout/account-menu";
import { useMobileNav } from "@/components/layout/mobile-nav";
import { languageOptions, localeLabels } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth/auth-context";
import { canOpenPage } from "@/lib/auth/roles";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { listContacts } from "@/features/calls/api/contacts";
import type { Contact } from "@/features/calls/api/contacts";
import { getNotifications, type NotificationItem } from "@/features/dashboard/api/dashboard";

const NOTIFICATIONS_SINCE_KEY = "intime-notifications-since";
const POLL_INTERVAL_MS = 30_000;

const pillBtn =
  "glass-pill flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[14px] px-3.5 text-[13px] text-[#345746] transition-shadow hover:shadow-neu-raised max-sm:gap-1.5 max-sm:px-3";
const iconBtn =
  "relative flex h-10 w-10 items-center justify-center rounded-[14px] text-[#345746] transition-all hover:bg-white/65 active:scale-95";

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
        <span className="text-[13.5px] font-medium text-ink">{localeLabels[locale].replace(/\s*\(.*\)$/, "")}</span>
        <ChevronDown size={14} className="max-sm:hidden" />
      </button>
      {open && (
        <ul className="absolute right-0 top-full z-50 mt-1.5 min-w-[180px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl" role="menu">
          {languageOptions.map((opt) => (
            <li key={opt.value} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setLocale(opt.value);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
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

type SearchResults = { agents: AgentRecord[]; contacts: Contact[] };

function GlobalSearch({ className, autoFocus = false }: { className?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const { user } = useAuth();
  const canSearchContacts = canOpenPage(user, "contacts"); // a User without the Contacts page is not offered contact results
  const searchRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>({ agents: [], contacts: [] });
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  // On phones the search row opens from an icon; put the cursor in it.
  useEffect(() => {
    if (autoFocus) searchRef.current?.focus();
  }, [autoFocus]);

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

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  // Debounced so every keystroke doesn't fire two real API calls — matches this app's existing
  // search inputs (e.g. the Calls page's own client-side filter) in spirit, real queries here.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults({ agents: [], contacts: [] });
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      Promise.all([
        listAgents({ search: trimmed, pageSize: 5 }).catch(() => ({ agents: [] as AgentRecord[] })),
        canSearchContacts
          ? listContacts({ search: trimmed, pageSize: 5 }).catch(() => ({ contacts: [] as Contact[] }))
          : Promise.resolve({ contacts: [] as Contact[] }),
      ]).then(([a, c]) => {
        setResults({ agents: a.agents, contacts: c.contacts });
        setLoading(false);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [query, canSearchContacts]);

  const hasResults = results.agents.length > 0 || results.contacts.length > 0;

  function goToAgent(agent: AgentRecord) {
    setOpen(false);
    setQuery("");
    router.push(`/agent-studio/agents/${agent.id}`);
  }

  function goToContact() {
    // No per-contact deep link exists in this app today — the Contacts list is the real,
    // furthest-in destination a global search result can land on.
    setOpen(false);
    setQuery("");
    router.push(`/calls/contacts`);
  }

  return (
    <div ref={boxRef} className={cn("relative max-w-[480px] flex-1", className)}>
      <label className="glass-pill flex h-10 items-center gap-2.5 rounded-[14px] px-3 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
        <Search size={17} />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search agents, contacts..."
          aria-label="Global search"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
        />
        <span className="hidden items-center gap-0.5 rounded-lg border border-accent-violet-500/15 bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted lg:inline-flex">
          <Command size={11} /> K
        </span>
      </label>

      {open && query.trim().length >= 2 && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-full rounded-[14px] md:min-w-[320px] border border-white bg-white/95 p-1.5 shadow-glass-lg backdrop-blur-2xl">
          {loading && <p className="px-2.5 py-2 text-[12.5px] text-ink-muted">Searching…</p>}
          {!loading && !hasResults && <p className="px-2.5 py-2 text-[12.5px] text-ink-muted">No agents or contacts found.</p>}
          {!loading && results.agents.length > 0 && (
            <>
              <p className="px-2.5 pt-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-muted">Agents</p>
              {results.agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => goToAgent(a)}
                  className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
                >
                  <Bot size={15} className="shrink-0 text-accent-violet-500" />
                  <span className="truncate">{a.name}</span>
                </button>
              ))}
            </>
          )}
          {!loading && results.contacts.length > 0 && (
            <>
              <p className="px-2.5 pt-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-muted">Contacts</p>
              {results.contacts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={goToContact}
                  className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
                >
                  <UserRound size={15} className="shrink-0 text-accent-violet-500" />
                  <span className="truncate">
                    {c.name} <span className="text-ink-muted">· {c.phone}</span>
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function severityIcon(severity: NotificationItem["severity"]) {
  if (severity === "High" || severity === "Medium") return AlertTriangle;
  return Sparkles;
}

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.round(diffMs / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function NotificationMenu() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const sinceRef = useRef<string | null>(null);

  useEffect(() => {
    sinceRef.current =
      (typeof window !== "undefined" && window.localStorage.getItem(NOTIFICATIONS_SINCE_KEY)) ||
      new Date(Date.now() - 60 * 60 * 1000).toISOString();

    let cancelled = false;
    const poll = () => {
      if (!sinceRef.current) return;
      getNotifications(sinceRef.current)
        .then((res) => {
          if (cancelled) return;
          if (res.data.length > 0) {
            setItems((prev) => [...res.data, ...prev].slice(0, 20));
            setUnread((prev) => prev + res.data.length);
          }
          sinceRef.current = res.serverTime;
          window.localStorage.setItem(NOTIFICATIONS_SINCE_KEY, res.serverTime);
        })
        .catch(() => {
          // Offline/API hiccup — stay on the current list, try again next interval.
        });
    };
    poll();
    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className={iconBtn}
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          setUnread(0);
        }}
      >
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border-2 border-white bg-status-danger px-0.5 text-[9px] font-bold leading-none text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          className="z-50 rounded-[14px] border border-white bg-white/95 p-1.5 shadow-glass-lg backdrop-blur-2xl max-sm:fixed max-sm:inset-x-2 max-sm:top-[62px] sm:absolute sm:right-0 sm:top-full sm:mt-1.5 sm:w-[320px]"
          role="menu"
        >
          <p className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Notifications</p>
          {items.length === 0 ? (
            <p className="px-2.5 py-3 text-[12.5px] text-ink-muted">Nothing new.</p>
          ) : (
            <ul className="scrollbar-thin max-h-[320px] overflow-y-auto">
              {items.map((n) => {
                const Icon = severityIcon(n.severity);
                return (
                  <li key={n.id} className="flex items-start gap-2.5 rounded-[9px] px-2.5 py-2 text-left hover:bg-accent-violet-500/10">
                    <Icon size={15} className={cn("mt-0.5 shrink-0", n.severity === "Low" ? "text-status-success" : "text-status-warning")} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-ink">{n.title}</p>
                      <p className="truncate text-[12px] text-ink-muted">{n.detail}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-ink-muted">{timeAgo(n.time)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function GlobalBar() {
  const { open: navOpen, toggle } = useMobileNav();
  // Under `md` the search is an icon that opens a full-width row under the bar, so the buttons are not squeezed.
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 pb-2 pr-0.5 sm:gap-x-3 sm:pb-2.5">
      {/* Phone and tablet: opens the sidebar drawer */}
      <button
        type="button"
        className="sidebar-toggle !h-10 !w-10 lg:hidden"
        aria-label="Open menu"
        aria-controls="app-sidebar"
        aria-expanded={navOpen}
        onClick={toggle}
      >
        {/* The drawer slides in to the right, so this points right; the drawer's own close button points left. */}
        <ChevronsRight size={18} strokeWidth={2.2} />
      </button>

      <GlobalSearch className={cn("max-md:order-last max-md:max-w-none max-md:basis-full", searchOpen ? "" : "max-md:hidden")} autoFocus={searchOpen} />

      {/* Phone: the buttons share the whole row after the menu button (search stretches, language shows its name); from `sm` up they sit at the right as before. */}
      <div className="ml-auto flex items-center gap-1.5 max-sm:ml-0 max-sm:min-w-0 max-sm:flex-1 sm:gap-2.5">
        <button
          type="button"
          className={cn(iconBtn, "md:hidden max-sm:glass-pill max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 max-sm:justify-start max-sm:gap-2 max-sm:px-3")}
          aria-label={searchOpen ? "Close search" : "Search"}
          aria-expanded={searchOpen}
          onClick={() => setSearchOpen((o) => !o)}
        >
          {searchOpen ? <X size={19} className="shrink-0" /> : <Search size={19} className="shrink-0" />}
          <span className="hidden min-w-0 truncate text-[13px] font-medium text-ink-muted max-sm:inline">{searchOpen ? "Close" : "Search"}</span>
        </button>
        <LanguageMenu />
        <NotificationMenu />
        <span className="hidden h-7 w-px bg-accent-violet-500/20 lg:block" aria-hidden="true" />
        <AccountMenu />
      </div>
    </div>
  );
}
