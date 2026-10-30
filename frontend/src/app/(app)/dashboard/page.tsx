"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown, ArrowRight, ArrowUp, Building2, ChartLine, ChevronDown, Ellipsis, Filter, Languages as LanguagesIcon, MessageSquareText, Plus,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { headerButtonCls, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { CountUp } from "@/features/dashboard/components/count-up";
import { DashIcon } from "@/features/dashboard/components/dash-icon";
import { GeminiSpark } from "@/features/dashboard/components/gemini-spark";
import { Sparkline } from "@/features/dashboard/components/sparkline";
import { smoothPath, type Point } from "@/features/dashboard/lib/smooth-path";
import {
  getDailyTrend,
  getAgentLeaderboard,
  getFailedCallRateAlert,
  type DailyTrendPoint,
  type AgentLeaderboardItem,
  type FailedCallRateAlertItem,
} from "@/features/dashboard/api/dashboard";
import { getAgentLanguages } from "@/features/agent-studio/api/agents";
import { listCalls, type CallRecord } from "@/features/calls/api/calls";
import { DateRangeFilter, dateFilterToParams, type DateFilterValue } from "@/components/ui/date-range-filter";
import { GlassSelect } from "@/features/telephony/components/telephony-ui";
import {
  alerts, callsOutcomes, campaignFunnel, kpis, languageDistribution, pageMeta, rankColors,
  workspace, type CallsOutcomes, type Kpi,
} from "@/features/dashboard/data/dashboard";
import "@/features/dashboard/dashboard.css";

const RECENT_CALLS_POLL_MS = 30_000;
const TOP_AGENT_METRICS: { key: "qualified" | "connect"; label: string }[] = [
  { key: "qualified", label: "Qualified Leads" },
  { key: "connect", label: "Connect Rate" },
];
// "Appointments" deliberately excluded from this selector — confirmed in the Dashboard KPI audit
// that no appointment concept exists anywhere in this schema, unlike qualified/connect which are
// both real, computed by GET /api/dashboard/agent-leaderboard.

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

const DATE_RANGE_PRESETS: { key: number | null; label: string }[] = [
  { key: 1, label: "Today" },
  { key: 7, label: "Last 7 days" },
  { key: 30, label: "Last 30 days" },
  { key: null, label: "All Time" },
];

function fmtDashboardRangeLabel(days: number | null): string {
  const preset = DATE_RANGE_PRESETS.find((p) => p.key === days);
  return preset ? preset.label : "Custom Range";
}

/** Converts the shared DateRangeFilter value into GET /api/dashboard/daily-trend's own param
 *  shape (days | start/end — not the sinceDays shape dateFilterToParams produces, since a daily
 *  chart needs an actual bucketed window, not just "since N days ago"). */
function dateFilterToTrendParams(filter: DateFilterValue): { days?: number; startDate?: string; endDate?: string } {
  if (filter.mode === "custom") return { startDate: filter.start, endDate: filter.end };
  if (filter.days === null) {
    // "All Time" — there's no literal infinite daily-chart mode; the backend itself caps the
    // actual bucketed window at 90 days, so this just needs to be "wide enough" to hit that cap.
    const today = new Date().toISOString().slice(0, 10);
    return { startDate: "2000-01-01", endDate: today };
  }
  // Always fetch at least 7 trailing days so the chart/sparklines have real shape even when
  // "Today" is selected — the headline KPI numbers still only use the most recent day in that
  // case (see buildRealKpiOverrides' "today" mode), this only widens what the chart/sparkline see.
  return { days: Math.max(filter.days, 7) };
}

// Below this line: real-data wiring for the 3 KPIs/chart lines backed by the actual database
// (Calls Today, Connected Calls, Qualified Leads) — see GET /api/dashboard/daily-trend
// (backend/app/routers/dashboard.py). Appointments/Revenue/Conversion Rate and the Campaign
// Funnel/Language Distribution widgets stay on the mock data above: those concepts don't exist
// anywhere in the real schema yet (no appointment/billing/detected-language field, no real
// Campaign model) — see the dashboard KPI audit this change is based on. Flip them over once
// those features are real, the same way this pass did for the three that already are.

