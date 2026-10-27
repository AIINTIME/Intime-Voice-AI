"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Eye, Megaphone, Pause, Play, PlayCircle, Plus, Search } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { StatCard, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { GlassSelect } from "@/features/telephony/components/telephony-ui";
import { StatusPill } from "@/components/ui/status-pill";
import { CampaignWizard } from "@/features/calls/components/campaign-wizard";
import { CampaignDetailView } from "@/features/calls/components/campaign-detail-view";
import { avatarTone } from "@/features/calls/lib/tones";
import { campaigns as sampleCampaigns, campaignStatusLabel, campaignStatusTone, clients, type Campaign, type CampaignStatus } from "@/features/calls/data/calls";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

type View = { mode: "list" } | { mode: "create" } | { mode: "detail"; campaign: Campaign };

const statusOptions: CampaignStatus[] = ["draft", "scheduled", "running", "paused", "completed"];
const PAGE_SIZES = [10, 25, 50];
const COLS = "minmax(0,2.2fr) minmax(0,1.1fr) minmax(0,1.2fr) minmax(0,0.9fr) minmax(0,1.7fr) minmax(0,0.9fr) minmax(0,1.7fr) 100px";

function campaignInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

const iconBtnCls =
  "flex h-9 w-9 items-center justify-center rounded-[11px] border border-accent-violet-500/25 bg-white/80 text-accent-violet-600 shadow-[0_4px_10px_rgba(37,99,235,0.08)] transition-colors hover:bg-white dark:border-white/10 dark:bg-white/10 dark:text-accent-violet-300";

