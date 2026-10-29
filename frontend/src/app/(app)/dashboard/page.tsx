"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown, ArrowRight, ArrowUp, Building2, ChartLine, ChevronDown, Ellipsis, Filter, MessageSquareText, Plus,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { headerButtonCls, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { CountUp } from "@/features/dashboard/components/count-up";
import { DashIcon } from "@/features/dashboard/components/dash-icon";
import { GeminiSpark } from "@/features/dashboard/components/gemini-spark";
import { Sparkline } from "@/features/dashboard/components/sparkline";
import { smoothPath, type Point } from "@/features/dashboard/lib/smooth-path";
import {
  alerts, callsOutcomes, campaignFunnel, kpis, languageDistribution, pageMeta, rankColors,
  recentConversations, topAgentMetrics, topAgents, workspace, type AgentMetric, type Kpi,
} from "@/features/dashboard/data/dashboard";
import "@/features/dashboard/dashboard.css";

function KpiCard({ kpi }: { kpi: Kpi }) {
  const Arrow = kpi.delta.dir === "up" ? ArrowUp : ArrowDown;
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
        <span className={`delta-pill ${kpi.delta.good ? "good" : "bad"}`}>
          <Arrow size={12} strokeWidth={2.8} />
          {kpi.delta.pct}
        </span>
        <span>vs. yesterday</span>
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

function CallsChart() {
  const { labels, series, yMax, yTicks } = callsOutcomes;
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
                {t === 0 ? "0" : `${t}K`}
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
                <b>{s.values[hover].toFixed(1)}K</b>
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

function TopAgents() {
  const [metric, setMetric] = useState<AgentMetric["key"]>(topAgentMetrics[0].key);
  const ranked = [...topAgents].sort((a, b) => b.values[metric] - a.values[metric]);
  const max = Math.max(...ranked.map((a) => a.values[metric]));

  return (
    <div className="card card-pad lift">
      <div className="card-head">
        <h2 className="card-title">Top Agent Performance</h2>
        <select className="select select-sm" value={metric} onChange={(e) => setMetric(e.target.value as AgentMetric["key"])} aria-label="Metric">
          {topAgentMetrics.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <ol className="rank-list">
        {ranked.map((a, i) => (
          <li key={a.name}>
            <span className={`rank-num${i === 0 ? " first" : ""}`}>{i + 1}</span>
            <span className="rank-name">{a.name}</span>
            <strong className="rank-val">{a.values[metric].toFixed(1)}%</strong>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{
                  width: `${(a.values[metric] / max) * 100}%`,
                  background: `linear-gradient(90deg, ${rankColors[i]}, ${rankColors[i]}b0)`,
                  boxShadow: `0 2px 8px ${rankColors[i]}66`,
                  animationDelay: `${0.2 + i * 0.08}s`,
                }}
              />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function DashboardPage() {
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
        <section className="kpi-grid rise">
          {kpis.map((k) => (
            <KpiCard key={k.key} kpi={k} />
          ))}
        </section>

        <section className="grid-3 rise">
          <div className="card card-pad span-chart lift">
            <CardHead icon={<ChartLine size={20} />} title="Calls & Outcomes" sub="Volume and conversion trends over the last 7 days">
              <RangeChip label={callsOutcomes.range} />
            </CardHead>
            <CallsChart />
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
                  {recentConversations.map((c) => (
                    <tr key={c.id}>
                      <td data-label="Contact">
                        <div className="contact">
                          <span className="contact-avatar">{c.initials}</span>
                          <div className="stack">
                            <strong>{c.name}</strong>
                            <small>{c.phone}</small>
                          </div>
                        </div>
                      </td>
                      <td data-label="Agent">{c.agent}</td>
                      <td data-label="Language">{c.language}</td>
                      <td data-label="Duration">{c.duration}</td>
                      <td data-label="Outcome">
                        <span className={`badge tone-${c.outcome.tone}`}>{c.outcome.label}</span>
                      </td>
                      <td data-label="Status">
                        <span className={`badge tone-${c.status.tone}${c.status.label === "Live" ? " is-live" : ""}`}>{c.status.label}</span>
                      </td>
                      <td className="cell-actions">
                        <button type="button" className="icon-btn sm" aria-label={`More actions for ${c.name}`}>
                          <Ellipsis size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <TopAgents />

          <div className="card card-pad lift alerts-card">
            <CardHead title="Alerts & Exceptions" sub="Operational issues requiring attention.">
              <button type="button" className="btn btn-sm btn-xs">
                View all
              </button>
            </CardHead>
            <ul className="alert-list">
              {alerts.map((a) => (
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
          </div>
        </section>
      </div>
    </>
  );
}