const REAL_KPI_KEYS = ["calls", "connected", "qualified"] as const;
type RealKpiKey = (typeof REAL_KPI_KEYS)[number];

function formatCount(n: number): string {
  return n.toLocaleString("en-IN");
}

function formatAxisTick(n: number, scaleToK: boolean): string {
  if (n === 0) return "0";
  if (scaleToK) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K`;
  return formatCount(n);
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

function buildRealCallsOutcomes(trend: DailyTrendPoint[], rangeLabel: string): CallsOutcomes {
  // CallsChart's own coordinate math divides by (labels.length - 1) — a single real day (e.g. a
  // 1-day custom range) would divide by zero, so pad to at least 2 points with a zero-value lead-in
  // rather than touching that math in several places.
  if (trend.length === 1) {
    const only = trend[0];
    const dayBefore = new Date(`${only.date}T00:00:00`);
    dayBefore.setDate(dayBefore.getDate() - 1);
    trend = [{ date: dayBefore.toISOString().slice(0, 10), totalCalls: 0, connectedCalls: 0, qualifiedLeads: 0 }, only];
  }
  const labels = trend.map((p) => {
    const d = new Date(`${p.date}T00:00:00`);
    return {
      day: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      weekday: d.toLocaleDateString("en-US", { weekday: "short" }),
    };
  });
  const series = [
    { key: "total", label: "Total Calls", color: "#2563eb", values: trend.map((p) => p.totalCalls) },
    { key: "connected", label: "Connected Calls", color: "#16a34a", values: trend.map((p) => p.connectedCalls) },
    { key: "qualified", label: "Qualified Leads", color: "#8b5cf6", values: trend.map((p) => p.qualifiedLeads) },
  ];
  const maxVal = Math.max(1, ...series.flatMap((s) => s.values));
  const step = maxVal > 1000 ? 500 : maxVal > 100 ? 100 : maxVal > 10 ? 10 : 1;
  const yMax = Math.max(step, Math.ceil(maxVal / step) * step);
  const yTicks = [0, yMax / 4, yMax / 2, (yMax * 3) / 4, yMax].map((v) => Math.round(v));
  return { range: rangeLabel, labels, series, yMax, yTicks };
}

function KpiCard({ kpi }: { kpi: Kpi }) {
  const Arrow = kpi.delta.dir === "up" ? ArrowUp : ArrowDown;
  const hasComparison = kpi.delta.pct !== "—";
  return (
    <div className="card kpi lift">
      <div className="kpi-label">
        <span className="kpi-icon" style={{ color: kpi.color, background: `${kpi.color}1f` }}>
          <DashIcon name={kpi.icon} size={18} />
        </span>
        <span>{kpi.label}</span>
      </div>
      <div className="kpi-value">
        <CountUp value={kpi.value} />
      </div>
      <div className="kpi-delta">
        {hasComparison ? (
          <>
            <span className={`delta-pill ${kpi.delta.good ? "good" : "bad"}`}>
              <Arrow size={12} strokeWidth={2.8} />
              {kpi.delta.pct}
            </span>
            <span>vs. yesterday</span>
          </>
        ) : (
          <span>Selected range total</span>
        )}
      </div>
      <div className="kpi-spark">
        <Sparkline values={kpi.trend} color={kpi.color} />
      </div>
    </div>
  );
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

function RangeChip({ label }: { label: string }) {
  return (
    <span className="select-btn range-chip">
      {label} <ChevronDown size={14} />
    </span>
  );
}

function CallsChart({ data }: { data: CallsOutcomes }) {
  const { labels, series, yMax, yTicks } = data;
  const scaleToK = yMax >= 1000;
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
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="line-chart" role="img" aria-label="Calls and outcomes over the last 7 days">
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`area-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.34" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
              </linearGradient>
            ))}
          </defs>
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke="rgba(110,122,190,0.22)" strokeDasharray={t === 0 ? "0" : "3 5"} />
              <text x={m.l - 10} y={y(t) + 4} textAnchor="end" className="axis-text">
                {formatAxisTick(t, scaleToK)}
              </text>
            </g>
          ))}
          {labels.map((l, i) => (
            <text key={l.day} x={x(i)} y={H - 24} textAnchor="middle" className="axis-text">
              <tspan x={x(i)}>{l.day}</tspan>
              <tspan x={x(i)} dy="14">
                {l.weekday}
              </tspan>
            </text>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="rgba(59,108,245,0.45)" strokeDasharray="3 3" />}
          <g className="series-wipe">
            {visible.map((s) => {
              const pts: Point[] = s.values.map((v, i) => [x(i), y(v)]);
              const line = smoothPath(pts);
              return (
                <g key={s.key}>
                  <path d={`${line} L${x(labels.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#area-${s.key})`} />
                  <path d={line} fill="none" stroke={s.color} strokeWidth="2.6" strokeLinecap="round" />
                  {pts.map(([px, py], i) => (
                    <circle key={i} cx={px} cy={py} r={hover === i ? 6 : 4.5} fill={s.color} stroke="#fff" strokeWidth="2" className="dot" />
                  ))}
                </g>
              );
            })}
          </g>
          {labels.map((l, i) => (
            <rect
              key={l.day}
              x={x(i) - iw / (labels.length - 1) / 2}
              y={m.t}
              width={iw / (labels.length - 1)}
              height={ih}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>

        {hover !== null && (
          <div className="chart-tip" style={{ left: `${Math.min(80, Math.max(20, (x(hover) / W) * 100))}%` }}>
            <strong>
              {labels[hover].day} · {labels[hover].weekday}
            </strong>
            {visible.map((s) => (
              <div key={s.key}>
                <i style={{ background: s.color }} />
                <span>{s.label}</span>
                <b>{formatAxisTick(s.values[hover], scaleToK)}</b>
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

function Funnel() {
  // Decorative taper: width steps down evenly, independent of the (very skewed) real values.
  const n = campaignFunnel.length;
  const W = 200;
  const rowH = 44;
  const gap = 4;
  const H = n * rowH + (n - 1) * gap;
  const widthAt = (i: number) => W * (1 - (i / n) * 0.78);

  return (
    <div className="funnel">
      <svg viewBox={`0 0 ${W} ${H}`} className="funnel-svg" aria-hidden="true">
        <defs>
          {campaignFunnel.map((s, i) => (
            <linearGradient key={s.label} id={`fun-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color2} />
              <stop offset="100%" stopColor={s.color} />
            </linearGradient>
          ))}
          <linearGradient id="fun-sheen" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.38" />
            <stop offset="45%" stopColor="#fff" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.07" />
          </linearGradient>
        </defs>
        {campaignFunnel.map((s, i) => {
          const top = widthAt(i);
          const bottom = widthAt(i + 1);
          const yy = i * (rowH + gap);
          const cx = W / 2;
          const pts = `${cx - top / 2},${yy} ${cx + top / 2},${yy} ${cx + bottom / 2},${yy + rowH} ${cx - bottom / 2},${yy + rowH}`;
          return (
            <g key={s.label} className="funnel-seg" style={{ animationDelay: `${0.25 + i * 0.09}s` }}>
              <polygon fill={`url(#fun-${i})`} points={pts} />
              <polygon fill="url(#fun-sheen)" points={pts} />
            </g>
          );
        })}
      </svg>
      <ul className="funnel-list" style={{ gap: `${gap}px` }}>
        {campaignFunnel.map((s) => (
          <li key={s.label} style={{ height: rowH }}>
            <i style={{ background: s.color, color: s.color }} />
            <div>
              <strong style={{ color: s.color }}>{s.value.toLocaleString("en-IN")}</strong>
              <span>{s.label}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Languages() {
  return (
    <ul className="lang-list">
      {languageDistribution.map((l, i) => (
        <li key={l.language}>
          <span className="lang-name">{l.language}</span>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{
                width: `${l.pct * 2.4}%`,
                background: `linear-gradient(90deg, ${l.color}, ${l.color}cc)`,
                boxShadow: `0 2px 8px ${l.color}66`,
                animationDelay: `${0.2 + i * 0.07}s`,
              }}
            />
          </div>
          <span className="lang-pct">{l.pct}%</span>
        </li>
      ))}
    </ul>
  );
}

function TopAgents({ items }: { items: AgentLeaderboardItem[] }) {
  const [metric, setMetric] = useState<"qualified" | "connect">("qualified");
  const valueOf = (a: AgentLeaderboardItem) => (metric === "qualified" ? a.qualifiedLeads : a.connectRate);
  const ranked = [...items].sort((a, b) => valueOf(b) - valueOf(a));
  const max = Math.max(1, ...ranked.map(valueOf));

  return (
    <div className="card card-pad lift">
      <div className="card-head">
        <h2 className="card-title">Top Agent Performance</h2>
        <select className="select select-sm" value={metric} onChange={(e) => setMetric(e.target.value as "qualified" | "connect")} aria-label="Metric">
          {TOP_AGENT_METRICS.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      {ranked.length === 0 ? (
        <p className="px-1 py-4 text-[13px] text-ink-muted dark:text-ink-dark-muted">No outbound calls yet for the selected filters.</p>
      ) : (
        <ol className="rank-list">
          {ranked.map((a, i) => (
            <li key={a.agentId}>
              <span className={`rank-num${i === 0 ? " first" : ""}`}>{i + 1}</span>
              <span className="rank-name">{a.agentName}</span>
              <strong className="rank-val">{metric === "connect" ? `${valueOf(a).toFixed(1)}%` : valueOf(a)}</strong>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{
                    width: `${(valueOf(a) / max) * 100}%`,
                    background: `linear-gradient(90deg, ${rankColors[i % rankColors.length]}, ${rankColors[i % rankColors.length]}b0)`,
                    boxShadow: `0 2px 8px ${rankColors[i % rankColors.length]}66`,
                    animationDelay: `${0.2 + i * 0.08}s`,
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const [trendData, setTrendData] = useState<DailyTrendPoint[] | null>(null);
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ mode: "preset", days: 1 });
  const [language, setLanguage] = useState<string>("");
  const [languageOptions, setLanguageOptions] = useState<string[]>([]);
  const [leaderboard, setLeaderboard] = useState<AgentLeaderboardItem[]>([]);
  const [recentCalls, setRecentCalls] = useState<CallRecord[] | null>(null);
  const [failedCallAlert, setFailedCallAlert] = useState<FailedCallRateAlertItem | null>(null);

  // Real, distinct Agent.primary_language values — empty until someone sets one in Agent
  // Studio's Basic Settings tab (see basic-settings-tab.tsx). Fetched once; agent languages
  // don't change often enough to warrant re-polling on every filter change.
  useEffect(() => {
    let cancelled = false;
    getAgentLanguages()
      .then((langs) => {
        if (!cancelled) setLanguageOptions(langs);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getDailyTrend({ ...dateFilterToTrendParams(dateFilter), language: language || null })
      .then((res) => {
        if (!cancelled) setTrendData(res.data);
      })
      .catch(() => {
        // Real data failed to load (e.g. offline) — stays on the mock placeholder below rather
        // than showing a broken/empty dashboard.
      });
    return () => {
      cancelled = true;
    };
  }, [dateFilter, language]);

  useEffect(() => {
    let cancelled = false;
    getAgentLeaderboard({ ...dateFilterToParams(dateFilter), language: language || null, limit: 10 })
      .then((res) => {
        if (!cancelled) setLeaderboard(res.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dateFilter, language]);

  // Recent Conversations + the Failed Call Rate alert both reflect live, fast-changing state (a
  // call can finish or a new one can start at any moment) — refreshed on an interval rather than
  // only once on mount, same cadence as the notification bell's own polling.
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      listCalls({ limit: 5, sort: "desc" })
        .then((res) => {
          if (!cancelled) setRecentCalls(res.calls);
        })
        .catch(() => {});
      getFailedCallRateAlert()
        .then((res) => {
          if (!cancelled) setFailedCallAlert(res.alert);
        })
        .catch(() => {});
    };
    load();
    const interval = setInterval(load, RECENT_CALLS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const isTodayFilter = dateFilter.mode === "preset" && dateFilter.days === 1;
  const hasRealData = trendData !== null && trendData.length >= 1;
  const realKpiOverrides = hasRealData ? buildRealKpiOverrides(trendData, isTodayFilter ? "today" : "range") : null;
  const displayKpis = kpis.map((k) => {
    const real = realKpiOverrides?.[k.key as RealKpiKey];
    return real ? { ...k, value: real.value, delta: real.delta, trend: real.trend } : k;
  });
  const rangeLabel = dateFilter.mode === "custom" ? "Custom Range" : fmtDashboardRangeLabel(dateFilter.days);
  const displayCallsOutcomes = hasRealData ? buildRealCallsOutcomes(trendData, rangeLabel) : callsOutcomes;

  return (
    <>
      <TopBar
        title={pageMeta.title}
        subtitle={pageMeta.subtitle}
        icon={<GeminiSpark size={32} />}
        actions={
          <>
            <button type="button" className={headerButtonCls}>
              <Building2 size={16} /> {workspace.name} <ChevronDown size={14} />
            </button>
            <Link href="/calls/campaigns" className={headerPrimaryButtonCls}>
              <Plus size={17} /> Create Campaign
            </Link>
          </>
        }
      />

      <div className="dashboard-page scrollbar-thin min-h-0 flex-1 overflow-y-auto p-[18px]">
        <section className="flex shrink-0 flex-wrap items-center gap-3 pb-1">
          <DateRangeFilter glass presets={DATE_RANGE_PRESETS} value={dateFilter} onChange={setDateFilter} formatPresetLabel={fmtDashboardRangeLabel} />
          <GlassSelect
            ariaLabel="Agent language"
            value={language}
            onChange={setLanguage}
            className="w-[200px]"
            options={[
              { value: "", label: "All Languages" },
              ...languageOptions.map((l) => ({ value: l, label: l })),
            ]}
          />
          {languageOptions.length === 0 && (
            <span className="flex items-center gap-1.5 text-[12px] text-ink-muted dark:text-ink-dark-muted">
              <LanguagesIcon size={13} /> No agent languages configured yet — set one in Agent Studio.
            </span>
          )}
        </section>

        <section className="kpi-grid rise">
          {displayKpis.map((k) => (
            <KpiCard key={k.key} kpi={k} />
          ))}
        </section>

        <section className="grid-3 rise">
          <div className="card card-pad span-chart lift">
            <CardHead icon={<ChartLine size={20} />} title="Calls & Outcomes" sub="Volume and conversion trends over the last 7 days">
              <RangeChip label={displayCallsOutcomes.range} />
            </CardHead>
            <CallsChart data={displayCallsOutcomes} />
          </div>

          <div className="card card-pad lift">
            <CardHead icon={<Filter size={20} />} title="Campaign Funnel" sub="From uploaded contacts to converted customers">
              <RangeChip label="This Week" />
            </CardHead>
            <Funnel />
          </div>

          <div className="card card-pad lift">
            <CardHead title="Language Distribution" sub="Conversations by language (last 7 days)" />
            <Languages />
          </div>
        </section>

        <section className="grid-3 bottom rise">
          <div className="card card-pad span-wide lift">
            <CardHead icon={<MessageSquareText size={20} />} title="Recent Conversations" sub="Latest completed and in-progress interactions">
              <Link href="/calls" className="btn btn-sm">
                View all <ArrowRight size={14} />
              </Link>
            </CardHead>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Contact</th>
                    <th>Agent</th>
                    <th>Language</th>
                    <th>Duration</th>
                    <th>Outcome</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {recentCalls === null ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-ink-muted dark:text-ink-dark-muted">
                        Loading…
                      </td>
                    </tr>
                  ) : recentCalls.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-ink-muted dark:text-ink-dark-muted">
                        No calls yet.
                      </td>
                    </tr>
                  ) : (
                    recentCalls.map((c) => {
                      const name = c.contactName ?? "Unknown";
                      const initials = name
                        .split(" ")
                        .map((p) => p[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      const statusLabel = c.isLive ? "Live" : c.disposition === "in_progress" ? "Pending" : "Completed";
                      return (
                        <tr key={c.id}>
                          <td data-label="Contact">
                            <div className="contact">
                              <span className="contact-avatar">{initials}</span>
                              <div className="stack">
                                <strong>{name}</strong>
                                <small>{c.contactPhone ?? "—"}</small>
                              </div>
                            </div>
                          </td>
                          <td data-label="Agent">{c.agentName ?? "—"}</td>
                          {/* No per-call language field exists anywhere in this schema — never
                              fabricated, shown honestly as unknown rather than a guessed value. */}
                          <td data-label="Language">—</td>
                          <td data-label="Duration">{fmtCallDuration(c.durationSec)}</td>
                          <td data-label="Outcome">
                            <span className={`badge tone-${outcomeTone(c.disposition)}`}>{c.disposition}</span>
                          </td>
                          <td data-label="Status">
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

          <TopAgents items={leaderboard} />

          <div className="card card-pad lift alerts-card">
            <CardHead title="Alerts & Exceptions" sub="Operational issues requiring attention.">
              <button type="button" className="btn btn-sm btn-xs">
                View all
              </button>
            </CardHead>
            <ul className="alert-list">
              {failedCallAlert && (
                <li key="real-failed-call-rate">
                  <span className={`alert-icon tone-${failedCallAlert.severity === "High" ? "red" : "orange"}${failedCallAlert.severity === "High" ? " is-high" : ""}`}>
                    <DashIcon name="TriangleAlert" size={16} />
                  </span>
                  <div className="alert-body">
                    <strong>{failedCallAlert.title}</strong>
                    <small>{failedCallAlert.detail}</small>
                  </div>
                  <div className="alert-meta">
                    <small>Live</small>
                    <span className={`badge tone-${failedCallAlert.severity === "High" ? "red" : "orange"}`}>{failedCallAlert.severity}</span>
                  </div>
                </li>
              )}
              {/* id 2 ("High failed call rate") is dropped from the mock set — it's now the real
                  item above. The other three (latency spike, TTS fallback rate, simulation
                  score) stay illustrative: confirmed in the Dashboard KPI audit that none of
                  those have real tracking/concepts behind them yet. */}
              {alerts
                .filter((a) => a.id !== 2)
                .map((a) => (
                  <li key={a.id}>
                    <span className={`alert-icon tone-${a.tone}${a.severity === "High" ? " is-high" : ""}`}>
                      <DashIcon name={a.icon} size={16} />
                    </span>
                    <div className="alert-body">
                      <strong>{a.title}</strong>
                      <small>{a.detail}</small>
                    </div>
                    <div className="alert-meta">
                      <small>{a.time}</small>
                      <span className={`badge tone-${a.tone}`}>{a.severity}</span>
                    </div>
                  </li>
                ))}
            </ul>
            <p className="px-1 pt-2 text-[11px] italic text-ink-muted dark:text-ink-dark-muted">
              {failedCallAlert ? "Failed Call Rate above is live. " : ""}Other alerts below are illustrative examples, not yet wired to real data.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
