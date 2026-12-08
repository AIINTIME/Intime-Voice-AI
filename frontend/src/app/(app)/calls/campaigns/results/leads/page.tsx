"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, Flame, Snowflake, Sun, Target, Users } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { PageLoader } from "@/components/ui/loader";
import { StatusPill } from "@/components/ui/status-pill";
import { StatCard } from "@/features/calls/components/calls-glass";
import { LeadDialog } from "@/features/calls/components/lead-dialog";
import { GlassSelect, extractErrorDetail, glassButtonCls } from "@/features/telephony/components/telephony-ui";
import {
  LEAD_STAGES,
  exportLeads,
  getLeadSummary,
  leadStageLabel,
  leadStageTone,
  listLeads,
  temperatureLabel,
  temperatureTone,
  type Lead,
  type LeadFilters,
  type LeadSummary,
} from "@/features/calls/api/leads";
import { fmtDateTime } from "@mock/calls/calls";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

export default function LeadsPage() {
  const t = useT();
  const [filters, setFilters] = useState<LeadFilters>({ page: 1, pageSize: PAGE_SIZE });
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<Lead[] | null>(null);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<LeadSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => Date.now()); // refreshed each time the list loads

  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listLeads(filters), getLeadSummary()])
      .then(([list, sum]) => {
        if (cancelled) return;
        setRows(list.items);
        setTotal(list.total);
        setSummary(sum);
        setNow(Date.now());
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(extractErrorDetail(e) ?? t("calls.leads.loadError", "Couldn't load leads."));
      });
    return () => {
      cancelled = true;
    };
    // `t` is omitted on purpose: it changes when a language file finishes loading and would reload the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, version]);

  // Search as the person types, after a short pause.
  useEffect(() => {
    const id = window.setTimeout(() => setFilters((f) => (f.q === search ? f : { ...f, q: search, page: 1 })), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const set = (patch: Partial<LeadFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = filters.page ?? 1;

  return (
    <>
      <TopBar
        title={t("calls.leads.title", "Leads")}
        subtitle={t("calls.leads.subtitle", "Everyone your campaign agents spoke to, with their temperature, stage, owner and next follow-up.")}
        icon={<Users size={24} />}
        actions={
          <div className="flex items-center gap-2">
            <Link href="/calls/campaigns/results" className={glassButtonCls}>
              {t("calls.leads.backToResults", "Campaign Results")}
            </Link>
            <button type="button" className={glassButtonCls} onClick={() => exportLeads(filters).catch((e) => setError(extractErrorDetail(e) ?? "Export failed."))}>
              <Download size={15} /> {t("calls.leads.export", "Export CSV")}
            </button>
          </div>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {error && (
          <p role="alert" className="shrink-0 rounded-[12px] border border-accent-violet-500/25 bg-accent-violet-500/10 px-4 py-3 text-[13px] text-ink">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <button type="button" className="text-left" onClick={() => set({ temperature: "hot", due: false })}>
            <StatCard icon={Flame} tone="red" value={String(summary?.hot ?? 0)} label={t("calls.leads.hot", "Hot leads")} />
          </button>
          <button type="button" className="text-left" onClick={() => set({ temperature: "warm", due: false })}>
            <StatCard icon={Sun} tone="amber" value={String(summary?.warm ?? 0)} label={t("calls.leads.warm", "Warm leads")} />
          </button>
          <button type="button" className="text-left" onClick={() => set({ temperature: "cold", due: false })}>
            <StatCard icon={Snowflake} tone="blue" value={String(summary?.cold ?? 0)} label={t("calls.leads.cold", "Cold leads")} />
          </button>
          <button type="button" className="text-left" onClick={() => set({ due: true, temperature: "" })}>
            <StatCard icon={Target} tone="green" value={String(summary?.due ?? 0)} label={t("calls.leads.due", "Follow-up due now")} />
          </button>
        </div>

        <section className="glass-card flex flex-wrap items-center gap-3 p-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("calls.leads.search", "Search name or number")}
            aria-label={t("calls.leads.search", "Search name or number")}
            className="h-11 min-w-[200px] flex-1 rounded-[14px] border border-white bg-white/80 px-3.5 text-[13.5px] text-ink outline-none placeholder:text-ink-muted focus:border-accent-violet-500"
          />
          <GlassSelect
            className="w-[160px]"
            ariaLabel={t("calls.leads.temperature", "Temperature")}
            value={filters.temperature ?? ""}
            onChange={(v) => set({ temperature: v as LeadFilters["temperature"] })}
            options={[
              { value: "", label: t("calls.leads.anyTemperature", "Any temperature") },
              { value: "hot", label: "Hot" },
              { value: "warm", label: "Warm" },
              { value: "cold", label: "Cold" },
              { value: "unrated", label: t("calls.leads.unrated", "Not rated") },
            ]}
          />
          <GlassSelect
            className="w-[160px]"
            ariaLabel={t("calls.leads.stage", "Stage")}
            value={filters.stage ?? ""}
            onChange={(v) => set({ stage: v as LeadFilters["stage"] })}
            options={[{ value: "", label: t("calls.leads.anyStage", "Any stage") }, ...LEAD_STAGES.map((s) => ({ value: s, label: leadStageLabel[s] }))]}
          />
          <GlassSelect
            className="w-[160px]"
            ariaLabel={t("calls.leads.owner", "Owner")}
            value={filters.owner ?? ""}
            onChange={(v) => set({ owner: v })}
            options={[
              { value: "", label: t("calls.leads.anyOwner", "Any owner") },
              { value: "me", label: t("calls.leads.mine", "Mine") },
              { value: "none", label: t("calls.leads.unassigned", "No owner") },
            ]}
          />
          <label className="flex h-11 items-center gap-2 rounded-[14px] border border-white bg-white/80 px-3.5 text-[13.5px] font-medium text-ink">
            <input type="checkbox" checked={!!filters.due} onChange={(e) => set({ due: e.target.checked })} />
            {t("calls.leads.dueOnly", "Due now")}
          </label>
        </section>

        {rows === null && !error ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : !rows?.length ? (
          <section className="glass-card p-8 text-center text-[13.5px] text-ink-muted">
            {t("calls.leads.empty", "No leads match. A lead appears after a campaign call that reached a person is rated hot, warm or cold.")}
          </section>
        ) : (
          <section className="glass-card overflow-x-auto p-4">
            <table className="w-full min-w-[860px] text-left text-[13px]">
              <thead className="text-[11.5px] uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="py-2 pr-3">{t("calls.leads.colLead", "Lead")}</th>
                  <th className="px-3">{t("calls.leads.colTemperature", "Temperature")}</th>
                  <th className="px-3">{t("calls.leads.colStage", "Stage")}</th>
                  <th className="px-3">{t("calls.leads.colOwner", "Owner")}</th>
                  <th className="px-3">{t("calls.leads.colNext", "Next follow-up")}</th>
                  <th className="px-3">{t("calls.leads.colCampaign", "Last campaign")}</th>
                  <th className="pl-3">{t("calls.leads.colContacted", "Last contacted")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => {
                  const overdue = !!l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() <= now && l.stage !== "won" && l.stage !== "lost";
                  return (
                    <tr key={l.id} onClick={() => setOpenId(l.id)} className="cursor-pointer border-t border-ink/10 hover:bg-accent-violet-500/5">
                      <td className="py-2.5 pr-3 font-medium text-ink">
                        {l.name || l.phone}
                        <span className="block text-[11.5px] font-normal text-ink-muted">{l.name ? l.phone : ""}</span>
                      </td>
                      <td className="px-3">
                        {l.temperature ? <StatusPill status={temperatureTone[l.temperature]}>{temperatureLabel[l.temperature]}</StatusPill> : <span className="text-ink-muted">—</span>}
                      </td>
                      <td className="px-3">
                        <StatusPill status={leadStageTone[l.stage]}>{leadStageLabel[l.stage]}</StatusPill>
                      </td>
                      <td className="px-3">{l.ownerName ?? <span className="text-ink-muted">—</span>}</td>
                      <td className={cn("px-3", overdue && "font-semibold text-status-danger-text")}>{l.nextFollowUpAt ? fmtDateTime(l.nextFollowUpAt) : "—"}</td>
                      <td className="px-3">{l.lastCampaignName ?? "—"}</td>
                      <td className="pl-3 text-ink-muted">{l.lastContactedAt ? fmtDateTime(l.lastContactedAt) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-3 flex items-center justify-between text-[12.5px] text-ink-muted">
              <span>{`${total} ${t("calls.leads.totalSuffix", "leads")}`}</span>
              <span className="flex items-center gap-2">
                <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setFilters((f) => ({ ...f, page: page - 1 }))} className="rounded-lg p-1.5 hover:bg-white/70 disabled:opacity-40">
                  <ChevronLeft size={16} />
                </button>
                {`${page} / ${pages}`}
                <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => setFilters((f) => ({ ...f, page: page + 1 }))} className="rounded-lg p-1.5 hover:bg-white/70 disabled:opacity-40">
                  <ChevronRight size={16} />
                </button>
              </span>
            </div>
          </section>
        )}
      </div>

      <LeadDialog leadId={openId} onClose={() => setOpenId(null)} onChanged={load} />
    </>
  );
}
