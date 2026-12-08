"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Flame, PhoneIncoming, Sparkles, Target, TrendingUp } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { PageLoader } from "@/components/ui/loader";
import { StatusPill } from "@/components/ui/status-pill";
import { StatCard } from "@/features/calls/components/calls-glass";
import Link from "next/link";
import { GlassSelect, extractErrorDetail, glassButtonCls, primaryButtonCls } from "@/features/telephony/components/telephony-ui";
import {
  leadTemperatureHelp,
  leadTemperatureLabel,
  leadTemperatureTone,
  listCampaignResults,
  saveLeadRubric,
  scoreCampaignLeads,
  updateCallLead,
  type CampaignResults,
  type LeadRow,
  type LeadTemperature,
  type TimeBucket,
} from "@/features/calls/api/campaign-results";
import { campaignStatusLabel, campaignStatusTone, type CampaignStatus } from "@/features/calls/api/campaigns";
import { fmtDateTime, fmtDuration } from "@mock/calls/calls";
import { useT } from "@/lib/i18n/language-provider";
import { EditOnly, ReadOnlyScope, useAccess } from "@/lib/auth/use-access";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TEMPS: LeadTemperature[] = ["hot", "warm", "cold"];
const barTone: Record<string, string> = { hot: "bg-[#ef4444]", warm: "bg-[#f59e0b]", cold: "bg-[#3ec87f]" };

function hourLabel(h: number) {
  const suffix = h >= 12 ? "pm" : "am";
  return `${h % 12 === 0 ? 12 : h % 12}${suffix}`;
}

/** Ranks only campaigns with enough answered calls to compare fairly. */
function bestCampaignId(items: CampaignResults[]): string | null {
  const ranked = items.filter((i) => i.enoughData).sort((a, b) => b.hotRatePct - a.hotRatePct || b.warmOrHotRatePct - a.warmOrHotRatePct);
  return ranked[0] && ranked[0].hotRatePct > 0 ? ranked[0].campaignId : null;
}

