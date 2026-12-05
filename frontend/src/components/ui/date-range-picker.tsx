"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMenuPresence } from "@/lib/use-menu-presence";
import { Check, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Mode = "range" | "month" | "year";
type Sel = { start: Date; end: Date };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const PRESETS = [
  { label: "Last 7 Days", days: 7 },
  { label: "Last 30 Days", days: 30 },
  { label: "Last 90 Days", days: 90 },
];

const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const same = (a: Date, b: Date) => a.getTime() === b.getTime();
const fmt = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
const fmtFull = (d: Date) => `${fmt(d)} ${d.getFullYear()}`;

/** The default filter: the 1st of this month up to today, shown as "1 Nov – Current 2026". */
function monthToDate(): Sel {
  const end = day0(new Date());
  return { start: new Date(end.getFullYear(), end.getMonth(), 1), end };
}
const rangeLabel = (start: Date, end: Date) => (same(start, end) ? fmtFull(start) : `${start.getFullYear() === end.getFullYear() ? fmt(start) : fmtFull(start)} – ${fmtFull(end)}`);
export const currentMonthToDateLabel = () => {
  const r = monthToDate();
  return `${fmt(r.start)} – Current ${r.end.getFullYear()}`;
};

function presetRange(days: number): Sel {
  const end = day0(new Date());
  return { start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1)), end };
}

/** Date range dropdown with a calendar. Three modes: Range (pick start and end days, or a quick preset),
 *  Month (pick a month of a year) and Year. `value` is the label shown on the button; `onChange` gets the new label. */
