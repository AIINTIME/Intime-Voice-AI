"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export type DateFilterValue = { mode: "preset"; days: number | null } | { mode: "custom"; start: string; end: string };

/** Today's date as YYYY-MM-DD in IST — matches this app's established display/business timezone
 * (see frontend/src/features/calls/data/calls.ts's FIXED_TZ) rather than the viewer's own OS zone,
 * and bounds the "To" picker so a custom range can't reach into the future. */
export function todayIsoIst(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(
    new Date()
  );
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Converts a DateFilterValue into the {sinceDays} | {startDate, endDate} shape every list/export
 * API call already accepts. "Today" (days === 1) is deliberately NOT sent as sinceDays=1 — that
 * would mean "the last rolling 24 hours", which still shows most of yesterday afternoon/evening
 * for anyone checking before ~midnight IST (confirmed real bug report: "Today" selected, still
 * showing 14th Oct rows, because "now" was still within 14th Oct's last-24h window). "Today" must
 * mean the real IST calendar day instead, so it's sent as a same-day Custom range — reusing the
 * exact backend logic (ist_day_range_to_utc) already built for the Custom date picker, no new
 * backend code needed. Every other preset (7/30/90 days, All Time) keeps its existing rolling-
 * window meaning, unchanged — only "Today" gets this special-case treatment.*/
export function dateFilterToParams(
  dateFilter: DateFilterValue
): { sinceDays?: number | null; startDate?: string; endDate?: string } {
  if (dateFilter.mode === "custom") return { startDate: dateFilter.start, endDate: dateFilter.end };
  if (dateFilter.days === 1) {
    const today = todayIsoIst();
    return { startDate: today, endDate: today };
  }
  return { sinceDays: dateFilter.days };
}

/** Shared "Last 7 days / Last 30 days / ... / Custom" dropdown, reused by the Calls and Dashboard
 * pages. "Custom" reveals two native <input type="date"> pickers (From/To) — the browser's own
 * calendar UI, no date-picker library needed — and only commits a change on "Apply". */
export function DateRangeFilter({
  presets,
  value,
  onChange,
  formatPresetLabel,
  align = "left",
  glass = false,
}: {
  presets: { key: number | null; label: string }[];
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
  formatPresetLabel: (days: number | null) => string;
  align?: "left" | "right";
  /** Glass-styled trigger and panel, for pages on the glass shell. */
  glass?: boolean;
}) {
  const t = useT();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(value.mode === "custom" ? value.start : "");
  const [draftEnd, setDraftEnd] = useState(value.mode === "custom" ? value.end : "");
  const today = todayIsoIst();

  const label =
    value.mode === "custom"
      ? `${t("common.dateFilter.custom", "Custom")} · ${value.start} – ${value.end}`
      : formatPresetLabel(value.days);

  // A native <details> only toggles from its own summary, so close it on any outside press or Escape.
  useEffect(() => {
    const el = detailsRef.current;
    if (!el) return;
    const closeIfOutside = (e: PointerEvent) => {
      if (el.open && !el.contains(e.target as Node)) el.open = false;
    };
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.open) el.open = false;
    };
    document.addEventListener("pointerdown", closeIfOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeIfOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  function close() {
    setPickerOpen(false);
    if (detailsRef.current) detailsRef.current.open = false;
  }

  function choosePreset(days: number | null) {
    onChange({ mode: "preset", days });
    close();
  }

  function applyCustom() {
    if (!draftStart || !draftEnd || draftStart > draftEnd) return;
    onChange({ mode: "custom", start: draftStart, end: draftEnd });
    close();
  }

  return (
    <details ref={detailsRef} className="relative">
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center gap-2 text-sm font-medium transition-all duration-200 ease-soft",
          glass
            ? "glass-pill h-11 rounded-[14px] px-3.5 text-[13.5px] text-ink dark:text-ink-dark"
            : "rounded-xl bg-base px-4 py-2 text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
        )}
      >
        <Calendar size={glass ? 16 : 14} className={glass ? "text-accent-violet-600 dark:text-accent-violet-300" : undefined} />
        <span>{label}</span>
        <ChevronDown size={glass ? 16 : 14} className={glass ? "ml-auto text-ink-muted dark:text-ink-dark-muted" : undefined} />
      </summary>
      <div
        className={cn(
          "absolute top-full z-20 mt-2 w-64 rounded-xl border p-2",
          glass
            ? "rounded-[14px] border-white bg-white/[0.97] shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95"
            : "border-ink/10 bg-white shadow-2xl dark:border-white/10 dark:bg-[#141E19]",
          align === "right" ? "right-0" : "left-0"
        )}
      >
        {presets.map((preset) => (
          <button
            key={String(preset.key)}
            onClick={() => choosePreset(preset.key)}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink/5 dark:hover:bg-white/5",
              value.mode === "preset" && value.days === preset.key
                ? "font-semibold text-ink dark:text-ink-dark"
                : "text-ink-muted dark:text-ink-dark-muted"
            )}
          >
            {value.mode === "preset" && value.days === preset.key && <Check size={13} className="text-accent-blue-500" />}
            {formatPresetLabel(preset.key)}
          </button>
        ))}

        <button
          onClick={() => setPickerOpen((p) => !p)}
          className={cn(
            "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink/5 dark:hover:bg-white/5",
            value.mode === "custom" ? "font-semibold text-ink dark:text-ink-dark" : "text-ink-muted dark:text-ink-dark-muted"
          )}
        >
          {value.mode === "custom" && <Check size={13} className="text-accent-blue-500" />}
          {t("common.dateFilter.custom", "Custom")}
        </button>

        {pickerOpen && (
          <div className="mt-1 flex flex-col gap-2 rounded-lg bg-ink/[0.03] p-2 dark:bg-white/[0.04]">
            <label className="flex flex-col gap-1 text-[11px] text-ink-muted dark:text-ink-dark-muted">
              {t("common.dateFilter.from", "From")}
              <input
                type="date"
                value={draftStart}
                max={draftEnd || today}
                onChange={(e) => setDraftStart(e.target.value)}
                className="rounded-lg bg-base px-2 py-1.5 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-ink-muted dark:text-ink-dark-muted">
              {t("common.dateFilter.to", "To")}
              <input
                type="date"
                value={draftEnd}
                min={draftStart}
                max={today}
                onChange={(e) => setDraftEnd(e.target.value)}
                className="rounded-lg bg-base px-2 py-1.5 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </label>
            <button
              disabled={!draftStart || !draftEnd || draftStart > draftEnd}
              onClick={applyCustom}
              className="self-end rounded-lg bg-gradient-accent px-3 py-1.5 text-xs font-semibold text-white shadow-neu-raised-sm disabled:cursor-not-allowed disabled:opacity-40 dark:shadow-none"
            >
              {t("common.dateFilter.apply", "Apply")}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