function Funnel({ r }: { r: CampaignResults }) {
  const max = Math.max(1, ...r.funnel.map((s) => s.count));
  return (
    <div className="space-y-2">
      {r.funnel.map((s) => (
        <div key={s.key} className="grid grid-cols-[96px_1fr_76px] items-center gap-2 text-[12.5px] sm:grid-cols-[130px_1fr_90px] sm:gap-3">
          <span className="text-ink-muted">{s.label}</span>
          <div className="h-5 overflow-hidden rounded-full bg-ink/[0.06]">
            <div className="h-full rounded-full bg-accent-violet-500" style={{ width: `${Math.max(s.count ? 2 : 0, (s.count / max) * 100)}%` }} />
          </div>
          <span className="text-right font-medium tabular-nums text-ink">
            {s.count}
            {s.pctOfPrevious !== null && <span className="ml-1 text-[11px] font-normal text-ink-muted">({s.pctOfPrevious}%)</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

function TemperatureSplit({ r }: { r: CampaignResults }) {
  const total = r.hot + r.warm + r.cold;
  if (!total) return <p className="text-[12.5px] text-ink-muted">No answered call has been rated yet.</p>;
  return (
    <div>
      <div className="flex h-6 overflow-hidden rounded-full">
        {TEMPS.map((k) => {
          const n = r[k];
          return n ? <div key={k} className={barTone[k]} style={{ width: `${(n / total) * 100}%` }} title={`${leadTemperatureLabel[k]}: ${n}`} /> : null;
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-[12.5px]">
        {TEMPS.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5 text-ink" title={leadTemperatureHelp[k]}>
            <span className={cn("h-2.5 w-2.5 rounded-full", barTone[k])} />
            {leadTemperatureLabel[k]} <b className="tabular-nums">{r[k]}</b> <span className="text-ink-muted">({Math.round((r[k] / total) * 100)}%)</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Buckets({ data, label }: { data: TimeBucket[]; label: (b: number) => string }) {
  if (!data.length) return <p className="text-[12.5px] text-ink-muted">No calls yet.</p>;
  const max = Math.max(1, ...data.map((d) => d.dialed));
  const best = data.filter((d) => d.dialed >= 3).sort((a, b) => b.answerRatePct - a.answerRatePct)[0];
  return (
    <div>
      <div className="max-sm:overflow-x-auto max-sm:pb-1">
      <div className="flex h-28 items-end gap-1.5 max-sm:min-w-[var(--bucket-w)]" style={{ "--bucket-w": `${data.length * 34}px` } as React.CSSProperties}>
        {data.map((d) => (
          <div key={d.bucket} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${label(d.bucket)}: ${d.dialed} calls, ${d.answered} answered (${d.answerRatePct}%), ${d.hot} hot`}>
            <div className="flex w-full flex-col justify-end overflow-hidden rounded-t-md bg-ink/[0.06]" style={{ height: `${(d.dialed / max) * 100}%`, minHeight: 4 }}>
              <div className="bg-accent-violet-500" style={{ height: `${d.dialed ? (d.answered / d.dialed) * 100 : 0}%` }} />
            </div>
            <span className="text-[10.5px] text-ink-muted max-sm:text-[12px]">{label(d.bucket)}</span>
          </div>
        ))}
      </div>
      </div>
      <p className="mt-2 text-[12px] text-ink-muted">
        Grey = calls placed, purple = answered.{best ? ` Best answer rate: ${label(best.bucket)} (${best.answerRatePct}%, ${best.dialed} calls).` : " Too few calls to name a best time yet."}
      </p>
    </div>
  );
}

export default function CampaignResultsPage() {
  const t = useT();
  const canEditResults = useAccess().canEdit("campaign_results.main");
  const [items, setItems] = useState<CampaignResults[] | null>(null);
  const [minAnswered, setMinAnswered] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rubric, setRubric] = useState<{ id: string; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listCampaignResults()
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setMinAnswered(res.minAnsweredForRanking);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(extractErrorDetail(e) ?? t("calls.results.loadFailed", "Couldn't load campaign results."));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const selected = useMemo(() => (items ?? []).find((i) => i.campaignId === selectedId) ?? (items ?? [])[0] ?? null, [items, selectedId]);
  const best = useMemo(() => bestCampaignId(items ?? []), [items]);
  const reload = () => setVersion((v) => v + 1);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      if (done) setNotice(done);
      reload();
    } catch (e) {
      setNotice(extractErrorDetail(e) ?? t("calls.results.actionFailed", "That didn't work."));
    } finally {
      setBusy(false);
    }
  };

  const rate = (row: LeadRow, temperature: LeadTemperature) => run(() => updateCallLead(row.callId, { temperature }));
  const convert = (row: LeadRow, converted: boolean) => run(() => updateCallLead(row.callId, { converted }));

  const scoreNow = (r: CampaignResults) =>
    run(async () => {
      const res = await scoreCampaignLeads(r.campaignId);
      setNotice(`Rated ${res.scored} call${res.scored === 1 ? "" : "s"}${res.failed ? `, ${res.failed} could not be rated` : ""}${res.remaining ? `, ${res.remaining} still waiting. Press the button again.` : "."}`);
    });

  return (
    <>
      <TopBar
        title={t("calls.results.title", "Campaign Results")}
        subtitle={t("calls.results.subtitle", "See how many answered calls turn into hot, warm and cold leads, and which campaign works best.")}
        icon={<TrendingUp size={24} />}
        actions={
          <Link href="/calls/campaigns/results/leads" className={glassButtonCls}>
            {t("calls.results.openLeads", "Leads")}
          </Link>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 max-sm:gap-3 max-sm:p-3">
        {(error || notice) && (
          <p role="alert" className="shrink-0 rounded-[12px] border border-accent-violet-500/25 bg-accent-violet-500/10 px-4 py-3 text-[13px] text-ink">
            {error ?? notice}
          </p>
        )}

        {items === null && !error ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : !items?.length ? (
          <section className="glass-card p-8 text-center text-[13.5px] text-ink-muted">
            {t("calls.results.empty", "No campaign has placed calls yet. Start an Outbound Campaign and its results will appear here.")}
          </section>
        ) : (
          <>
            {/* ---- compare all campaigns ---- */}
            <section className="glass-card shrink-0 overflow-x-auto p-4">
              <h2 className="mb-1 text-[15px] font-semibold text-ink">{t("calls.results.compare", "Compare campaigns")}</h2>
              <p className="mb-3 text-[12.5px] text-ink-muted">
                {`A campaign is only ranked once at least ${minAnswered} calls were answered. Fewer than that is too little to compare fairly.`}
              </p>
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="text-[11.5px] uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="py-2 pr-3">Campaign</th>
                    <th className="px-3">Status</th>
                    <th className="px-3 text-right">Calls</th>
                    <th className="px-3 text-right">Answered</th>
                    <th className="px-3 text-right">Hot</th>
                    <th className="px-3 text-right">Warm + hot</th>
                    <th className="px-3 text-right">Converted</th>
                    <th className="pl-3">Verdict</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr
                      key={i.campaignId}
                      onClick={() => setSelectedId(i.campaignId)}
                      className={cn("cursor-pointer border-t border-ink/10 hover:bg-accent-violet-500/5", selected?.campaignId === i.campaignId && "bg-accent-violet-500/10")}
                    >
                      <td className="py-2.5 pr-3 font-medium text-ink">
                        {i.name}
                        <span className="block text-[11.5px] font-normal text-ink-muted">{i.agentName ?? "—"}</span>
                      </td>
                      <td className="px-3">
                        <StatusPill status={campaignStatusTone[i.status as CampaignStatus] ?? "neutral"}>{campaignStatusLabel[i.status as CampaignStatus] ?? i.status}</StatusPill>
                      </td>
                      <td className="px-3 text-right tabular-nums">{i.dialed}</td>
                      <td className="px-3 text-right tabular-nums">{i.answered} <span className="text-ink-muted">({i.answerRatePct}%)</span></td>
                      <td className="px-3 text-right tabular-nums">{i.hot} <span className="text-ink-muted">({i.hotRatePct}%)</span></td>
                      <td className="px-3 text-right tabular-nums">{i.hot + i.warm} <span className="text-ink-muted">({i.warmOrHotRatePct}%)</span></td>
                      <td className="px-3 text-right tabular-nums">{i.converted}</td>
                      <td className="pl-3 text-[12.5px]">
                        {i.campaignId === best ? <span className="font-semibold text-status-success-text">Most effective</span> : i.enoughData ? "Ranked" : <span className="text-ink-muted">Too few answered calls</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {selected && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                  <StatCard icon={PhoneIncoming} tone="blue" value={`${selected.answerRatePct}%`} label={`Answered (${selected.answered} of ${selected.dialed - selected.inFlight})`} />
                  <StatCard icon={Flame} tone="red" value={`${selected.hot}`} label={`Hot leads (${selected.hotRatePct}% of answered)`} />
                  <StatCard icon={Target} tone="amber" value={`${selected.warmOrHotRatePct}%`} label={`Warm or hot (${selected.hot + selected.warm})`} />
                  <StatCard icon={CheckCircle2} tone="green" value={`${selected.converted}`} label={`Converted (${selected.convertedRatePct}% of answered)`} />
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <section className="glass-card p-4">
                    <h2 className="mb-3 text-[15px] font-semibold text-ink">{selected.name}: from list to lead</h2>
                    <Funnel r={selected} />
                    <p className="mt-3 text-[12px] text-ink-muted">
                      Average answered call: {fmtDuration(selected.avgCallSeconds)}. “Converted” is marked by you (or your CRM) when a lead really buys or books; a call alone cannot prove that.
                    </p>
                  </section>
                  <section className="glass-card space-y-4 p-4">
                    <div>
                      <h2 className="mb-3 text-[15px] font-semibold text-ink">Hot, warm and cold</h2>
                      <TemperatureSplit r={selected} />
                    </div>
                    {selected.unscored > 0 && (
                      <div className="rounded-[12px] border border-[#f59e0b]/30 bg-[#f59e0b]/10 p-3 text-[12.5px] text-ink">
                        {selected.unscored} answered call{selected.unscored === 1 ? " has" : "s have"} no rating yet (made before rating existed, or nobody spoke).
                        <EditOnly sub="campaign_results.main">
                          <button type="button" disabled={busy} onClick={() => scoreNow(selected)} className={cn(primaryButtonCls, "ml-3 h-8 px-3 text-[12px] max-sm:ml-0 max-sm:mt-2 max-sm:h-10")}>
                            <Sparkles size={13} /> Rate them now
                          </button>
                        </EditOnly>
                      </div>
                    )}
                  </section>
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <section className="glass-card p-4">
                    <h2 className="mb-3 text-[15px] font-semibold text-ink">Best time of day ({selected.timezone})</h2>
                    <Buckets data={selected.byHour} label={hourLabel} />
                  </section>
                  <section className="glass-card p-4">
                    <h2 className="mb-3 text-[15px] font-semibold text-ink">Best day of the week</h2>
                    <Buckets data={selected.byWeekday} label={(b) => WEEKDAYS[b - 1] ?? String(b)} />
                  </section>
                </div>

                <section className="glass-card shrink-0 overflow-x-auto p-4">
                  <h2 className="mb-1 text-[15px] font-semibold text-ink">Leads to follow up</h2>
                  <p className="mb-3 text-[12.5px] text-ink-muted">Hot first. The rating is the AI&apos;s judgement from the conversation: change it if you know better, and tick Converted once they buy or book.</p>
                  {selected.leads.length === 0 ? (
                    <p className="text-[13px] text-ink-muted">No hot or warm leads yet.</p>
                  ) : (
                    <table className="w-full min-w-[760px] text-left text-[13px] max-md:block max-md:min-w-0">
                      <thead className="text-[11.5px] uppercase tracking-wide text-ink-muted max-md:hidden">
                        <tr>
                          <th className="py-2 pr-3">Lead</th>
                          <th className="px-3">Rating</th>
                          <th className="px-3">Why</th>
                          <th className="px-3">Called</th>
                          <th className="pl-3 text-center">Converted</th>
                        </tr>
                      </thead>
                      <tbody className="max-md:block">
                        {selected.leads.map((l) => (
                          <tr key={l.callId} className="border-t border-ink/10 align-top max-md:flex max-md:flex-wrap max-md:items-start max-md:gap-x-4 max-md:gap-y-2 max-md:py-3">
                            <td className="py-2.5 pr-3 font-medium text-ink max-md:min-w-0 max-md:flex-1 max-md:basis-40 max-md:p-0">
                              {l.name || "Unknown"}
                              <span className="block text-[11.5px] font-normal text-ink-muted">{l.phone ?? "—"}</span>
                            </td>
                            <td className="px-3 max-md:p-0">
                              <div className="flex items-center gap-2">
                                <StatusPill status={leadTemperatureTone[l.temperature]}>{leadTemperatureLabel[l.temperature]}</StatusPill>
                                {canEditResults && (
                                  <GlassSelect
                                    className="w-[104px]"
                                    ariaLabel="Change rating"
                                    value={l.temperature}
                                    onChange={(v) => v !== l.temperature && rate(l, v as LeadTemperature)}
                                    options={TEMPS.map((k) => ({ value: k, label: leadTemperatureLabel[k] }))}
                                  />
                                )}
                              </div>
                              <span className="mt-1 block text-[11px] text-ink-muted">{l.source === "manual" ? "Set by a person" : "Set by AI"}</span>
                            </td>
                            <td className="px-3 text-ink max-md:basis-full max-md:p-0">{l.reason ?? "—"}</td>
                            <td className="px-3 whitespace-nowrap text-ink-muted max-md:p-0">{fmtDateTime(l.calledAt)}</td>
                            <td className="pl-3 text-center max-md:ml-auto max-md:p-0">
                              {canEditResults ? (
                                <label className="inline-flex items-center gap-2 max-md:min-h-10 md:contents">
                                  <input type="checkbox" aria-label="Converted" checked={l.converted} disabled={busy} onChange={(e) => convert(l, e.target.checked)} className="h-4 w-4 accent-[#16a34a] max-md:h-5 max-md:w-5" />
                                  <span className="text-ink md:hidden">Converted</span>
                                </label>
                              ) : (
                                <span className="text-ink">{l.converted ? "Yes" : "No"}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>

                <section className="glass-card p-4">
                  <h2 className="mb-1 text-[15px] font-semibold text-ink">What counts as hot, warm or cold in this campaign</h2>
                  <p className="mb-2 text-[12.5px] text-ink-muted">
                    Optional. Write your own rules in plain words, for example “Hot only if they agree to visit the campus.” Leave empty to use the standard rules. It applies to calls rated from now on.
                  </p>
                  <ReadOnlyScope sub="campaign_results.main">
                    <textarea
                      value={rubric?.id === selected.campaignId ? rubric.text : (selected.leadRubric ?? "")}
                      onChange={(e) => setRubric({ id: selected.campaignId, text: e.target.value })}
                      maxLength={2000}
                      rows={3}
                      placeholder="Standard rules are used when this is empty."
                      className="w-full rounded-[12px] border border-ink/15 bg-white/70 p-3 text-[13px] text-ink outline-none focus:border-accent-violet-500"
                    />
                  </ReadOnlyScope>
                  <EditOnly sub="campaign_results.main">
                    <button
                      type="button"
                      disabled={busy || rubric?.id !== selected.campaignId}
                      onClick={() => run(() => saveLeadRubric(selected.campaignId, rubric?.text ?? ""), "Saved. New calls will be rated with these rules.")}
                      className={cn(primaryButtonCls, "mt-2 h-9 px-4 text-[12.5px] max-sm:h-10")}
                    >
                      Save rules
                    </button>
                  </EditOnly>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