export default function CampaignsPage() {
  const t = useT();
  const [view, setView] = useState<View>({ mode: "list" });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [client, setClient] = useState("all");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  // Pause/Resume act on this in-memory copy of the sample campaigns.
  const [statusOverrides, setStatusOverrides] = useState<Record<string, CampaignStatus>>({});

  const all = useMemo(() => sampleCampaigns.map((c) => ({ ...c, status: statusOverrides[c.id] ?? c.status })), [statusOverrides]);

  const counts = useMemo(
    () => ({
      total: all.length,
      running: all.filter((c) => c.status === "running").length,
      paused: all.filter((c) => c.status === "paused").length,
      completed: all.filter((c) => c.status === "completed").length,
    }),
    [all]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (client !== "all" && c.client !== client) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.agent.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [all, search, statusFilter, client]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);

  const resetPageThen = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  const setStatus = (id: string, status: CampaignStatus) => setStatusOverrides((prev) => ({ ...prev, [id]: status }));

  if (view.mode !== "list") {
    return (
      <>
        <TopBar
          title={view.mode === "create" ? t("calls.campaigns.createCampaign", "Create Campaign") : view.campaign.name}
          subtitle={t("calls.campaigns.title", "Outbound Campaigns")}
          icon={<Megaphone size={24} />}
        />
        <div className="flex min-h-0 flex-1 p-4">
          <section className="glass-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {view.mode === "create" ? (
              <CampaignWizard onLaunch={() => setView({ mode: "list" })} onCancel={() => setView({ mode: "list" })} />
            ) : (
              <CampaignDetailView
                campaign={all.find((c) => c.id === view.campaign.id) ?? view.campaign}
                onBack={() => setView({ mode: "list" })}
                onStatusChange={(status) => setStatus(view.campaign.id, status)}
              />
            )}
          </section>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar
        title={t("calls.campaigns.title", "Outbound Campaigns")}
        subtitle={t("calls.campaigns.subtitle", "Create and manage outbound calling campaigns, track performance, and reach your contacts at scale.")}
        icon={<Megaphone size={24} />}
        actions={
          <button type="button" onClick={() => setView({ mode: "create" })} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px]")}>
            <Plus size={16} /> {t("calls.campaigns.createCampaign", "Create Campaign")}
          </button>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        {/* ---- stat cards ---- */}
        <div className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={Megaphone} tone="blue" value={String(counts.total)} label={t("calls.campaigns.totalCampaigns", "Total Campaigns")} />
          <StatCard icon={PlayCircle} tone="green" value={String(counts.running)} label={t("calls.campaigns.running", "Running")} />
          <StatCard icon={Pause} tone="amber" value={String(counts.paused)} label={t("calls.campaigns.paused", "Paused")} />
          <StatCard icon={CheckCircle2} tone="slate" value={String(counts.completed)} label={t("calls.campaigns.completed", "Completed")} />
        </div>

        {/* ---- filters ---- */}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="glass-pill flex h-11 min-w-[260px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => resetPageThen(setSearch)(e.target.value)}
              placeholder={t("calls.campaigns.searchPlaceholder", "Search campaigns by name...")}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
            />
          </label>
          <GlassSelect
            ariaLabel={t("calls.campaigns.columns.status", "Status")}
            value={statusFilter}
            onChange={resetPageThen(setStatusFilter)}
            className="w-[170px]"
            options={[
              { value: "all", label: t("calls.campaigns.allStatuses", "All Statuses") },
              ...statusOptions.map((s) => ({ value: s, label: campaignStatusLabel[s] })),
            ]}
          />
          <GlassSelect
            ariaLabel={t("calls.campaigns.columns.client", "Client")}
            value={client}
            onChange={resetPageThen(setClient)}
            className="w-[170px]"
            options={[{ value: "all", label: t("calls.campaigns.allClients", "All Clients") }, ...clients.map((c) => ({ value: c, label: c }))]}
          />
        </div>

        {/* ---- table ---- */}
        <section className="glass-card flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            className="grid shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-5 py-3.5 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted"
            style={{ gridTemplateColumns: COLS }}
          >
            <span>{t("calls.campaigns.columns.name", "Name")}</span>
            <span>{t("calls.campaigns.columns.status", "Status")}</span>
            <span>{t("calls.campaigns.columns.client", "Client")}</span>
            <span>{t("calls.campaigns.columns.contacts", "Contacts")}</span>
            <span>{t("calls.campaigns.columns.progress", "Progress")}</span>
            <span>{t("calls.campaigns.columns.connectRate", "Connect Rate")}</span>
            <span>{t("calls.campaigns.columns.scheduled", "Scheduled")}</span>
            <span className="text-right">{t("calls.campaigns.columns.actions", "Actions")}</span>
          </div>

          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {rows.length === 0 ? (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                <Megaphone className="text-ink-muted dark:text-ink-dark-muted" size={28} />
                <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("calls.campaigns.noMatches", "No campaigns match these filters.")}</p>
              </div>
            ) : (
              rows.map((c) => {
                const progress = c.contactsTotal ? Math.round((c.callsPlaced / c.contactsTotal) * 100) : 0;
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setView({ mode: "detail", campaign: c })}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        setView({ mode: "detail", campaign: c });
                      }
                    }}
                    className="grid cursor-pointer items-center gap-3 border-b border-accent-violet-500/[0.07] px-5 py-3.5 transition-colors last:border-b-0 hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                    style={{ gridTemplateColumns: COLS }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] text-[14px] font-bold", avatarTone(c.name))}>
                        {campaignInitials(c.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-bold text-ink dark:text-ink-dark" title={c.name}>
                          {c.name}
                        </p>
                        <p className="truncate text-[12.5px] text-ink-muted dark:text-ink-dark-muted" title={c.agent}>
                          {c.agent}
                        </p>
                      </div>
                    </div>

                    <div>
                      <StatusPill status={campaignStatusTone[c.status]}>{campaignStatusLabel[c.status]}</StatusPill>
                    </div>

                    <span className="truncate text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{c.client}</span>
                    <span className="text-[13.5px] font-semibold text-ink dark:text-ink-dark">{c.contactsTotal.toLocaleString()}</span>

                    <div className="flex items-center gap-2.5">
                      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10">
                        <div className="h-full rounded-full bg-gradient-accent" style={{ width: `${progress}%` }} />
                      </div>
                      <span className="w-9 shrink-0 text-right text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{progress}%</span>
                    </div>

                    <span className={cn("text-[13.5px] font-semibold", c.connectRate > 0 ? "text-status-success-text dark:text-status-success" : "text-ink-muted dark:text-ink-dark-muted")}>
                      {c.connectRate}%
                    </span>

                    <span className="truncate text-[13.5px] text-ink-muted dark:text-ink-dark-muted" title={c.callingHours}>
                      {c.callingHours}
                    </span>

                    <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                      {c.status === "running" && (
                        <button
                          type="button"
                          onClick={() => setStatus(c.id, "paused")}
                          aria-label={t("calls.campaigns.actions.pause", "Pause")}
                          title={t("calls.campaigns.actions.pause", "Pause")}
                          className={iconBtnCls}
                        >
                          <Pause size={15} />
                        </button>
                      )}
                      {c.status === "paused" && (
                        <button
                          type="button"
                          onClick={() => setStatus(c.id, "running")}
                          aria-label={t("calls.campaigns.actions.resume", "Resume")}
                          title={t("calls.campaigns.actions.resume", "Resume")}
                          className={iconBtnCls}
                        >
                          <Play size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setView({ mode: "detail", campaign: c })}
                        aria-label={t("calls.campaigns.actions.view", "View")}
                        title={t("calls.campaigns.actions.view", "View")}
                        className={iconBtnCls}
                      >
                        <Eye size={15} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-accent-violet-500/10 px-5 py-3 text-[13px] dark:border-white/10">
            <p className="text-ink-muted dark:text-ink-dark-muted">
              {filtered.length === 0
                ? t("calls.campaigns.showingNone", "Showing 0 campaigns")
                : `${t("calls.campaigns.showing", "Showing")} ${start + 1}–${start + rows.length} ${t("calls.campaigns.of", "of")} ${filtered.length} ${t("calls.campaigns.campaignsLower", "campaigns")}`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(current - 1)}
                disabled={current <= 1}
                aria-label={t("common.previous", "Previous page")}
                className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40 dark:text-ink-dark"
              >
                <ChevronLeft size={16} />
              </button>
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  aria-current={n === current ? "page" : undefined}
                  className={cn(
                    "flex h-10 min-w-10 items-center justify-center rounded-[12px] px-3 text-[13.5px] font-bold transition-colors",
                    n === current
                      ? "border border-white/35 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(37,99,235,0.3)]"
                      : "glass-pill text-ink dark:text-ink-dark"
                  )}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPage(current + 1)}
                disabled={current >= pageCount}
                aria-label={t("common.next", "Next page")}
                className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40 dark:text-ink-dark"
              >
                <ChevronRight size={16} />
              </button>
              <GlassSelect
                up
                ariaLabel={t("calls.campaigns.pageSize", "Rows per page")}
                value={String(pageSize)}
                onChange={(v) => {
                  setPageSize(Number(v));
                  setPage(1);
                }}
                className="w-[130px]"
                options={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} / ${t("calls.campaigns.perPage", "page")}` }))}
              />
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