export function DateRangePicker({ value, onChange, onRange, label, icon, className, clearClassName, defaultValue }: { value: string; onChange: (label: string) => void; /** Also called with the chosen days (start and end, inclusive), or null when the filter is cleared to a default that is not a date range. */ onRange?: (range: { start: Date; end: Date } | null) => void; label: string; icon?: ReactNode; className?: string; clearClassName?: string; /** The value the clear button returns to. Defaults to the current month up to today. */ defaultValue?: string }) {
  const defaultLabel = defaultValue ?? currentMonthToDateLabel();
  const selFor = (label: string): Sel | null => {
    const p = PRESETS.find((x) => x.label === label);
    if (p) return presetRange(p.days);
    return label === currentMonthToDateLabel() ? monthToDate() : null;
  };
  const { open, mounted, hide, toggle } = useMenuPresence();
  const [mode, setMode] = useState<Mode>("range");
  const [sel, setSel] = useState<Sel | null>(() => selFor(value));
  const [anchor, setAnchor] = useState<Date | null>(null); // first click of a range
  const [pane, setPane] = useState<"days" | "months" | "years">("days"); // what the Range tab shows under the header
  const [hover, setHover] = useState<Date | null>(null);
  const [view, setView] = useState(() => day0(new Date())); // month shown in the day grid
  const [yearBase, setYearBase] = useState(() => new Date().getFullYear()); // year shown in the month grid
  const [yearPage, setYearPage] = useState(() => Math.floor(new Date().getFullYear() / 12) * 12);
  const root = useRef<HTMLDivElement>(null);
  const popId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, hide]);

  const commit = (next: string, range: Sel | null = null) => {
    onChange(next);
    onRange?.(range);
    hide();
  };

  const pickDay = (d: Date) => {
    if (d > day0(new Date())) return; // no future dates
    if (!anchor) {
      setAnchor(d);
      setSel(null);
      return;
    }
    const [start, end] = d < anchor ? [d, anchor] : [anchor, d];
    setSel({ start, end });
    setAnchor(null);
    setHover(null);
    commit(rangeLabel(start, end), { start, end });
  };

  const pickPreset = (p: (typeof PRESETS)[number]) => {
    const r = presetRange(p.days);
    setSel(r);
    setAnchor(null);
    setView(r.end);
    commit(p.label, r);
  };

  // Clear filter: back to the default view (the 1st of this month to today unless defaultValue says otherwise).
  const clear = () => {
    const n = day0(new Date());
    setSel(selFor(defaultLabel));
    setAnchor(null);
    setHover(null);
    setView(n);
    setYearBase(n.getFullYear());
    setYearPage(Math.floor(n.getFullYear() / 12) * 12);
    commit(defaultLabel, selFor(defaultLabel));
  };

  const shiftMonth = (n: number) => setView((v) => new Date(v.getFullYear(), v.getMonth() + n, 1));

  // Day grid for the viewed month, padded with blanks so the weekday columns line up.
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: first.getDay() }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(view.getFullYear(), view.getMonth(), i + 1)),
  ];
  const lo = anchor ? (hover && hover < anchor ? hover : anchor) : sel?.start;
  const hi = anchor ? (hover && hover > anchor ? hover : anchor) : sel?.end;
  const today = day0(new Date());
  const atCurrentMonth = view.getFullYear() * 12 + view.getMonth() >= today.getFullYear() * 12 + today.getMonth();
  const atCurrentYear = view.getFullYear() >= today.getFullYear();

  const navBtn = "flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-white/80";
  const tab = (m: Mode, text: string) => (
    <button
      key={m}
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => {
        setMode(m);
        setPane("days");
      }}
      className={cn("flex-1 rounded-full py-1.5 text-[13px] font-semibold transition-colors", mode === m ? "bg-white/20 text-white" : "text-white/65 hover:text-white")}
    >
      {text}
    </button>
  );
  const cellBtn = (active: boolean) => cn("rounded-xl py-2.5 text-[13.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:text-white/25 disabled:hover:bg-transparent", active ? "bg-[#1E9E5A] text-white" : "text-white/85 hover:bg-white/10");

  return (
    <div className="flex items-center gap-2" onKeyDown={(e) => e.key === "Escape" && hide()}>
      <div ref={root} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popId}
        onClick={toggle}
        className={cn("glass-pill flex h-11 w-fit min-w-[240px] max-w-full items-center justify-center gap-2.5 rounded-full px-4 text-[14px] font-medium text-ink", className)}
      >
        {icon}
        <span className="whitespace-nowrap text-left" title={value}>{value}</span>
        <span className="h-6 w-px shrink-0 bg-[#CDEFDB]" aria-hidden="true" />
        <ChevronDown size={16} className={cn("shrink-0 text-ink transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      {mounted && (
        <div
          id={popId}
          data-state={open ? "open" : "closed"}
          role="dialog"
          aria-label={label}
          className="menu-pop absolute right-0 top-[calc(100%+8px)] z-50 w-[330px] max-w-[calc(100vw-48px)] max-sm:fixed max-sm:inset-x-3 max-sm:top-auto max-sm:mt-2 max-sm:w-auto max-sm:max-w-none rounded-2xl border border-white/10 bg-[#121614] p-3 text-white shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          <div role="tablist" aria-label={label} className="mb-3 flex gap-1 rounded-full bg-white/10 p-1">
            {tab("range", "Range")}
            {tab("month", "Month")}
            {tab("year", "Year")}
          </div>

          {mode === "range" && (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => pickPreset(p)}
                    className={cn("flex items-center gap-1 rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors", value === p.label ? "border-[#4ADE80]/60 bg-[#1E9E5A]/30 text-white" : "border-white/15 text-white/80 hover:bg-white/10")}
                  >
                    {value === p.label && <Check size={12} className="text-[#4ADE80]" aria-hidden="true" />}
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="mb-2 flex items-center justify-between">
                <button type="button" aria-label="Previous" onClick={() => (pane === "years" ? setYearPage((y) => y - 12) : pane === "months" ? shiftMonth(-12) : shiftMonth(-1))} className={navBtn}>
                  <ChevronLeft size={18} />
                </button>
                <span className="flex items-center gap-1 text-[14px] font-semibold">
                  <button type="button" aria-label="Choose month" onClick={() => setPane((q) => (q === "months" ? "days" : "months"))} className={cn("rounded-full px-2.5 py-1 transition-colors hover:bg-white/10", pane === "months" && "bg-white/15")}>
                    {MONTHS_LONG[view.getMonth()]}
                  </button>
                  <button
                    type="button"
                    aria-label="Choose year"
                    onClick={() => {
                      setYearPage(Math.floor(view.getFullYear() / 12) * 12);
                      setPane((q) => (q === "years" ? "days" : "years"));
                    }}
                    className={cn("rounded-full px-2.5 py-1 transition-colors hover:bg-white/10", pane === "years" && "bg-white/15")}
                  >
                    {view.getFullYear()}
                  </button>
                </span>
                <button type="button" aria-label="Next" disabled={pane === "years" ? yearPage + 12 > today.getFullYear() : pane === "months" ? atCurrentYear : atCurrentMonth} onClick={() => (pane === "years" ? setYearPage((y) => y + 12) : pane === "months" ? shiftMonth(12) : shiftMonth(1))} className={navBtn}>
                  <ChevronRight size={18} />
                </button>
              </div>
              {pane === "months" && (
                <div className="grid grid-cols-3 gap-1.5">
                  {MONTHS.map((m, i) => (
                    <button
                      key={m}
                      type="button"
                      disabled={view.getFullYear() === today.getFullYear() && i > today.getMonth()}
                      onClick={() => {
                        setView(new Date(view.getFullYear(), i, 1));
                        setPane("days");
                      }}
                      className={cellBtn(i === view.getMonth())}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
              {pane === "years" && (
                <div className="grid grid-cols-3 gap-1.5">
                  {Array.from({ length: 12 }, (_, i) => yearPage + i).map((y) => (
                    <button
                      key={y}
                      type="button"
                      disabled={y > today.getFullYear()}
                      onClick={() => {
                        setView(new Date(y, view.getMonth(), 1));
                        setPane("days");
                      }}
                      className={cellBtn(y === view.getFullYear())}
                    >
                      {y}
                    </button>
                  ))}
                </div>
              )}
              {pane === "days" && (
                <>
              <div className="grid grid-cols-7 text-center text-[11.5px] font-semibold text-white/50">
                {WEEKDAYS.map((w) => (
                  <span key={w} className="py-1">
                    {w}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7" onMouseLeave={() => setHover(null)}>
                {cells.map((d, i) => {
                  if (!d) return <span key={`b${i}`} />;
                  const isEdge = !!lo && !!hi && (same(d, lo) || same(d, hi));
                  const inside = !!lo && !!hi && d > lo && d < hi;
                  const future = d > today;
                  return (
                    <button
                      key={d.getTime()}
                      type="button"
                      disabled={future}
                      onClick={() => pickDay(d)}
                      onMouseEnter={() => anchor && !future && setHover(d)}
                      aria-pressed={isEdge}
                      className={cn(
                        "h-9 text-[13px] transition-colors",
                        future && "cursor-not-allowed rounded-full text-white/25",
                        isEdge ? "rounded-full bg-[#1E9E5A] font-bold text-white" : inside ? "bg-[#1E9E5A]/25 text-white" : !future && "rounded-full text-white/85 hover:bg-white/10",
                        !isEdge && same(d, today) && "ring-1 ring-white/40",
                      )}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-center text-[12px] text-white/55">
                {anchor ? `Start ${fmtFull(anchor)}. Pick the end date.` : sel ? `${fmtFull(sel.start)} – ${fmtFull(sel.end)}` : "Pick a start date, then an end date."}
              </p>
                </>
              )}
            </>
          )}

          {mode === "month" && (
            <>
              <div className="mb-2 flex items-center justify-between">
                <button type="button" aria-label="Previous year" onClick={() => setYearBase((y) => y - 1)} className={navBtn}>
                  <ChevronLeft size={18} />
                </button>
                <span className="text-[14px] font-semibold">{yearBase}</span>
                <button type="button" aria-label="Next year" disabled={yearBase >= today.getFullYear()} onClick={() => setYearBase((y) => y + 1)} className={navBtn}>
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MONTHS.map((m) => (
                  <button key={m} type="button" disabled={yearBase === today.getFullYear() && MONTHS.indexOf(m) > today.getMonth()} onClick={() => commit(`${m} ${yearBase}`, { start: new Date(yearBase, MONTHS.indexOf(m), 1), end: new Date(yearBase, MONTHS.indexOf(m) + 1, 0) })} className={cellBtn(value === `${m} ${yearBase}`)}>
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}

          {mode === "year" && (
            <>
              <div className="mb-2 flex items-center justify-between">
                <button type="button" aria-label="Previous years" onClick={() => setYearPage((y) => y - 12)} className={navBtn}>
                  <ChevronLeft size={18} />
                </button>
                <span className="text-[14px] font-semibold">
                  {yearPage} – {yearPage + 11}
                </span>
                <button type="button" aria-label="Next years" disabled={yearPage + 12 > today.getFullYear()} onClick={() => setYearPage((y) => y + 12)} className={navBtn}>
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {Array.from({ length: 12 }, (_, i) => yearPage + i).map((y) => (
                  <button key={y} type="button" disabled={y > today.getFullYear()} onClick={() => commit(String(y), { start: new Date(y, 0, 1), end: new Date(y, 11, 31) })} className={cellBtn(value === String(y))}>
                    {y}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
            <span className="text-[12px] text-white/55">Default: {defaultLabel}</span>
            <button
              type="button"
              onClick={clear}
              disabled={value === defaultLabel}
              className="rounded-full px-3 py-1 text-[12.5px] font-semibold text-[#4ADE80] transition-colors hover:bg-white/10 disabled:cursor-default disabled:text-white/30 disabled:hover:bg-transparent"
            >
              Clear filter
            </button>
          </div>
        </div>
      )}
      </div>
      <button
        type="button"
        aria-label="Clear date filter"
        title="Clear filter (current month)"
        onClick={clear}
        disabled={value === defaultLabel}
        className={cn("group glass-pill flex shrink-0 items-center justify-center rounded-full border-2 border-transparent text-ink transition-[border-color,box-shadow,opacity] duration-200 enabled:hover:border-red-500 enabled:hover:text-red-600 enabled:focus-visible:border-red-500 disabled:cursor-default disabled:opacity-40", clearClassName ?? "h-11 w-11")}
      >
        <X size={18} strokeWidth={2.4} aria-hidden="true" className="transition-transform duration-300 ease-out group-enabled:group-hover:rotate-90 group-enabled:group-focus-visible:rotate-90 motion-reduce:transition-none" />
      </button>
    </div>
  );
}
