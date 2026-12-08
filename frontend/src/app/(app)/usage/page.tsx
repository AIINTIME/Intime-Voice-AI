"use client";

import { useMemo, useState } from "react";
import { Activity, CalendarDays, Download, Gauge, Layers, Mic, Network, Sparkles, Volume2, type LucideIcon } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { headerButtonCls } from "@/features/calls/components/calls-glass";
import { GlassSelect } from "@/features/telephony/components/telephony-ui";
import {
  usageMonths, usageSections,
  type UsageKind, type UsageProvider, type UsageSection,
} from "@mock/usage/usage";
import { cn } from "@/lib/utils";

const SECTION_ICON: Record<UsageKind, LucideIcon> = { llm: Sparkles, stt: Mic, tts: Volume2 };

const CARD_TINTS = [
  "from-emerald-100/80 via-white/70 to-white/60",
  "from-violet-100/80 via-white/70 to-white/60",
  "from-sky-100/80 via-white/70 to-white/60",
];

/** 2250000 -> "2.25M", 632500 -> "632.5K", 4180 -> "4,180". */
function compact(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`;
  if (n >= 100_000) return `${+(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString("en-IN");
}
const full = (n: number) => n.toLocaleString("en-IN");

function SummaryCard({ icon: Icon, label, value, unit, foot, tint }: {
  icon: LucideIcon; label: string; value: string; unit: string; foot: string; tint: string;
}) {
  return (
    <div className={cn("glass-card flex items-center gap-4 bg-gradient-to-br p-4 sm:p-5", tint)}>
      <span className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
        <Icon size={22} strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-ink-muted">{label}</p>
        <p className="mt-0.5 flex items-baseline gap-1.5">
          <span className="font-display text-[30px] font-bold leading-none tracking-[-0.03em] text-ink">{value}</span>
          <span className="text-[13px] font-medium text-ink-muted">{unit}</span>
        </p>
        <p className="mt-1.5 truncate text-[11.5px] text-ink-muted">{foot}</p>
      </div>
    </div>
  );
}

function ProviderRow({ p, unitLabel }: { p: UsageProvider; unitLabel: string }) {
  const pct = Math.min(100, Math.round((p.used / p.allocation) * 100));
  const remaining = Math.max(0, p.allocation - p.used);
  const hot = pct >= 80;
  return (
    <div className="grid grid-cols-1 items-center gap-x-8 gap-y-4 rounded-2xl border border-white bg-white/80 px-4 py-4 shadow sm:px-5-[0_4px_16px_rgba(41,123,85,0.06)] lg:grid-cols-[minmax(200px,260px)_1fr_auto]">
      <div className="flex items-center gap-3.5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white bg-white shadow-[0_4px_12px_rgba(41,123,85,0.1)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={encodeURI(p.logo)} alt={`${p.name} logo`} width={28} height={28} className="h-7 w-7 object-contain" loading="lazy" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold text-ink">{p.name}</p>
          <p className="truncate text-[12px] text-ink-muted">{p.detail}</p>
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-2 flex items-center justify-between gap-3 text-[12px] text-ink-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Used <b className="font-semibold text-ink">{full(p.used)}</b>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-300" />
            Remaining <b className="font-semibold text-ink">{full(remaining)}</b>
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-slate-200/80" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} usage`}>
          <div className={cn("h-full rounded-full bg-gradient-to-r transition-[width] duration-500 ease-soft", hot ? "from-[#f59e0b] to-[#fbc56a]" : "from-[#2fa874] to-[#5fd0a0]")} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="text-left lg:min-w-[150px] lg:text-right">
        <p className="text-[12px] text-ink-muted">Monthly allocation</p>
        <p className="mt-0.5 text-[15px] font-semibold text-ink">
          {full(p.allocation)} <span className="text-[12px] font-medium text-ink-muted">{unitLabel}</span>
        </p>
        <p className={cn("text-[11.5px] font-semibold", hot ? "text-orange-600" : "text-emerald-700")}>{pct}% used</p>
      </div>
    </div>
  );
}

export default function UsagePage() {
  const [kind, setKind] = useState<UsageKind>("llm");
  const [month, setMonth] = useState<string>(usageMonths[usageMonths.length - 1]);

  const section: UsageSection = usageSections.find((s) => s.kind === kind) ?? usageSections[0];
  const SectionIcon = SECTION_ICON[kind];

  const totals = useMemo(() => {
    const used = section.providers.reduce((a, p) => a + p.used, 0);
    const allocated = section.providers.reduce((a, p) => a + p.allocation, 0);
    const top = [...section.providers].sort((a, b) => b.used - a.used)[0];
    return { used, allocated, remaining: Math.max(0, allocated - used), pct: Math.round((used / allocated) * 100), top };
  }, [section]);

  const unit = section.unitLabel;

  return (
    <>
      <TopBar
        title="Usage"
        subtitle="Track monthly LLM tokens and STT and TTS minutes this month."
        icon={<Gauge size={22} strokeWidth={2} />}
        actions={
          <>
            <button type="button" className={headerButtonCls}>
              <Download size={16} /> Export
            </button>
          </>
        }
      />

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3 sm:p-[18px]">
        <div className="flex flex-col gap-4 sm:gap-5">
          {/* Service switch */}
          <div className="w-full">
            <div role="tablist" aria-label="Service" className="grid w-full grid-cols-3 gap-2 sm:gap-3">
              {usageSections.map((s) => {
                const Icon = SECTION_ICON[s.kind];
                const on = s.kind === kind;
                return (
                  <button
                    key={s.kind}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setKind(s.kind)}
                    className={cn(
                      "flex h-12 items-center justify-center gap-2 rounded-2xl border px-2 text-[14px] sm:gap-2.5 sm:px-4 font-semibold transition-all duration-200 ease-soft",
                      on
                        ? "border-white/35 bg-gradient-accent text-white shadow-[0_10px_22px_rgba(41,123,85,0.34),inset_0_1px_0_rgba(255,255,255,0.4)] [text-shadow:0_1px_1px_rgba(19,43,32,0.25)]"
                        : "border-white bg-white/70 text-ink shadow-[0_4px_12px_rgba(41,123,85,0.07)] hover:-translate-y-px hover:bg-white"
                    )}
                  >
                    <Icon size={16} /> {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Three cards */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-label={`${section.label} summary`}>
            <SummaryCard icon={Layers} tint={CARD_TINTS[0]} label="Monthly allocation" value={compact(totals.allocated)} unit={unit} foot={`Total ${section.unit} across ${section.label} providers`} />
            <SummaryCard icon={Activity} tint={CARD_TINTS[1]} label="Used this month" value={compact(totals.used)} unit={unit} foot={`${totals.pct}% of allocation · sample usage`} />
            <SummaryCard icon={Network} tint={CARD_TINTS[2]} label={`Available ${section.unit}`} value={compact(totals.remaining)} unit={unit} foot={`Top consumer: ${totals.top.name}`} />
          </section>

          {/* Provider list */}
          <section className="glass-card flex h-[520px] flex-col p-4 max-sm:h-auto sm:p-5" aria-label={`${section.label} providers`}>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/60 pb-4">
              <div className="flex items-center gap-3.5">
                <span className="glass-tile flex h-11 w-11 items-center justify-center rounded-2xl">
                  <SectionIcon size={20} strokeWidth={1.9} />
                </span>
                <div>
                  <h2 className="flex items-center gap-2 font-display text-[17px] font-bold text-ink">
                    {section.label} providers
                    <span className="rounded-full bg-slate-200/70 px-2 py-px text-[11px] font-semibold text-ink-muted">{section.providers.length}</span>
                  </h2>
                  <p className="text-[12.5px] text-ink-muted">{section.blurb}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <CalendarDays size={15} className="text-ink-muted" />
                <GlassSelect ariaLabel="Month" value={month} onChange={setMonth} className="w-[150px]" options={usageMonths.map((m) => ({ value: m, label: m }))} />
              </div>
            </div>

            <div className="scrollbar-thin -mr-2 mt-4 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-1 pr-2 max-sm:overflow-visible">
              {section.providers.map((p) => (
                <ProviderRow key={p.id} p={p} unitLabel={unit} />
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
