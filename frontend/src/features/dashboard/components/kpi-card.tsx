"use client";

import type { CSSProperties, ReactNode } from "react";
import { ArrowDown, ArrowUp, Bot, Trophy } from "lucide-react";
import type { Kpi } from "@mock/dashboard/dashboard";
import { CountUp } from "@/features/dashboard/components/count-up";
import { DashIcon } from "@/features/dashboard/components/dash-icon";
import type { KpiDesign } from "@/features/dashboard/lib/kpi-catalog";

/** A KPI ready to draw. The optional fields cover the cards that are not a plain time series. */
export type KpiView = Kpi & {
  /** Which of the card designs to draw. */
  design?: KpiDesign;
  /** Replaces the "vs. yesterday" line, e.g. "3 in total". */
  caption?: string;
  /** Kept for the data side: snapshot KPIs have no history. (Every design draws its own pattern; none draws the old wave.) */
  noSpark?: boolean;
  /** The value is a name, not a number: no count-up, smaller type, ellipsis. */
  textValue?: boolean;
  /** Pills for the Languages Used card. */
  chips?: string[];
  loading?: boolean;
};

// ---- small helpers ------------------------------------------------------------------------------

const numberOf = (v: string): number => parseFloat(v.replace(/,/g, "").replace(/[^0-9.]/g, "")) || 0;
const percentOf = (v: string): number => Math.max(0, Math.min(100, numberOf(v)));
const countOf = (v: string): number => Math.max(0, Math.floor(numberOf(v)));

/** Linear resample of a series to n points (a flat or single-point series stays flat). */
function resample(values: number[], n: number): number[] {
  const src = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  return Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * (src.length - 1);
    const a = Math.floor(t);
    const b = Math.min(src.length - 1, a + 1);
    return src[a] + (src[b] - src[a]) * (t - a);
  });
}

/** 0..1 levels of a series, relative to its own peak. All zeros stay zero. */
function levels(values: number[], n: number): number[] {
  const r = resample(values, n);
  const max = Math.max(...r);
  return r.map((x) => (max > 0 ? x / max : 0));
}

function initialsOf(name: string): string {
  const letters = name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .filter((ch) => /\p{L}/u.test(ch))
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return letters || "?";
}

// ---- the patterns -------------------------------------------------------------------------------

/** Calls: a matrix of dots, one column per day. */
function DotMatrix({ values, color }: { values: number[]; color: string }) {
  const cols = levels(values, 7);
  return (
    <div className="kpi-dotmatrix" aria-hidden="true">
      {cols.map((l, c) => {
        const lit = l > 0 ? Math.max(1, Math.round(l * 5)) : 0;
        return (
          <div key={c}>
            {[4, 3, 2, 1, 0].map((r) => (
              <i key={r} style={r < lit ? { background: color, boxShadow: `0 0 0 2px ${color}22` } : undefined} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** Connected: solid rounded columns, today in full colour. */
function MiniBars({ values, color }: { values: number[]; color: string }) {
  const bars = levels(values, 8);
  return (
    <div className="kpi-bars" aria-hidden="true">
      {bars.map((l, i) => (
        <i key={i} style={{ height: `${12 + l * 88}%`, background: i === bars.length - 1 ? color : `${color}55` }} />
      ))}
    </div>
  );
}

/** Qualified Leads: thin vertical lines, like an equaliser. */
function Ticks({ values }: { values: number[] }) {
  const ticks = levels(values, 26);
  return (
    <div className="kpi-ticks" aria-hidden="true">
      {ticks.map((l, i) => (
        <i key={i} style={{ height: `${14 + l * 86}%`, opacity: 0.35 + (i / ticks.length) * 0.65 }} />
      ))}
    </div>
  );
}

/** Revenue: an angular staircase, not a curve. */
function Steps({ values }: { values: number[] }) {
  const lv = levels(values, 6);
  const W = 120;
  const H = 54;
  const step = W / lv.length;
  const y = (l: number) => H - (10 + l * 36);
  let d = `M0 ${H} V${y(lv[0])}`;
  lv.forEach((l, i) => {
    d += ` H${(i + 1) * step}`;
    if (i < lv.length - 1) d += ` V${y(lv[i + 1])}`;
  });
  d += ` V${H} Z`;
  return (
    <svg className="kpi-steps" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.9)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="miter" />
    </svg>
  );
}

/** Connect Rate: a donut with the number in its middle. */
function Ring({ pct, color, children }: { pct: number; color: string; children: ReactNode }) {
  const r = 38;
  const circ = 2 * Math.PI * r;
  return (
    <div className="kpi-ring">
      <svg viewBox="0 0 92 92" aria-hidden="true">
        <circle cx="46" cy="46" r={r} fill="none" stroke={`${color}22`} strokeWidth="9" />
        <circle
          className="kpi-ring-arc" cx="46" cy="46" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={circ} strokeDashoffset={circ * (1 - pct / 100)} transform="rotate(-90 46 46)"
          style={{ "--circ": circ } as CSSProperties}
        />
      </svg>
      <div className="kpi-ring-center">{children}</div>
    </div>
  );
}

/** Qualification Rate: a half-circle gauge. */
function Gauge({ pct, color, children }: { pct: number; color: string; children: ReactNode }) {
  const len = Math.PI * 50;
  const arc = "M10 58 A50 50 0 0 1 110 58";
  return (
    <div className="kpi-gauge">
      <svg viewBox="0 0 120 64" aria-hidden="true">
        <path d={arc} fill="none" stroke={`${color}22`} strokeWidth="10" strokeLinecap="round" />
        <path className="kpi-gauge-arc" d={arc} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - pct / 100)} style={{ "--circ": len } as CSSProperties} />
      </svg>
      <div className="kpi-gauge-center">{children}</div>
    </div>
  );
}

/** Appointments: a row of seven day dots, filled for the days that had any. */
function WeekDots({ values, color }: { values: number[]; color: string }) {
  const days = resample(values, 7);
  const letters = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <div className="kpi-weekdots" aria-hidden="true">
      {days.map((v, i) => (
        <span key={i}>
          <i style={v > 0 ? { background: color } : undefined} />
          <b>{letters[i]}</b>
        </span>
      ))}
    </div>
  );
}

/** Active Agents: a stack of avatars. */
function AvatarStack({ count, color }: { count: number; color: string }) {
  if (count === 0) {
    return (
      <div className="kpi-avatars is-empty" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} />
        ))}
      </div>
    );
  }
  const shown = Math.min(count, 4);
  return (
    <div className="kpi-avatars" aria-hidden="true">
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} style={{ background: `linear-gradient(145deg, ${color}, ${color}bb)`, zIndex: shown - i }}>
          <Bot size={14} strokeWidth={2} />
        </span>
      ))}
      {count > shown && <span className="more">+{count - shown}</span>}
    </div>
  );
}

