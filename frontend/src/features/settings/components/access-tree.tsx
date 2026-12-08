"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { AccessCatalogue, AccessMap, CataloguePage } from "@/features/settings/api/users";
import { cn } from "@/lib/utils";

type Choice = "none" | "view" | "edit";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "none", label: "No access" },
  { value: "view", label: "View" },
  { value: "edit", label: "Edit" },
];

/** What the company has on a page or sub-page: "view", "edit", null (not enabled) or undefined (an older backend: everything). */
type Company = "view" | "edit" | null | undefined;

/** What the company has on a page or sub-page, as a choice. Undefined (an older backend) means everything. */
const ceiling = (level: Company): Choice => (level === undefined ? "edit" : level === null ? "none" : level);

/** Is this choice above what the company has? ("No access" never is.) */
function pastCompany(choice: Choice, company: Company): boolean {
  const rank = { none: 0, view: 1, edit: 2 } as const;
  return rank[choice] > rank[ceiling(company)];
}

/** Up to three choices for one page or sub-page. Edit includes View (and the actions: placing calls, starting campaigns, tests).
 *  A choice above what the company has is not shown at all (a page the company has at View only offers No access and View). */
function Segmented({
  value,
  onChange,
  label,
  company,
}: {
  /** null = the sub-pages differ (only for a page with several). */
  value: Choice | null;
  onChange: (next: Choice) => void;
  label: string;
  /** What the company has: choices above it are not shown. */
  company?: Company;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 overflow-hidden rounded-lg bg-base shadow-neu-pressed max-sm:flex max-sm:w-full">
      {CHOICES.filter((c) => !pastCompany(c.value, company)).map((c) => {
        const on = value === c.value;
        return (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c.value)}
            className={cn(
              "px-2.5 py-1 text-xs font-medium transition-colors max-sm:flex-1 max-sm:py-2.5 max-sm:text-sm",
              on ? (c.value === "none" ? "bg-ink/10 text-ink" : "bg-gradient-settings text-white shadow-neu-raised-sm") : "text-ink-muted hover:text-ink",
            )}
          >
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

const levelOf = (value: AccessMap, key: string): Choice => value[key] ?? "none";

function withLevel(value: AccessMap, keys: string[], next: Choice): AccessMap {
  const out = { ...value };
  for (const key of keys) {
    if (next === "none") delete out[key];
    else out[key] = next;
  }
  return out;
}

function PageRow({ page, value, onChange }: { page: CataloguePage; value: AccessMap; onChange: (next: AccessMap) => void }) {
  // Only what the company has: a sub-page the platform has not switched on is not listed (the page then vanishes if none is left).
  const subs = page.subPages.filter((s) => !s.adminOnly && s.companyLevel !== null);
  const [open, setOpen] = useState(false);
  if (subs.length === 0) return null;
  const keys = subs.map((s) => s.key);
  const levels = new Set(keys.map((k) => levelOf(value, k)));
  const shared: Choice | null = levels.size === 1 ? [...levels][0] : null;

  // A page with a single sub-page is one row with one control.
  if (subs.length === 1) {
    const sub = subs[0];
    return (
      <li className="flex items-center justify-between gap-3 py-1.5 max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:py-2.5">
        <span className="min-w-0 truncate text-sm text-ink">
          {page.name}
          {!sub.serverEnforced && <ScreenOnly />}
        </span>
        <Segmented value={levelOf(value, sub.key)} onChange={(next) => onChange(withLevel(value, keys, next))} label={page.name} company={sub.companyLevel} />
      </li>
    );
  }

  return (
    <li className="py-1.5">
      <div className="flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-w-0 items-center gap-1 text-left text-sm text-ink max-sm:min-h-10"
        >
          {open ? <ChevronDown size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
          <span className="truncate">{page.name}</span>
          {shared === null && <span className="ml-1 shrink-0 rounded bg-ink/10 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">Custom</span>}
        </button>
        <Segmented value={shared} onChange={(next) => onChange(withLevel(value, keys, next))} label={`${page.name}: all`} company={page.companyLevel} />
      </div>
      {open && (
        <ul className="ml-3 mt-1 flex flex-col gap-0.5 border-l border-ink/10 pl-3 sm:ml-5">
          {subs.map((sub) => (
            <li key={sub.key} className="flex items-center justify-between gap-3 py-1 max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:py-2">
              <span className="min-w-0 truncate text-sm text-ink-muted">
                {sub.name}
                {!sub.serverEnforced && <ScreenOnly />}
              </span>
              <Segmented value={levelOf(value, sub.key)} onChange={(next) => onChange(withLevel(value, [sub.key], next))} label={`${page.name}: ${sub.name}`} company={sub.companyLevel} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ScreenOnly() {
  return (
    <span
      className="ml-1.5 rounded bg-ink/5 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted"
      title="This screen has no server data yet, so the choice only shows or hides it."
    >
      screen only
    </span>
  );
}

/** What an Admin can give a User: No access, View or Edit per page, and per sub-page inside the pages that have several.
 *  Choosing on a page sets all its sub-pages; a sub-page can then be changed on its own. Admin-only areas are not listed.
 *  The company is the ceiling: a page the platform has not switched on for it is not listed at all, and a page it has at View
 *  only offers No access and View (no Edit). */
export function AccessTree({
  catalogue,
  value,
  onChange,
}: {
  catalogue: AccessCatalogue | null;
  value: AccessMap;
  onChange: (next: AccessMap) => void;
}) {
  if (!catalogue) return <p className="text-xs text-ink-muted">Loading...</p>;
  return (
    <ul className="flex max-h-[26rem] flex-col divide-y divide-ink/5 overflow-y-auto pr-1 scrollbar-thin">
      {catalogue.pages
        .filter((p) => !p.adminOnly)
        .map((page) => (
          <PageRow key={page.key} page={page} value={value} onChange={onChange} />
        ))}
    </ul>
  );
}
