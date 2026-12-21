"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  Ban,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Brain,
  Building2,
  CalendarClock,
  CreditCard,
  Cpu,
  Download,
  Hash,
  LayoutTemplate,
  ListChecks,
  MessageSquare,
  Palette,
  PhoneCall,
  Plug,
  Shield,
  SquarePen,
  UserRound,
  Wrench,
  ClipboardList,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Code2,
  Eye,
  FileText,
  FlaskConical,
  Headphones,
  Layers,
  LayoutGrid,
  Megaphone,
  Pencil,
  Phone,
  Puzzle,
  Settings,
  Target,
  User,
  type LucideIcon,
} from "lucide-react";
import type { AccessCatalogue, AccessMap, CataloguePage } from "@/features/settings/api/users";
import { cn } from "@/lib/utils";

type Choice = "none" | "view" | "edit";

const CHOICES: { value: Choice; label: string; icon: LucideIcon }[] = [
  { value: "none", label: "No access", icon: Ban },
  { value: "view", label: "View", icon: Eye },
  { value: "edit", label: "Edit", icon: Pencil },
];

/** The look of each page in the rich list: an icon on a coloured tile. A page that is not listed here gets a plain document icon. */
const PAGE_LOOK: Record<string, { icon: LucideIcon; tile: string }> = {
  dashboard: { icon: LayoutGrid, tile: "bg-[#dcf6e8] text-[#0b9b5e]" },
  agent_studio: { icon: Layers, tile: "bg-[#e6e3fb] text-[#5b49c9]" },
  second_brain: { icon: Brain, tile: "bg-[#dfeafc] text-[#2f63c8]" },
  telephony: { icon: Phone, tile: "bg-[#d9f3f0] text-[#0b8f86]" },
  call_history: { icon: Clock, tile: "bg-[#e3e6fb] text-[#4553c8]" },
  contacts: { icon: User, tile: "bg-[#dcf6ec] text-[#0b9b7a]" },
  outbound_campaigns: { icon: Megaphone, tile: "bg-[#dcebfd] text-[#2563c9]" },
  campaign_results: { icon: BarChart3, tile: "bg-[#fde4e1] text-[#d4493b]" },
  campaign_management: { icon: Target, tile: "bg-[#e9e3fb] text-[#6a3fc7]" },
  simulation: { icon: FlaskConical, tile: "bg-[#dcebfd] text-[#2563c9]" },
  evaluations: { icon: ClipboardCheck, tile: "bg-[#dcf6e8] text-[#0b9b5e]" },
  integrations: { icon: Puzzle, tile: "bg-[#e6e3fb] text-[#5b49c9]" },
  developers: { icon: Code2, tile: "bg-[#e3e6fb] text-[#4553c8]" },
  customer_support: { icon: Headphones, tile: "bg-[#dcf6ec] text-[#0b9b7a]" },
  settings: { icon: Settings, tile: "bg-[#fde4e1] text-[#d4493b]" },
};
/** The icon of a sub-page. The tint cycles by position, so neighbours differ. A sub-page not listed here gets a plain document icon. */
const SUB_ICON: Record<string, LucideIcon> = {
  "agent_studio.agents": Bot,
  "agent_studio.tools": Wrench,
  "agent_studio.knowledge_base": BookOpen,
  "agent_studio.regression_tests": ListChecks,
  "second_brain.telephone_gpt": MessageSquare,
  "second_brain.prompt_builder": SquarePen,
  "second_brain.persona_builder": UserRound,
  "second_brain.template_builders": LayoutTemplate,
  "telephony.phone_numbers": Hash,
  "telephony.agent_mapping": Layers,
  "call_history.calls": PhoneCall,
  "call_history.bulk_and_scheduled": CalendarClock,
  "call_history.export": Download,
  "evaluations.evaluators": ClipboardCheck,
  "evaluations.results": BarChart3,
  "settings.organization": Building2,
  "settings.security": Shield,
  "settings.data_compliance": ClipboardList,
  "settings.notifications": Bell,
  "settings.personalization": Palette,
  "settings.model_ai": Cpu,
  "settings.connectors_plugins": Plug,
  "settings.billing_usage": CreditCard,
};
const SUB_TINTS = [
  "bg-[#dcebfd] text-[#2563c9]",
  "bg-[#d4f3f0] text-[#0b8f86]",
  "bg-[#e6e3fb] text-[#5b49c9]",
  "bg-[#dcf6e8] text-[#0b9b5e]",
];
const FALLBACK_LOOK = { icon: FileText, tile: "bg-[#e8efe9] text-[#4c6a5a]" };

