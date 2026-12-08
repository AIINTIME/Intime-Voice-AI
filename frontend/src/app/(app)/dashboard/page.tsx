"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown, ArrowRight, ArrowUp, ChartLine, Check, CircleCheck, Ellipsis, Filter, Languages as LanguagesIcon, MessageSquareText, Plus, X,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { requestSidebarCollapse } from "@/components/layout/sidebar-collapse";
import { useRightDockElement } from "@/components/layout/right-dock";
import { Modal } from "@/components/ui/modal";
import { headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { DashIcon } from "@/features/dashboard/components/dash-icon";
import { GeminiSpark } from "@/features/dashboard/components/gemini-spark";
import { KpiBoard, type KpiVariant } from "@/features/dashboard/components/kpi-board";
import { KpiCard, type KpiView } from "@/features/dashboard/components/kpi-card";
import {
  KPI_META, KPI_PREVIEW_SAMPLES, LIVE_KPI_IDS, getLayoutServerSnapshot, getLayoutSnapshot, parseLayout, saveLayout, subscribeLayout,
} from "@/features/dashboard/lib/kpi-catalog";
import {
  PREVIEW_ALERTS, PREVIEW_CALLS_OUTCOMES, PREVIEW_FUNNEL, PREVIEW_LANGUAGES, PREVIEW_RECENT, PREVIEW_TOP_AGENTS,
  type AlertItem, type RecentRow,
} from "@/features/dashboard/lib/preview-data";
import { smoothPath, type Point } from "@/features/dashboard/lib/smooth-path";
import {
  getDailyTrend,
  getAgentLeaderboard,
  getDashboardAlerts,
  getLanguageDistribution,
  type AgentLeaderboardItem,
  type DailyTrendPoint,
  type DashboardAlert,
  type LanguageShareItem,
  type TrendGranularity,
} from "@/features/dashboard/api/dashboard";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { listCalls, type CallRecord } from "@/features/calls/api/calls";
import { DateRangeFilter, dateFilterToParams, todayIsoIst, type DateFilterValue } from "@/components/ui/date-range-filter";
import { GlassSelect } from "@/features/telephony/components/telephony-ui";
import {
  campaignFunnel, rankColors,
  type CallsOutcomes, type FunnelStage, type Kpi,
} from "@mock/dashboard/dashboard";
import type { Locale } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import "@/features/dashboard/dashboard.css";

type TFn = (key: string, fallback?: string) => string;

const POLL_MS = 30_000;
const ALERTS_IN_CARD = 4;
const TOP_AGENTS_SHOWN = 6;
const TOP_AGENT_METRICS: { key: "qualified" | "connect"; i18n: string; fallback: string }[] = [
  { key: "qualified", i18n: "dashboard.top.qualified", fallback: "Qualified Leads" },
  { key: "connect", i18n: "dashboard.top.connect", fallback: "Connect Rate" },
];
// "Appointments" deliberately excluded from this selector — confirmed in the Dashboard KPI audit
// that no appointment concept exists anywhere in this schema, unlike qualified/connect which are
// both real, computed by GET /api/dashboard/agent-leaderboard.

// The top-bar language menu drives the dashboard's language filter: picking a non-English UI
// language also narrows the numbers to agents whose Agent Studio "Primary Language" matches. The
// English locales deliberately map to "no filter" — English is the default UI language, so
// filtering by it would silently hide every agent that has no language set (or another one).
const LOCALE_AGENT_LANGUAGE: Partial<Record<Locale, string>> = {
  hi: "Hindi", bn: "Bengali", ta: "Tamil", te: "Telugu", mr: "Marathi", es: "Spanish", fr: "French", de: "German",
};

// Agent Studio's Primary Language options are stored as English names; these map them to ISO codes
// so Intl.DisplayNames can show them in whichever language the dashboard is currently in.
const LANGUAGE_CODES: Record<string, string> = {
  English: "en", Hindi: "hi", Bengali: "bn", Marathi: "mr", Tamil: "ta", Telugu: "te", Kannada: "kn", Malayalam: "ml",
  Gujarati: "gu", Punjabi: "pa", Odia: "or", Assamese: "as", Urdu: "ur", Arabic: "ar", Spanish: "es", French: "fr", German: "de",
};

const LANGUAGE_COLORS = ["#2f9a6a", "#22c55e", "#8b5cf6", "#f59e0b", "#ef4444", "#14b8a6"];
const LANGUAGE_NEUTRAL_COLOR = "#8fa79c";

function localizedLanguageName(name: string, locale: string): string {
  const code = LANGUAGE_CODES[name];
  if (!code) return name;
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? name;
  } catch {
    return name;
  }
}

/** The shared i18n `t` has no interpolation, so `{name}` placeholders are filled in here. */
function fmt(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

function timeAgo(iso: string, t: TFn): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return t("dashboard.time.now", "just now");
  if (mins < 60) return fmt(t("dashboard.time.min", "{n}m ago"), { n: mins });
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return fmt(t("dashboard.time.hour", "{n}h ago"), { n: hrs });
  return fmt(t("dashboard.time.day", "{n}d ago"), { n: Math.round(hrs / 24) });
}

function outcomeTone(disposition: string): "green" | "blue" | "orange" | "red" | "gray" {
  if (disposition === "Qualified Lead") return "green";
  if (disposition === "failed") return "red";
  if (disposition === "no_answer" || disposition === "in_progress") return "gray";
  if (disposition === "Follow-up Needed") return "orange";
  return "blue";
}