/** Open Alerts: a heartbeat line, red when something is open and flat green when all is clear. */
function Heartbeat({ active }: { active: boolean }) {
  return (
    <svg className={active ? "kpi-ecg is-active" : "kpi-ecg"} viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true">
      <path
        d={active ? "M0 17 H26 L32 17 L37 4 L43 30 L48 17 H72 L77 17 L81 9 L86 24 L90 17 H120" : "M0 17 H120"}
        fill="none" stroke={active ? "#ef4444" : "#22c55e"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// ---- the card -----------------------------------------------------------------------------------

export function KpiCard({
  kpi,
  label,
  vsYesterday,
  rangeTotal,
  plain = false,
}: {
  kpi: KpiView;
  label: string;
  vsYesterday: string;
  rangeTotal: string;
  /** No count-up animation: used by the drag ghost and the panel previews, which must show the final value at once. */
  plain?: boolean;
}) {
  const Arrow = kpi.delta.dir === "up" ? ArrowUp : ArrowDown;
  const hasComparison = kpi.delta.pct !== "—";
  const loading = kpi.loading ?? false;
  const design: KpiDesign = kpi.design ?? "classic";

  const labelRow = (
    <div className="kpi-label">
      <span className="kpi-icon" style={{ color: kpi.color, background: `${kpi.color}1f` }}>
        <DashIcon name={kpi.icon} size={18} />
      </span>
      <span>{label}</span>
    </div>
  );
  const valueNode = loading ? <span className="skel skel-value" aria-label="Loading" /> : kpi.textValue || plain ? kpi.value : <CountUp value={kpi.value} />;
  const foot = loading ? (
    <span className="skel skel-line" />
  ) : kpi.caption ? (
    <span>{kpi.caption}</span>
  ) : hasComparison ? (
    <>
      <span className={`delta-pill ${kpi.delta.good ? "good" : "bad"}`}>
        <Arrow size={12} strokeWidth={2.8} />
        {kpi.delta.pct}
      </span>
      <span>{vsYesterday}</span>
    </>
  ) : (
    <span>{rangeTotal}</span>
  );
  const valueRow = (
    <div className={kpi.textValue ? "kpi-value is-text" : "kpi-value"} title={kpi.textValue ? kpi.value : undefined}>
      {valueNode}
    </div>
  );
  const footRow = <div className="kpi-delta">{foot}</div>;
  const pct = percentOf(kpi.value);
  const count = countOf(kpi.value);
  const style = { "--kc": kpi.color } as CSSProperties;

  // While data is on its way every design shows the same plain skeleton, so the page does not jump around.
  if (loading) {
    return (
      <div className={`card kpi lift kpi--${design}`} style={style}>
        {labelRow}
        {valueRow}
        {footRow}
        <div className="kpi-spark">
          <span className="skel skel-spark" />
        </div>
      </div>
    );
  }

  let body: ReactNode;
  switch (design) {
    case "bars":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <MiniBars values={kpi.trend} color={kpi.color} />
          </div>
        </>
      );
      break;
    case "ring":
      body = (
        <>
          {labelRow}
          <div className="kpi-center">
            <Ring pct={pct} color={kpi.color}>
              <span className="kpi-ring-val">{plain ? kpi.value : <CountUp value={kpi.value} />}</span>
            </Ring>
          </div>
          {footRow}
        </>
      );
      break;
    case "dark":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <Ticks values={kpi.trend} />
          </div>
        </>
      );
      break;
    case "gauge":
      body = (
        <>
          {labelRow}
          <div className="kpi-center">
            <Gauge pct={pct} color={kpi.color}>
              <span className="kpi-gauge-val">{plain ? kpi.value : <CountUp value={kpi.value} />}</span>
            </Gauge>
          </div>
          {footRow}
        </>
      );
      break;
    case "calendar":
      body = (
        <>
          {labelRow}
          <div className="kpi-cal-row">
            <div className="kpi-cal" style={{ borderColor: `${kpi.color}55` }}>
              <div className="kpi-cal-top" style={{ background: kpi.color }}>
                <i />
                <i />
              </div>
              <div className="kpi-cal-num">{valueNode}</div>
            </div>
            <div className="kpi-cal-side">{foot}</div>
          </div>
          <div className="kpi-visual">
            <WeekDots values={kpi.trend} color={kpi.color} />
          </div>
        </>
      );
      break;
    case "solid":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual is-flush">
            <Steps values={kpi.trend} />
          </div>
        </>
      );
      break;
    case "progress":
      body = (
        <>
          {labelRow}
          {valueRow}
          <div className="kpi-pad">
            <div className="kpi-meter" aria-hidden="true">
              <span style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${kpi.color}aa, ${kpi.color})` }} />
              {[25, 50, 75].map((t) => (
                <i key={t} style={{ left: `${t}%` }} />
              ))}
            </div>
            <div className="kpi-meter-scale" aria-hidden="true">
              <span>0</span>
              <span>50</span>
              <span>100</span>
            </div>
          </div>
          {footRow}
        </>
      );
      break;
    case "avatars":
      body = (
        <>
          {labelRow}
          <div className="kpi-split-row">
            {valueRow}
            <AvatarStack count={count} color={kpi.color} />
          </div>
          {footRow}
        </>
      );
      break;
    case "alert":
      body = (
        <>
          <div className="kpi-alert-top">
            {labelRow}
            <span className={count > 0 ? "kpi-pulse is-on" : "kpi-pulse"} aria-hidden="true" />
          </div>
          {valueRow}
          <div className="kpi-pad">
            <span className={count > 0 ? "kpi-alert-pill" : "kpi-alert-pill is-clear"}>{kpi.caption ?? ""}</span>
          </div>
          <div className="kpi-visual">
            <Heartbeat active={count > 0} />
          </div>
        </>
      );
      break;
    case "chips":
      body = (
        <>
          {labelRow}
          {valueRow}
          <div className="kpi-pad">
            <div className="kpi-chips-row" aria-hidden={!kpi.chips?.length}>
              {kpi.chips && kpi.chips.length > 0 ? (
                <>
                  {kpi.chips.slice(0, 4).map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                  {kpi.chips.length > 4 && <span className="more">+{kpi.chips.length - 4}</span>}
                </>
              ) : (
                [0, 1, 2].map((i) => <span key={i} className="ghost" />)
              )}
            </div>
          </div>
          {footRow}
        </>
      );
      break;
    case "spotlight":
      body = (
        <>
          {labelRow}
          <div className="kpi-spot">
            <span className="kpi-spot-avatar" style={kpi.value === "—" ? undefined : { background: `linear-gradient(145deg, ${kpi.color}, ${kpi.color}aa)` }}>
              {initialsOf(kpi.value)}
              <b>
                <Trophy size={11} strokeWidth={2.4} />
              </b>
            </span>
            <div className="kpi-spot-text">{valueRow}</div>
          </div>
          {footRow}
        </>
      );
      break;
    default:
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <DotMatrix values={kpi.trend} color={kpi.color} />
          </div>
        </>
      );
  }

  return (
    <div className={`card kpi lift kpi--${design}`} style={style}>
      {body}
    </div>
  );
}