/** What the company has on a page or sub-page: "view", "edit", null (not enabled) or undefined (an older backend: everything). */
type Company = "view" | "edit" | null | undefined;

/** What the company has on a page or sub-page, as a choice. Undefined (an older backend) means everything. */
const ceiling = (level: Company): Choice => (level === undefined ? "edit" : level === null ? "none" : level);

/** Is this choice above what the company has? ("No access" never is.) */
/** True inside an AccessTree shown look-only: the level buttons are switched off, the page rows can still be opened. */
const TreeReadOnly = createContext(false);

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
  rich,
}: {
  /** null = the sub-pages differ (only for a page with several). */
  value: Choice | null;
  onChange: (next: Choice) => void;
  label: string;
  /** What the company has: choices above it are not shown. */
  company?: Company;
  /** The pill look with icons, used in the Manage Access panel. */
  rich?: boolean;
}) {
  const readOnly = useContext(TreeReadOnly);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 max-sm:flex max-sm:w-full",
        rich
          ? "items-center gap-0.5 rounded-xl bg-[#f3f6f4] p-0.5 ring-1 ring-[#e0eee6]"
          : "overflow-hidden rounded-lg bg-base shadow-neu-pressed",
      )}
    >
      {CHOICES.filter((c) => !pastCompany(c.value, company)).map((c) => {
        const on = value === c.value;
        const Icon = c.icon;
        return (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={readOnly}
            onClick={() => onChange(c.value)}
            className={cn(
              rich
                ? "inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs transition-all duration-200 max-sm:flex-1 max-sm:py-2.5 max-sm:text-sm"
                : "px-2.5 py-1 text-xs font-medium transition-colors max-sm:flex-1 max-sm:py-2.5 max-sm:text-sm",
              rich
                ? on
                  ? c.value === "none"
                    ? "bg-[#d64545] font-semibold text-white shadow-[0_3px_8px_rgba(214,69,69,0.35)]"
                    : c.value === "view"
                      ? "bg-[#2f6fdc] font-semibold text-white shadow-[0_3px_8px_rgba(47,111,220,0.35)]"
                      : "bg-gradient-to-r from-[#0f9d68] to-[#12b57a] font-semibold text-white shadow-[0_3px_8px_rgba(10,140,95,0.35)]"
                  : "font-medium text-ink-muted hover:bg-ink/5 hover:text-ink"
                : on
                  ? c.value === "none"
                    ? "bg-ink/10 text-ink"
                    : "bg-gradient-settings text-white shadow-neu-raised-sm"
                  : "text-ink-muted hover:text-ink",
            )}
          >
            {rich && <Icon size={13} aria-hidden="true" />}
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

function SubTile({ subKey, index }: { subKey: string; index: number }) {
  const Icon = SUB_ICON[subKey] ?? FileText;
  return (
    <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", SUB_TINTS[index % SUB_TINTS.length])}>
      <Icon size={15} aria-hidden="true" />
    </span>
  );
}

function PageTile({ pageKey, size = "lg" }: { pageKey: string; size?: "lg" | "sm" }) {
  const look = PAGE_LOOK[pageKey] ?? FALLBACK_LOOK;
  const Icon = look.icon;
  return (
    <span className={cn("flex shrink-0 items-center justify-center", look.tile, size === "lg" ? "h-9 w-9 rounded-xl" : "h-7 w-7 rounded-lg")}>
      <Icon size={size === "lg" ? 17 : 14} aria-hidden="true" />
    </span>
  );
}

/** The sub-pages of a page that the list shows: only what the company has (a sub-page the platform has not switched on is not listed). */
const shownSubs = (page: CataloguePage) => page.subPages.filter((s) => !s.adminOnly && s.companyLevel !== null);

/** The pages that can be opened to show their sub-pages (the ones with more than one). Used by an "Expand all / Collapse all" control. */
export function expandablePageKeys(catalogue: AccessCatalogue | null): string[] {
  return (catalogue?.pages ?? []).filter((p) => !p.adminOnly && shownSubs(p).length > 1).map((p) => p.key);
}

function PageRow({
  page,
  value,
  onChange,
  rich,
  open: openProp,
  onToggle,
}: {
  page: CataloguePage;
  value: AccessMap;
  onChange: (next: AccessMap) => void;
  rich?: boolean;
  /** Set by a parent that controls which pages are open; without it the row remembers its own state. */
  open?: boolean;
  onToggle?: () => void;
}) {
  const subs = shownSubs(page);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const toggleOpen = onToggle ?? (() => setOwnOpen((o) => !o));
  // When this page is opened by its own chevron, bring the whole card into view. "Expand all" does not scroll.
  const cardRef = useRef<HTMLLIElement>(null);
  const scrollOnOpen = useRef(false);
  const toggle = () => {
    scrollOnOpen.current = !open;
    toggleOpen();
  };
  useEffect(() => {
    if (open && scrollOnOpen.current) cardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    scrollOnOpen.current = false;
  }, [open]);
  if (subs.length === 0) return null;
  const keys = subs.map((s) => s.key);
  const levels = new Set(keys.map((k) => levelOf(value, k)));
  const shared: Choice | null = levels.size === 1 ? [...levels][0] : null;

  // A page with a single sub-page is one row with one control.
  if (subs.length === 1) {
    const sub = subs[0];
    return (
      <li className={cn("flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2", rich ? "px-2 py-2" : "py-1.5 max-sm:py-2.5")}>
        <span className={cn("min-w-0 text-sm text-ink", rich ? "flex flex-wrap items-center gap-x-1 gap-y-0.5 pl-[22px] font-medium" : "truncate")}>
          {rich && <PageTile pageKey={page.key} />}
          <span className={cn(rich && "ml-1.5")}>{page.name}</span>
          {!rich && !sub.serverEnforced && <ScreenOnly rich={rich} />}
        </span>
        <Segmented value={levelOf(value, sub.key)} onChange={(next) => onChange(withLevel(value, keys, next))} label={page.name} company={sub.companyLevel} rich={rich} />
      </li>
    );
  }

  return (
    <li ref={cardRef} className={cn(rich ? cn("rounded-2xl transition-colors duration-200", "border", open ? "overflow-hidden border-[#cfe5d9] bg-white" : "border-transparent") : "py-1.5")}>
      <div className={cn("flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2", rich && "px-2 py-2.5", rich && open && "bg-[#e3f2ea]")}>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className={cn("flex min-w-0 items-center text-left text-sm text-ink max-sm:min-h-10", rich ? "gap-2 font-medium" : "gap-1")}
        >
          {open ? <ChevronDown size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
          {rich && <PageTile pageKey={page.key} />}
          <span className="truncate">{page.name}</span>
          {!rich && shared === null && (
            <span className={cn("ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium", rich ? "rounded-full bg-[#ece4fb] px-2 font-semibold text-[#6a3fc7]" : "bg-ink/10 text-ink-muted")}>Custom</span>
          )}
        </button>
        <Segmented value={shared} onChange={(next) => onChange(withLevel(value, keys, next))} label={`${page.name}: all`} company={page.companyLevel} rich={rich} />
      </div>
      {open && (
        // Rich look: the page row is the tinted header and the sub-pages sit below it on white. A green rail under the page icon runs down the rows, with a short branch into each.
        <div className={cn(rich && "border-t border-[#cfe5d9] bg-white px-3 pb-2")}>
          <ul className={cn(rich ? "ml-9 flex flex-col divide-y divide-[#eef3f0] border-l-2 border-[#6fc9a3] pl-4" : "ml-3 mt-1 flex flex-col gap-0.5 border-l border-ink/10 pl-3 sm:ml-5")}>
            {subs.map((sub, i) => (
              <li key={sub.key} className={cn("flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2", rich ? "relative py-2.5" : "py-1 max-sm:py-2")}>
                {/* a short branch from the rail into the row */}
                {rich && <span className="pointer-events-none absolute -left-4 top-1/2 h-0.5 w-3 -translate-y-1/2 bg-[#6fc9a3]" aria-hidden="true" />}
                <span className={cn("min-w-0 text-sm", rich ? "flex flex-wrap items-center gap-x-1 gap-y-0.5 text-ink" : "truncate text-ink-muted")}>
                  {rich && <SubTile subKey={sub.key} index={i} />}
                  {rich ? <span className="ml-2">{sub.name}</span> : sub.name}
                  {!rich && !sub.serverEnforced && <ScreenOnly rich={rich} />}
                </span>
                <Segmented value={levelOf(value, sub.key)} onChange={(next) => onChange(withLevel(value, [sub.key], next))} label={`${page.name}: ${sub.name}`} company={sub.companyLevel} rich={rich} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function ScreenOnly({ rich }: { rich?: boolean }) {
  return (
    <span
      className={cn("ml-1.5 shrink-0 text-[10px] font-medium", rich ? "rounded-full bg-[#e3eefd] px-2 py-0.5 text-[#2563c9]" : "rounded bg-ink/5 px-1.5 py-0.5 text-ink-muted")}
      title="This screen has no server data yet, so the choice only shows or hides it."
    >
      screen only
    </span>
  );
}

/** What an Admin can give a User: No access, View or Edit per page, and per sub-page inside the pages that have several.
 *  Choosing on a page sets all its sub-pages; a sub-page can then be changed on its own. Admin-only areas are not listed.
 *  The company is the ceiling: a page the platform has not switched on for it is not listed at all, and a page it has at View
 *  only offers No access and View (no Edit). `rich` only changes the look (tiles, icons, pill choices); what it does is the same.
 *  `openPages` and `onTogglePage` let a parent control which pages are open (for Expand all / Collapse all). */
export function AccessTree({
  catalogue,
  value,
  onChange,
  rich,
  openPages,
  onTogglePage,
  readOnly = false,
}: {
  catalogue: AccessCatalogue | null;
  value: AccessMap;
  onChange: (next: AccessMap) => void;
  rich?: boolean;
  openPages?: ReadonlySet<string>;
  onTogglePage?: (key: string) => void;
  /** Look-only: the levels are shown and cannot be changed. */
  readOnly?: boolean;
}) {
  if (!catalogue) return <p className="text-xs text-ink-muted">Loading...</p>;
  return (
    <TreeReadOnly.Provider value={readOnly}>
    <ul className={cn("flex max-h-[26rem] flex-col overflow-y-auto pr-1 scrollbar-thin [&>li]:shrink-0", rich ? "gap-1" : "divide-y divide-ink/5")}>
      {catalogue.pages
        .filter((p) => !p.adminOnly)
        .map((page) => (
          <PageRow
            key={page.key}
            page={page}
            value={value}
            onChange={onChange}
            rich={rich}
            open={openPages ? openPages.has(page.key) : undefined}
            onToggle={onTogglePage ? () => onTogglePage(page.key) : undefined}
          />
        ))}
    </ul>
    </TreeReadOnly.Provider>
  );
}
