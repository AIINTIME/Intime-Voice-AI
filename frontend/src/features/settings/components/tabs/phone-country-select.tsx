"use client";

import { createElement, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import * as Flags from "country-flag-icons/react/3x2";
import { getCountries, getCountryCallingCode } from "libphonenumber-js";

type FlagComponent = ComponentType<{ title?: string; className?: string }>;
const FLAGS = Flags as unknown as Record<string, FlagComponent | undefined>;

interface CountryOption {
  iso: string;
  name: string;
  dial: string;
}

// Where the company works come first; everyone else follows A to Z.
const PINNED = ["IN", "BD", "AE"];

function buildCountries(): CountryOption[] {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const all = getCountries().map((iso) => ({ iso: iso as string, name: names.of(iso) ?? iso, dial: getCountryCallingCode(iso) }));
  const pinned = PINNED.map((iso) => all.find((c) => c.iso === iso)).filter((c): c is CountryOption => Boolean(c));
  const rest = all.filter((c) => !PINNED.includes(c.iso)).sort((a, b) => a.name.localeCompare(b.name));
  return [...pinned, ...rest];
}

function Flag({ iso, className = "" }: { iso: string; className?: string }) {
  const cmp = FLAGS[iso];
  if (!cmp) return <span className={`inline-block bg-ink/10 ${className}`} />;
  return createElement(cmp, { className: `shrink-0 rounded-[2px] shadow-[0_0_0_1px_rgba(16,45,31,0.12)] ${className}` });
}

interface Props {
  value: string; // ISO 3166-1 alpha-2, e.g. "IN"
  onChange: (iso: string) => void;
  disabled?: boolean;
  ariaLabel: string;
  searchPlaceholder?: string;
  className?: string; // trigger styling, so it matches the other fields
}

const PANEL_W = 300;
const PANEL_H = 300;

/** Country-code picker: flag, name and dial code for every country, with search and a scrollable list. */
export function PhoneCountrySelect({ value, onChange, disabled, ariaLabel, searchPlaceholder = "Search country or code", className = "" }: Props) {
  const countries = useMemo(() => buildCountries(), []);
  const selected = countries.find((c) => c.iso === value) ?? countries[0];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, "");
    if (!q) return countries;
    return countries.filter((c) => c.name.toLowerCase().includes(q) || c.iso.toLowerCase() === q || c.dial.startsWith(q));
  }, [countries, query]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const toggle = () => {
    if (open) return close();
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - PANEL_W - 8));
    const roomBelow = window.innerHeight - r.bottom;
    setPos(roomBelow >= PANEL_H + 12 || roomBelow >= r.top ? { left, top: r.bottom + 6 } : { left, bottom: window.innerHeight - r.top + 6 });
    setActive(Math.max(0, countries.findIndex((c) => c.iso === selected.iso)));
    setOpen(true);
  };

  const pick = (iso: string) => {
    onChange(iso);
    close();
    btnRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      close();
    };
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  // Keep the highlighted row in view, including the chosen country when the list first opens.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, filtered]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      btnRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const c = filtered[active];
      if (c) pick(c.iso);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center gap-2 text-left ${className}`}
      >
        <Flag iso={selected.iso} className="h-4 w-6" />
        <span className="flex-1 font-medium">+{selected.dial}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            style={{ position: "fixed", left: pos.left, top: pos.top, bottom: pos.bottom, width: Math.min(PANEL_W, window.innerWidth - 16) }}
            onKeyDown={onKeyDown}
            className="z-[100] overflow-hidden rounded-xl border border-[#cfe3d8] bg-white shadow-[0_12px_32px_rgba(16,45,31,0.18)]"
          >
            <div className="relative border-b border-[#e1ece6] p-2">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full rounded-lg border border-[#cfe3d8] bg-white py-2 pl-9 pr-3 text-sm text-ink outline-none placeholder:text-ink-muted/70 focus:border-[#0f7a52] focus:ring-2 focus:ring-[#0f7a52]/20"
              />
            </div>
            <ul ref={listRef} role="listbox" aria-label={ariaLabel} className="scrollbar-thin max-h-60 overflow-y-auto overscroll-contain py-1">
              {filtered.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-muted">No country found</li>}
              {filtered.map((c, i) => (
                <li
                  key={c.iso}
                  role="option"
                  aria-selected={c.iso === selected.iso}
                  data-index={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(c.iso)}
                  className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm text-ink ${i === active ? "bg-[#e9f7ef]" : ""}`}
                >
                  <Flag iso={c.iso} className="h-4 w-6" />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="shrink-0 text-xs text-ink-muted">+{c.dial}</span>
                  {c.iso === selected.iso && <Check className="h-4 w-4 shrink-0 text-[#0f7a52]" />}
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}