function fmtCallDuration(sec: number | null): string {
  if (!sec) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const DATE_RANGE_PRESET_KEYS: { key: number | null; i18n: string; fallback: string }[] = [
  { key: 1, i18n: "dashboard.date.today", fallback: "Today" },
  { key: 7, i18n: "dashboard.date.last7", fallback: "Last 7 days" },
  { key: 30, i18n: "dashboard.date.last30", fallback: "Last 30 days" },
  { key: null, i18n: "dashboard.date.allTime", fallback: "All Time" },
];

function presetLabel(days: number | null, t: TFn): string {
  const preset = DATE_RANGE_PRESET_KEYS.find((p) => p.key === days);
  return preset ? t(preset.i18n, preset.fallback) : t("dashboard.date.custom", "Custom Range");
}

/** Converts the shared DateRangeFilter value into GET /api/dashboard/daily-trend's own param
 *  shape (days | start/end — not the sinceDays shape dateFilterToParams produces, since a daily
 *  chart needs an actual bucketed window, not just "since N days ago"). Always asks for
 *  granularity "auto" so wide ranges come back rolled up into weeks/months. */
function dateFilterToTrendParams(filter: DateFilterValue): { days?: number; startDate?: string; endDate?: string } {
  if (filter.mode === "custom") return { startDate: filter.start, endDate: filter.end };
  if (filter.days === null) {
    // "All Time" — "wide enough"; the backend clamps the start to the first call that exists.
    return { startDate: "2000-01-01", endDate: todayIsoIst() };
  }
  // Always fetch at least 7 trailing days so the chart/sparklines have real shape even when
  // "Today" is selected — the headline KPI numbers still only use the most recent day in that
  // case (see buildRealKpiOverrides' "today" mode), this only widens what the chart/sparkline see.
  return { days: Math.max(filter.days, 7) };
}

// Below this line: real-data wiring for the 3 KPIs/chart lines backed by the actual database
// (Calls Today, Connected Calls, Qualified Leads) — see GET /api/dashboard/daily-trend
// (backend/app/routers/dashboard.py). Appointments/Revenue/Conversion Rate and the Campaign
// Funnel widget show a zero state (see ZERO_KPI_VALUES / ZERO_FUNNEL below): those concepts don't exist
// anywhere in the real schema yet (no appointment/billing field, no real Campaign model) — see the
// dashboard KPI audit this change is based on. Flip them over once those features are real.

const REAL_KPI_KEYS = ["calls", "connected", "qualified"] as const;
type RealKpiKey = (typeof REAL_KPI_KEYS)[number];

const FUNNEL_KEYS = ["uploaded", "attempted", "connected", "qualified", "appointments", "converted"] as const;
const FUNNEL_FALLBACKS = ["Uploaded Contacts", "Calls Attempted", "Connected", "Qualified", "Appointments", "Converted"];

// Zero state for the widgets that have no real data yet. The sample numbers in the mock file are no longer shown:
// Appointments, Revenue and Conversion Rate read 0 with a flat line, and every Campaign Funnel stage counts 0.
// The funnel keeps its labels, colours and decorative shape. Replace these with real values when those features exist.
const ZERO_KPI_VALUES: Record<string, string> = { appointments: "0", revenue: "₹ 0", conversion: "0%" };
const ZERO_FUNNEL = campaignFunnel.map((s) => ({ ...s, value: 0 }));

function formatCount(n: number): string {
  return n.toLocaleString("en-IN");
}

// Compact ticks ("12K", "1.2L") keep the Y axis narrow however large the totals get.
const compactNumber = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
function formatAxisTick(n: number): string {
  return n < 1000 ? formatCount(n) : compactNumber.format(n);
}

/** A "nice" Y scale (steps of 1/2/5 × 10^k) so the axis reads cleanly for any magnitude — 7 calls
 *  or 700,000 — instead of fixed buckets that produce odd ticks once values get large. */
function niceScale(maxVal: number): { yMax: number; yTicks: number[] } {
  const target = Math.max(maxVal, 1);
  const rawStep = target / 4;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const step = Math.max(1, (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag);
  const intervals = Math.max(1, Math.ceil(target / step));
  return { yMax: intervals * step, yTicks: Array.from({ length: intervals + 1 }, (_, i) => i * step) };
}

function pctDelta(today: number, yesterday: number): Kpi["delta"] {
  if (yesterday === 0) {
    return today > 0 ? { dir: "up", pct: "new", good: true } : { dir: "up", pct: "0%", good: true };
  }
  const change = ((today - yesterday) / yesterday) * 100;
  const dir = change >= 0 ? "up" : "down";
  return { dir, pct: `${Math.abs(Math.round(change))}%`, good: change >= 0 };
}

const NO_COMPARISON_DELTA: Kpi["delta"] = { dir: "up", pct: "—", good: true };

/** "today" mode (the default, 1-day preset): headline = the trend's last day, delta = vs the day
 *  before — matches the card's literal "Calls Today"/"vs. yesterday" wording. "range" mode (any
 *  other date-range selection): headline = the SUM across the whole selected window, since the
 *  card no longer means literally "today" once a range is picked; "vs. yesterday" doesn't apply
 *  to a multi-day total, so the delta is shown as a plain dash instead of a fabricated number. */
function buildRealKpiOverrides(
  trend: DailyTrendPoint[],
  mode: "today" | "range"
): Record<RealKpiKey, { value: string; delta: Kpi["delta"]; trend: number[] }> {
  const last = trend.length - 1;
  const prev = Math.max(0, last - 1);
  const series: Record<RealKpiKey, number[]> = {
    calls: trend.map((p) => p.totalCalls),
    connected: trend.map((p) => p.connectedCalls),
    qualified: trend.map((p) => p.qualifiedLeads),
  };
  const out = {} as Record<RealKpiKey, { value: string; delta: Kpi["delta"]; trend: number[] }>;
  for (const key of REAL_KPI_KEYS) {
    const values = series[key];
    if (mode === "today") {
      out[key] = { value: formatCount(values[last]), delta: pctDelta(values[last], values[prev]), trend: values };
    } else {
      const total = values.reduce((sum, v) => sum + v, 0);
      out[key] = { value: formatCount(total), delta: NO_COMPARISON_DELTA, trend: values };
    }
  }
  return out;
}

const rateOf = (num: number, den: number) => (den > 0 ? (num / den) * 100 : 0);
const fmtRate = (n: number) => `${Math.round(n * 10) / 10}%`;

/** Same today/range rules as buildRealKpiOverrides, for KPIs that are a ratio of two trend series. */
function buildRateOverride(
  trend: DailyTrendPoint[],
  pick: (p: DailyTrendPoint) => [number, number],
  mode: "today" | "range"
): { value: string; delta: Kpi["delta"]; trend: number[] } {
  const series = trend.map((p) => rateOf(...pick(p)));
  if (mode === "today") {
    const last = series.length - 1;
    const prev = Math.max(0, last - 1);
    return { value: fmtRate(series[last]), delta: pctDelta(series[last], series[prev]), trend: series };
  }
  const num = trend.reduce((sum, p) => sum + pick(p)[0], 0);
  const den = trend.reduce((sum, p) => sum + pick(p)[1], 0);
  return { value: fmtRate(rateOf(num, den)), delta: NO_COMPARISON_DELTA, trend: series };
}

function isoLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function previousBucket(date: string, granularity: TrendGranularity): string {
  const d = new Date(`${date}T00:00:00`);
  if (granularity === "month") d.setMonth(d.getMonth() - 1);
  else d.setDate(d.getDate() - (granularity === "week" ? 7 : 1));
  return isoLocalDate(d);
}

function buildRealCallsOutcomes(
  trend: DailyTrendPoint[],
  rangeLabel: string,
  granularity: TrendGranularity,
  locale: string,
  t: TFn
): CallsOutcomes {
  // CallsChart's own coordinate math divides by (labels.length - 1) — a single real bucket (e.g. a
  // 1-day custom range) would divide by zero, so pad to at least 2 points with a zero-value lead-in
  // rather than touching that math in several places.
  if (trend.length === 1) {
    const only = trend[0];
    trend = [{ date: previousBucket(only.date, granularity), totalCalls: 0, connectedCalls: 0, qualifiedLeads: 0 }, only];
  }
  const labels = trend.map((p) => {
    const d = new Date(`${p.date}T00:00:00`);
    const monthDay = d.toLocaleDateString(locale, { month: "short", day: "numeric" });
    if (granularity === "month") {
      return {
        day: d.toLocaleDateString(locale, { month: "short" }),
        weekday: String(d.getFullYear()),
        full: d.toLocaleDateString(locale, { month: "long", year: "numeric" }),
      };
    }
    if (granularity === "week") {
      return { day: monthDay, weekday: "", full: fmt(t("dashboard.chart.weekOf", "Week of {date}"), { date: monthDay }) };
    }
    return { day: monthDay, weekday: d.toLocaleDateString(locale, { weekday: "short" }) };
  });
  const series = [
    { key: "total", label: t("dashboard.chart.total", "Total Calls"), color: "#1f9a72", values: trend.map((p) => p.totalCalls) },
    { key: "connected", label: t("dashboard.chart.connected", "Connected Calls"), color: "#8cc63f", values: trend.map((p) => p.connectedCalls) },
    { key: "qualified", label: t("dashboard.chart.qualified", "Qualified Leads"), color: "#8b5cf6", values: trend.map((p) => p.qualifiedLeads) },
  ];
  const { yMax, yTicks } = niceScale(Math.max(1, ...series.flatMap((s) => s.values)));
  return { range: rangeLabel, labels, series, yMax, yTicks };
}

function CardHead({ icon, title, sub, children }: { icon?: ReactNode; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="card-head">
      <div className="card-head-main">
        {icon && <span className="head-tile">{icon}</span>}
        <div>
          <h2 className="card-title">{title}</h2>
          <p className="card-sub">{sub}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

const AXIS_LABEL_MIN_PX = 62; // horizontal room one x-axis label needs before neighbours would touch
const DOTS_MAX_POINTS = 24; // beyond this the per-point dots turn the lines into a blur — hover shows one

function CallsChart({ data, ariaLabel }: { data: CallsOutcomes; ariaLabel: string }) {
  const uid = useId(); // gradient ids must be unique: a preview of this chart can be on screen at the same time as the real one
  const { labels, series, yMax, yTicks } = data;
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [hover, setHover] = useState<number | null>(null);

  // The chart is drawn at the real pixel size of its area, so it fills the card at any width.
  const areaRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 300 });
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.max(260, Math.round(width)), h: Math.max(200, Math.round(height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { w: W, h: H } = size;
  const m = { l: 44, r: 16, t: 14, b: 46 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const x = (i: number) => m.l + (i / (labels.length - 1)) * iw;
  const y = (v: number) => m.t + (1 - v / yMax) * ih;
  const stepPx = iw / (labels.length - 1);

  // Thin the x-axis to what physically fits so long ranges (weeks/months of data) never overlap.
  const labelEvery = Math.max(1, Math.ceil(AXIS_LABEL_MIN_PX / stepPx));
  const showLabel = (i: number) => i % labelEvery === 0;
  const showDots = labels.length <= DOTS_MAX_POINTS;
  const lineWidth = labels.length > 60 ? 2 : 2.6;

  const toggle = (key: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const visible = series.filter((s) => !hidden.has(s.key));

  return (
    <div className="chart-wrap">
      <div className="chart-area" ref={areaRef}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="line-chart" role="img" aria-label={ariaLabel}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${uid}-area-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.34" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
              </linearGradient>
            ))}
          </defs>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line x1={m.l} x2={W - m.r} y1={y(tick)} y2={y(tick)} stroke="rgba(86,137,115,0.22)" strokeDasharray={tick === 0 ? "0" : "3 5"} />
              <text x={m.l - 10} y={y(tick) + 4} textAnchor="end" className="axis-text">
                {formatAxisTick(tick)}
              </text>
            </g>
          ))}
          {labels.map(
            (l, i) =>
              showLabel(i) && (
                <text key={i} x={x(i)} y={H - 24} textAnchor="middle" className="axis-text">
                  <tspan x={x(i)}>{l.day}</tspan>
                  {l.weekday && (
                    <tspan x={x(i)} dy="14">
                      {l.weekday}
                    </tspan>
                  )}
                </text>
              )
          )}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="rgba(40,134,91,0.45)" strokeDasharray="3 3" />}
          <g className="series-wipe">
            {visible.map((s) => {
              const pts: Point[] = s.values.map((v, i) => [x(i), y(v)]);
              const line = smoothPath(pts);
              return (
                <g key={s.key}>
                  <path d={`${line} L${x(labels.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${uid}-area-${s.key})`} />
                  <path d={line} fill="none" stroke={s.color} strokeWidth={lineWidth} strokeLinecap="round" strokeLinejoin="round" />
                  {pts.map(([px, py], i) =>
                    showDots || hover === i ? <circle key={i} cx={px} cy={py} r={hover === i ? 6 : 4.5} fill={s.color} stroke="#fff" strokeWidth="2" className="dot" /> : null
                  )}
                </g>
              );
            })}
          </g>
          {labels.map((_, i) => (
            <rect
              key={i}
              x={x(i) - stepPx / 2}
              y={m.t}
              width={stepPx}
              height={ih}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>

        {hover !== null && (
          <div className="chart-tip" style={{ left: `clamp(86px, ${Math.min(80, Math.max(20, (x(hover) / W) * 100))}%, calc(100% - 86px))` }}>
            <strong>{labels[hover].full ?? `${labels[hover].day} · ${labels[hover].weekday}`}</strong>
            {visible.map((s) => (
              <div key={s.key}>
                <i style={{ background: s.color }} />
                <span>{s.label}</span>
                <b>{formatCount(s.values[hover])}</b>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="legend">
        {series.map((s) => (
          <button key={s.key} type="button" className={hidden.has(s.key) ? "is-off" : ""} onClick={() => toggle(s.key)} aria-pressed={!hidden.has(s.key)}>
            <i style={{ background: s.color }} />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Funnel({ t, stages }: { t: TFn; stages: FunnelStage[] }) {
  const uid = useId(); // unique gradient ids (see CallsChart)
  // Decorative taper: width steps down evenly, independent of the (very skewed) real values.
  const n = stages.length;
  const W = 200;
  const rowH = 44;
  const gap = 4;
  const H = n * rowH + (n - 1) * gap;
  const widthAt = (i: number) => W * (1 - (i / n) * 0.78);

  return (
    <div className="funnel">
      <svg viewBox={`0 0 ${W} ${H}`} className="funnel-svg" aria-hidden="true">
        <defs>
          {stages.map((s, i) => (
            <linearGradient key={s.label} id={`${uid}-fun-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color2} />
              <stop offset="100%" stopColor={s.color} />
            </linearGradient>
          ))}
          <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.38" />
            <stop offset="45%" stopColor="#fff" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.07" />
          </linearGradient>
        </defs>
        {stages.map((s, i) => {
          const top = widthAt(i);
          const bottom = widthAt(i + 1);
          const yy = i * (rowH + gap);
          const cx = W / 2;
          const pts = `${cx - top / 2},${yy} ${cx + top / 2},${yy} ${cx + bottom / 2},${yy + rowH} ${cx - bottom / 2},${yy + rowH}`;
          return (
            <g key={s.label} className="funnel-seg" style={{ animationDelay: `${0.25 + i * 0.09}s` }}>
              <polygon fill={`url(#${uid}-fun-${i})`} points={pts} />
              <polygon fill="url(#${uid}-sheen)" points={pts} />
            </g>
          );
        })}
      </svg>
      <ul className="funnel-list" style={{ gap: `${gap}px` }}>
        {stages.map((s, i) => (
          <li key={s.label} style={{ height: rowH }}>
            <i style={{ background: s.color, color: s.color }} />
            <div>
              <strong style={{ color: s.color }}>{s.value.toLocaleString("en-IN")}</strong>
              <span>{t(`dashboard.funnel.${FUNNEL_KEYS[i]}`, FUNNEL_FALLBACKS[i])}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Languages({ items, locale, t }: { items: LanguageShareItem[] | null; locale: string; t: TFn }) {
  if (items === null) {
    return <p className="lang-empty">{t("common.loading", "Loading…")}</p>;
  }
  if (items.length === 0) {
    return <p className="lang-empty">{t("dashboard.langDist.empty", "No calls in this period yet.")}</p>;
  }
  const maxPct = Math.max(1, ...items.map((l) => l.pct));
  let colorIdx = 0;
  return (
    <ul className="lang-list">
      {items.map((l, i) => {
        const neutral = l.language === "" || l.language === "__other__";
        const color = neutral ? LANGUAGE_NEUTRAL_COLOR : LANGUAGE_COLORS[colorIdx++ % LANGUAGE_COLORS.length];
        const name =
          l.language === "__other__"
            ? t("dashboard.langDist.other", "Other")
            : l.language === ""
              ? t("dashboard.langDist.notSet", "Not set")
              : localizedLanguageName(l.language, locale);
        return (
          <li key={l.language || "__unset__"}>
            <span className="lang-name" title={name}>{name}</span>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{
                  width: `${Math.max(2, (l.pct / maxPct) * 100)}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                  boxShadow: `0 2px 8px ${color}66`,
                  animationDelay: `${0.2 + i * 0.07}s`,
                }}
              />
            </div>
            <span className="lang-pct" title={`${formatCount(l.calls)}`}>{l.pct}%</span>
          </li>
        );
      })}
    </ul>
  );
}

function TopAgents({ items, t }: { items: AgentLeaderboardItem[]; t: TFn }) {
  const [metric, setMetric] = useState<"qualified" | "connect">("qualified");
  const valueOf = (a: AgentLeaderboardItem) => (metric === "qualified" ? a.qualifiedLeads : a.connectRate);
  const ranked = [...items].sort((a, b) => valueOf(b) - valueOf(a) || b.dials - a.dials).slice(0, TOP_AGENTS_SHOWN);
  const max = Math.max(1, ...ranked.map(valueOf));
  // Connect Rate is already a percentage, so its bars read as "how full out of 100%"; Qualified
  // Leads is a count, so its bars are scaled against the best agent instead.
  const barPct = (v: number) => (metric === "connect" ? Math.min(100, v) : (v / max) * 100);

  return (
    <div className="card card-pad lift">
      <div className="card-head">
        <h2 className="card-title">{t("dashboard.top.title", "Top Agent Performance")}</h2>
        <select className="select select-sm" value={metric} onChange={(e) => setMetric(e.target.value as "qualified" | "connect")} aria-label={t("dashboard.top.title", "Top Agent Performance")}>
          {TOP_AGENT_METRICS.map((m) => (
            <option key={m.key} value={m.key}>
              {t(m.i18n, m.fallback)}
            </option>
          ))}
        </select>
      </div>
      {ranked.length === 0 ? (
        <p className="px-1 py-4 text-[13px] text-ink-muted">{t("dashboard.top.empty", "No outbound calls yet for the selected filters.")}</p>
      ) : (
        <ol className="rank-list">
          {ranked.map((a, i) => {
            const color = rankColors[i % rankColors.length];
            const value = valueOf(a);
            return (
              <li key={a.agentId}>
                <span className={`rank-num${i === 0 ? " first" : ""}`}>{i + 1}</span>
                <span className="rank-name">
                  <b title={a.agentName}>{a.agentName}</b>
                  <small>{fmt(t("dashboard.top.dials", "{n} calls"), { n: formatCount(a.dials) })}</small>
                </span>
                <strong className="rank-val">{metric === "connect" ? `${value.toFixed(1)}%` : formatCount(value)}</strong>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${value > 0 ? Math.max(3, barPct(value)) : 0}%`,
                      background: `linear-gradient(90deg, ${color}, ${color}b0)`,
                      boxShadow: `0 2px 8px ${color}66`,
                      animationDelay: `${0.2 + i * 0.08}s`,
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

const SEVERITY_TONE = { High: "red", Medium: "orange", Low: "blue" } as const;
const SEVERITY_ICON = { High: "CircleAlert", Medium: "TriangleAlert", Low: "Info" } as const;
const SEVERITY_I18N = { High: "dashboard.alerts.high", Medium: "dashboard.alerts.medium", Low: "dashboard.alerts.low" } as const;
const MODAL_BADGE_CLS = {
  red: "bg-red-500/15 text-red-600",
  orange: "bg-amber-500/15 text-amber-700",
  blue: "bg-accent-violet-500/15 text-accent-violet-700",
} as const;

/** Alert copy comes from the backend as a `code` + `params`; the page translates by code and only
 *  falls back to the server's English text if a locale has no entry for it. */
function alertCopy(a: AlertItem, t: TFn): { title: string; detail: string } {
  return {
    title: t(`dashboard.alerts.${a.code}.title`, a.title),
    detail: fmt(t(`dashboard.alerts.${a.code}.detail`, a.detail), a.params),
  };
}

function AlertsCard({ alerts, t }: { alerts: AlertItem[] | null; t: TFn }) {
  const [open, setOpen] = useState(false);
  const shown = (alerts ?? []).slice(0, ALERTS_IN_CARD);

  return (
    <div className="card card-pad lift alerts-card">
      <CardHead title={t("dashboard.alerts.title", "Alerts & Exceptions")} sub={t("dashboard.alerts.sub", "Operational issues requiring attention.")}>
        {alerts !== null && alerts.length > 0 && (
          <button type="button" className="btn btn-sm btn-xs" onClick={() => setOpen(true)}>
            {t("dashboard.alerts.viewAll", "View all")} ({alerts.length})
          </button>
        )}
      </CardHead>

      {alerts === null ? (
        <p className="alerts-empty">{t("common.loading", "Loading…")}</p>
      ) : alerts.length === 0 ? (
        <div className="alerts-empty">
          <CircleCheck size={28} className="text-status-success" />
          <p>{t("dashboard.alerts.empty", "All clear — no operational issues right now.")}</p>
        </div>
      ) : (
        <ul className="alert-list">
          {shown.map((a) => {
            const copy = alertCopy(a, t);
            const tone = SEVERITY_TONE[a.severity];
            return (
              <li key={a.id}>
                <span className={`alert-icon tone-${tone}${a.severity === "High" ? " is-high" : ""}`}>
                  <DashIcon name={SEVERITY_ICON[a.severity]} size={16} />
                </span>
                <div className="alert-body">
                  <strong>{copy.title}</strong>
                  <small>{copy.detail}</small>
                </div>
                <div className="alert-meta">
                  <small>{timeAgo(a.time, t)}</small>
                  <span className={`badge tone-${tone}`}>{t(SEVERITY_I18N[a.severity], a.severity)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("dashboard.alerts.dialogTitle", "All alerts")} subtitle={t("dashboard.alerts.sub", "Operational issues requiring attention.")} width="max-w-xl">
        <ul className="flex flex-col gap-4">
          {(alerts ?? []).map((a) => {
            const copy = alertCopy(a, t);
            const tone = SEVERITY_TONE[a.severity];
            return (
              <li key={a.id} className="flex items-start gap-3">
                <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", MODAL_BADGE_CLS[tone])}>
                  <DashIcon name={SEVERITY_ICON[a.severity]} size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-ink">{copy.title}</p>
                  <p className="text-[12.5px] text-ink-muted">{copy.detail}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="whitespace-nowrap text-[11.5px] text-ink-muted">{timeAgo(a.time, t)}</span>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", MODAL_BADGE_CLS[tone])}>{t(SEVERITY_I18N[a.severity], a.severity)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </Modal>
    </div>
  );
}

function RecentConversationsCard({
  rows, languageOf, locale, t,
}: {
  rows: RecentRow[] | null;
  languageOf: (row: RecentRow) => string | null | undefined;
  locale: string;
  t: TFn;
}) {
  return (
    <div className="card card-pad lift">
      <CardHead icon={<MessageSquareText size={20} />} title={t("dashboard.recent.title", "Recent Conversations")} sub={t("dashboard.recent.sub", "Latest completed and in-progress interactions")}>
        <Link href="/calls" className="btn btn-sm">
          {t("dashboard.recent.viewAll", "View all")} <ArrowRight size={14} />
        </Link>
      </CardHead>
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th>{t("dashboard.recent.contact", "Contact")}</th>
              <th>{t("dashboard.recent.agent", "Agent")}</th>
              <th>{t("dashboard.recent.language", "Language")}</th>
              <th>{t("dashboard.recent.duration", "Duration")}</th>
              <th>{t("dashboard.recent.outcome", "Outcome")}</th>
              <th>{t("dashboard.recent.status", "Status")}</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-ink-muted">
                  {t("dashboard.recent.loading", "Loading…")}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-ink-muted">
                  {t("dashboard.recent.none", "No calls yet.")}
                </td>
              </tr>
            ) : (
              rows.map((c) => {
                const name = c.contactName ?? "Unknown";
                const initials = name
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase();
                const statusLabel = c.isLive
                  ? t("dashboard.recent.live", "Live")
                  : c.disposition === "in_progress"
                    ? t("dashboard.recent.pending", "Pending")
                    : t("dashboard.recent.completed", "Completed");
                // Calls have no detected-language field; this is the placing agent's
                // configured Primary Language, or "—" when the agent has none set.
                const agentLanguage = languageOf(c);
                return (
                  <tr key={c.id}>
                    <td data-label={t("dashboard.recent.contact", "Contact")}>
                      <div className="contact">
                        <span className="contact-avatar">{initials}</span>
                        <div className="stack">
                          <strong>{name}</strong>
                          <small>{c.contactPhone ?? "—"}</small>
                        </div>
                      </div>
                    </td>
                    <td data-label={t("dashboard.recent.agent", "Agent")}>{c.agentName ?? "—"}</td>
                    <td data-label={t("dashboard.recent.language", "Language")}>{agentLanguage ? localizedLanguageName(agentLanguage, locale) : "—"}</td>
                    <td data-label={t("dashboard.recent.duration", "Duration")}>{fmtCallDuration(c.durationSec)}</td>
                    <td data-label={t("dashboard.recent.outcome", "Outcome")}>
                      <span className={`badge tone-${outcomeTone(c.disposition)}`}>{c.disposition}</span>
                    </td>
                    <td data-label={t("dashboard.recent.status", "Status")}>
                      <span className={`badge tone-${c.isLive ? "blue" : "green"}${c.isLive ? " is-live" : ""}`}>{statusLabel}</span>
                    </td>
                    <td className="cell-actions">
                      <button type="button" className="icon-btn sm" aria-label={`More actions for ${name}`}>
                        <Ellipsis size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { locale, t } = useLanguage();
  const [trend, setTrend] = useState<{ data: DailyTrendPoint[]; granularity: TrendGranularity } | null>(null);
  const [trendFailed, setTrendFailed] = useState(false);
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ mode: "preset", days: 1 });
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentsLoaded, setAgentsLoaded] = useState(false);
  const [editingKpis, setEditingKpis] = useState(false);
  // The Add KPI panel lives in the app shell's right-hand slot, outside this page's card (like the left navigation).
  const kpiDock = useRightDockElement();
  // The KPI layout is saved in this browser. `undefined` = not read yet (server render), so nothing flashes.
  const savedLayout = useSyncExternalStore(subscribeLayout, getLayoutSnapshot, getLayoutServerSnapshot);
  const layoutReady = savedLayout !== undefined;
  const layout = useMemo(() => parseLayout(savedLayout), [savedLayout]);

  // While the Add KPI panel is open the main sidebar folds to its icon rail; it springs back (to the user's own
  // setting) when the panel closes, and also if the user leaves the page with the panel open.
  useEffect(() => {
    if (!editingKpis) return undefined;
    return requestSidebarCollapse();
  }, [editingKpis]);
  const [agentId, setAgentId] = useState<string>("");
  const [languageFilterOffFor, setLanguageFilterOffFor] = useState<Locale | null>(null);
  const [leaderboard, setLeaderboard] = useState<AgentLeaderboardItem[]>([]);
  const [languageShare, setLanguageShare] = useState<LanguageShareItem[] | null>(null);
  const [alerts, setAlerts] = useState<DashboardAlert[] | null>(null);
  const [recentCalls, setRecentCalls] = useState<CallRecord[] | null>(null);

  // Clearing the language chip is remembered per locale, so a fresh pick in the top bar re-arms it.
  const language = languageFilterOffFor === locale ? "" : (LOCALE_AGENT_LANGUAGE[locale] ?? "");

  // The agent picker lists every agent created in Agent Studio.
  useEffect(() => {
    let cancelled = false;
    listAgents({ pageSize: 100 })
      .then((res) => {
        if (!cancelled) {
          setAgents(res.agents);
          setAgentsLoaded(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const selectedAgent = agents.find((a) => a.id === agentId) ?? null;
  const agentLanguageById = new Map(agents.map((a) => [a.id, a.primaryLanguage] as const));

  useEffect(() => {
    let cancelled = false;
    getDailyTrend({ ...dateFilterToTrendParams(dateFilter), agentId: agentId || null, language: language || null, granularity: "auto" })
      .then((res) => {
        if (cancelled) return;
        setTrend(res);
        setTrendFailed(false);
      })
      .catch(() => {
        if (!cancelled) setTrendFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [dateFilter, agentId, language]);

  useEffect(() => {
    let cancelled = false;
    getAgentLeaderboard({ ...dateFilterToParams(dateFilter), agentId: agentId || null, language: language || null, limit: 10 })
      .then((res) => {
        if (!cancelled) setLeaderboard(res.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dateFilter, agentId, language]);

  // Deliberately NOT filtered by the language selection — a distribution narrowed to one language
  // would always read 100%.
  useEffect(() => {
    let cancelled = false;
    getLanguageDistribution({ ...dateFilterToParams(dateFilter), agentId: agentId || null })
      .then((res) => {
        if (!cancelled) setLanguageShare(res.data);
      })
      .catch(() => {
        if (!cancelled) setLanguageShare([]);
      });
    return () => {
      cancelled = true;
    };
  }, [dateFilter, agentId]);

  // Alerts and Recent Conversations both reflect live, fast-changing state (a call can finish or a
  // new one can start at any moment) — refreshed on an interval rather than only once on mount,
  // same cadence as the notification bell's own polling.
  const selectedAgentName = selectedAgent?.name ?? null;
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getDashboardAlerts(agentId || null)
        .then((res) => {
          if (!cancelled) setAlerts(res.data);
        })
        .catch(() => {});
    };
    load();
    const interval = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [agentId]);

  useEffect(() => {
    // An agent picked but not yet resolved to a name (agents still loading) would fetch unfiltered
    // calls for a moment — wait for the name instead.
    if (agentId && !selectedAgentName) return undefined;
    let cancelled = false;
    const load = () => {
      listCalls({ limit: 5, sort: "desc", agent: selectedAgentName ? [selectedAgentName] : undefined })
        .then((res) => {
          if (!cancelled) setRecentCalls(res.calls);
        })
        .catch(() => {});
    };
    load();
    const interval = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [agentId, selectedAgentName]);

  const isTodayFilter = dateFilter.mode === "preset" && dateFilter.days === 1;
  const trendData = trend?.data ?? null;
  const granularity = trend?.granularity ?? "day";
  const hasRealData = trendData !== null && trendData.length >= 1;
  // Only the cards backed by the trend endpoint wait on it; the rest still use placeholder data.
  const trendLoading = trend === null && !trendFailed;
  const realKpiOverrides = hasRealData ? buildRealKpiOverrides(trendData, isTodayFilter ? "today" : "range") : null;
  const kpiLabel = (id: string): string => {
    if (id === "calls") return isTodayFilter ? t("dashboard.kpi.callsToday", "Calls Today") : t("dashboard.kpi.totalCalls", "Total Calls");
    const label = KPI_META[id].label;
    return t(label.key, label.fallback);
  };
  const kpiDescription = (id: string): string => {
    const d = KPI_META[id].description;
    return t(d.key, d.fallback);
  };

  const mode = isTodayFilter ? "today" : "range";
  const rateOverrides = hasRealData
    ? {
        connectRate: buildRateOverride(trendData, (p) => [p.connectedCalls, p.totalCalls], mode),
        qualRate: buildRateOverride(trendData, (p) => [p.qualifiedLeads, p.connectedCalls], mode),
      }
    : null;
  const namedLanguages = (languageShare ?? []).filter((l) => l.language !== "" && l.language !== "__other__").length;
  const hasOtherLanguages = (languageShare ?? []).some((l) => l.language === "__other__");
  const topLeaderboardAgent = [...leaderboard].sort((a, b) => b.qualifiedLeads - a.qualifiedLeads || b.dials - a.dials)[0];
  const highAlerts = (alerts ?? []).filter((a) => a.severity === "High").length;

  // One ready-to-draw KPI per catalogue entry; the board shows the ones the user placed on the page.
  const makeView = (id: string, patch: Partial<KpiView> = {}): KpiView => ({
    key: id,
    label: kpiLabel(id),
    icon: KPI_META[id].icon,
    color: KPI_META[id].color,
    design: KPI_META[id].design,
    value: "—",
    delta: NO_COMPARISON_DELTA,
    trend: [0, 0],
    ...patch,
  });
  const fromTrend = (id: RealKpiKey): KpiView => {
    const real = realKpiOverrides?.[id];
    return makeView(id, real ? { value: real.value, delta: real.delta, trend: real.trend, loading: trendLoading } : { loading: trendLoading });
  };
  const fromRate = (id: "connectRate" | "qualRate"): KpiView => {
    const real = rateOverrides?.[id];
    return makeView(id, real ? { value: real.value, delta: real.delta, trend: real.trend, loading: trendLoading } : { loading: trendLoading });
  };
  // Real-data version of every KPI (what a KPI shows once it is switched on in LIVE_KPI_IDS).
  const liveViews: Record<string, KpiView> = {
    calls: fromTrend("calls"),
    connected: fromTrend("connected"),
    qualified: fromTrend("qualified"),
    connectRate: fromRate("connectRate"),
    qualRate: fromRate("qualRate"),
    appointments: makeView("appointments", { value: ZERO_KPI_VALUES.appointments, trend: [0, 0] }),
    revenue: makeView("revenue", { value: ZERO_KPI_VALUES.revenue, trend: [0, 0] }),
    conversion: makeView("conversion", { value: ZERO_KPI_VALUES.conversion, trend: [0, 0] }),
    activeAgents: makeView("activeAgents", {
      value: formatCount(agents.filter((a) => a.status === "active").length),
      caption: fmt(t("dashboard.kpi.agentsTotal", "{n} in total"), { n: agents.length }),
      noSpark: true,
      loading: !agentsLoaded,
    }),
    openAlerts: makeView("openAlerts", {
      value: formatCount((alerts ?? []).length),
      caption: highAlerts > 0 ? fmt(t("dashboard.kpi.alertsHigh", "{n} high priority"), { n: highAlerts }) : t("dashboard.kpi.alertsNone", "No high priority alerts"),
      noSpark: true,
      loading: alerts === null,
    }),
    languagesUsed: makeView("languagesUsed", {
      value: `${namedLanguages}${hasOtherLanguages ? "+" : ""}`,
      caption: t("dashboard.kpi.languagesCaption", "Languages with calls"),
      noSpark: true,
      loading: languageShare === null,
    }),
    topAgent: makeView("topAgent", {
      value: topLeaderboardAgent && (topLeaderboardAgent.qualifiedLeads > 0 || topLeaderboardAgent.dials > 0) ? topLeaderboardAgent.agentName : "—",
      caption: topLeaderboardAgent && topLeaderboardAgent.qualifiedLeads > 0 ? fmt(t("dashboard.kpi.topAgentLeads", "{n} qualified leads"), { n: formatCount(topLeaderboardAgent.qualifiedLeads) }) : t("dashboard.kpi.topAgentNone", "No qualified leads yet"),
      noSpark: true,
      textValue: true,
    }),
  };
  // What a KPI shows when it is added to the page but has no live data behind it yet: a blank zero state.
  const noData = t("dashboard.kpi.noData", "No data yet");
  const zeroPatch: Record<string, Partial<KpiView>> = {
    connectRate: { value: "0%" },
    qualRate: { value: "0%" },
    appointments: { value: ZERO_KPI_VALUES.appointments },
    revenue: { value: ZERO_KPI_VALUES.revenue },
    conversion: { value: ZERO_KPI_VALUES.conversion },
    activeAgents: { value: "0", caption: noData, noSpark: true },
    openAlerts: { value: "0", caption: noData, noSpark: true },
    languagesUsed: { value: "0", caption: noData, noSpark: true },
    topAgent: { value: "—", caption: noData, noSpark: true, textValue: true },
  };
  const kpiViews: Record<string, KpiView> = Object.fromEntries(
    Object.keys(KPI_META).filter((id) => KPI_META[id].zone === "kpi").map((id) => [id, LIVE_KPI_IDS.has(id) ? liveViews[id] : makeView(id, zeroPatch[id])])
  );

  // The Add KPI panel previews every KPI with SAMPLE numbers, so people can see what they are adding. These never reach the page.
  const previewView = (id: string): KpiView => {
    const sample = KPI_PREVIEW_SAMPLES[id];
    return makeView(id, {
      value: sample.value,
      delta: sample.delta,
      trend: sample.trend,
      noSpark: sample.noSpark,
      textValue: sample.textValue,
      chips: sample.chips,
      caption: sample.caption ? fmt(t(sample.caption.key, sample.caption.fallback), sample.caption.params) : undefined,
    });
  };

  const renderKpiCard = (id: string, variant: KpiVariant) => {
    const view = variant === "preview" ? previewView(id) : kpiViews[id];
    if (!view) return null;
    return (
      <KpiCard
        kpi={view}
        label={kpiLabel(id)}
        vsYesterday={t("dashboard.kpi.vsYesterday", "vs. yesterday")}
        rangeTotal={t("dashboard.kpi.rangeTotal", "Selected range total")}
        plain={variant !== "grid"}
      />
    );
  };
  // "Today" still plots a trailing week (see dateFilterToTrendParams), so the chart's own chip says so.
  const rangeLabel = isTodayFilter ? presetLabel(7, t) : presetLabel(dateFilter.mode === "custom" ? -1 : dateFilter.days, t);
  const displayCallsOutcomes = hasRealData ? buildRealCallsOutcomes(trendData, rangeLabel, granularity, locale, t) : null;
  const granularityNote =
    granularity === "week" ? t("dashboard.chart.weekly", "Showing weekly totals") : granularity === "month" ? t("dashboard.chart.monthly", "Showing monthly totals") : "";
  const chartSub = [t("dashboard.chart.sub", "Volume and conversion trends for the selected period"), granularityNote].filter(Boolean).join(" · ");

  // The large widgets. On the page they use real data (or their own empty state); in the Add KPI panel they get mock data so the preview is a full card.
  const renderWidget = (id: string, variant: KpiVariant): ReactNode => {
    const preview = variant === "preview";
    switch (id) {
      case "callsChart": {
        const data = preview ? PREVIEW_CALLS_OUTCOMES : displayCallsOutcomes;
        return (
          <div className="card card-pad lift">
            <CardHead icon={<ChartLine size={20} />} title={t("dashboard.chart.title", "Calls & Outcomes")} sub={chartSub} />
            {data ? (
              <CallsChart data={data} ariaLabel={t("dashboard.chart.aria", "Calls and outcomes chart")} />
            ) : trendLoading ? (
              <div className="chart-wrap">
                <span className="skel skel-chart" aria-label={t("common.loading", "Loading…")} />
              </div>
            ) : (
              <p className="chart-error">{t("dashboard.chart.error", "Couldn't load chart data.")}</p>
            )}
          </div>
        );
      }
      case "funnel":
        return (
          <div className="card card-pad lift">
            <CardHead icon={<Filter size={20} />} title={t("dashboard.funnel.title", "Campaign Funnel")} sub={t("dashboard.funnel.sub", "From uploaded contacts to converted customers")} />
            <Funnel t={t} stages={preview ? PREVIEW_FUNNEL : ZERO_FUNNEL} />
          </div>
        );
      case "languages":
        return (
          <div className="card card-pad lift">
            <CardHead title={t("dashboard.langDist.title", "Language Distribution")} sub={t("dashboard.langDist.sub", "Share of calls by agent language")} />
            <Languages items={preview ? PREVIEW_LANGUAGES : languageShare} locale={locale} t={t} />
          </div>
        );
      case "recent":
        return (
          <RecentConversationsCard
            rows={preview ? PREVIEW_RECENT : recentCalls}
            // Calls have no detected-language field; this is the placing agent's configured Primary Language, or "—" when it has none.
            languageOf={preview ? (r) => r.language : (r) => (r.agentId ? agentLanguageById.get(r.agentId) : null)}
            locale={locale}
            t={t}
          />
        );
      case "topAgents":
        return <TopAgents items={preview ? PREVIEW_TOP_AGENTS : leaderboard} t={t} />;
      case "alerts":
        return <AlertsCard alerts={preview ? PREVIEW_ALERTS : alerts} t={t} />;
      default:
        return null;
    }
  };
  const renderItem = (id: string, variant: KpiVariant): ReactNode => (KPI_META[id]?.zone === "widget" ? renderWidget(id, variant) : renderKpiCard(id, variant));

  const presets = DATE_RANGE_PRESET_KEYS.map((p) => ({ key: p.key, label: t(p.i18n, p.fallback) }));
  const languageChipName = language ? localizedLanguageName(language, locale) : "";

  return (
    <>
      <TopBar
        title={t("dashboard.title", "Dashboard")}
        subtitle={t("dashboard.subtitle", "Overview of voice AI operations, campaign outcomes and platform health.")}
        icon={<GeminiSpark size={32} />}
        actions={
          <>
            <DateRangeFilter glass presets={presets} value={dateFilter} onChange={setDateFilter} formatPresetLabel={(days) => presetLabel(days, t)} />
            <GlassSelect
              ariaLabel={t("dashboard.agent.label", "Agent")}
              value={agentId}
              onChange={setAgentId}
              className="w-[210px] max-sm:min-w-0 max-sm:flex-1"
              options={[{ value: "", label: t("dashboard.agent.all", "All Agents") }, ...agents.map((a) => ({ value: a.id, label: a.name }))]}
            />
            <button
              type="button"
              onClick={() => setEditingKpis((v) => !v)}
              aria-expanded={editingKpis}
              aria-haspopup="dialog"
              className={cn(headerPrimaryButtonCls, "max-sm:h-11 max-sm:w-full max-sm:justify-center")}
            >
              {editingKpis ? <Check size={17} strokeWidth={2.6} /> : <Plus size={17} />}{" "}
              {editingKpis ? t("dashboard.doneKpi", "Done") : t("dashboard.addKpi", "Add KPI")}
            </button>
          </>
        }
      />

      <div className={cn("dashboard-page scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3 sm:p-[18px]", editingKpis && "kpi-editing")}>
        {language && (
        <section className="flex shrink-0 flex-wrap items-center gap-3 pb-1">
            <button
              type="button"
              onClick={() => setLanguageFilterOffFor(locale)}
              title={t("dashboard.lang.clear", "Show all languages")}
              className="glass-pill flex h-11 items-center gap-2 rounded-[14px] px-3.5 text-[13.5px] text-ink"
            >
              <LanguagesIcon size={15} className="text-accent-violet-600" />
              {fmt(t("dashboard.lang.filterActive", "Language: {language}"), { language: languageChipName })}
              <X size={14} className="text-ink-muted" />
            </button>
        </section>
        )}

        {layoutReady && (
          <KpiBoard
            layout={layout}
            onChange={saveLayout}
            editing={editingKpis}
            dock={kpiDock}
            onClose={() => setEditingKpis(false)}
            labelOf={kpiLabel}
            describeOf={kpiDescription}
            renderCard={renderItem}
            t={t}
          />
        )}
      </div>
    </>
  );
}
