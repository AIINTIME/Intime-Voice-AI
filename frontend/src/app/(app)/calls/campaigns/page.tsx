"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Eye, Megaphone, Pause, Play, PlayCircle, Plus, Search, Trash2 } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { StatCard, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { GlassSelect, extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { StatusPill } from "@/components/ui/status-pill";
import { PageLoader } from "@/components/ui/loader";
import { CampaignWizard } from "@/features/calls/components/campaign-wizard";
import { CampaignDetailView } from "@/features/calls/components/campaign-detail-view";
import { avatarTone } from "@/features/calls/lib/tones";
import {
  campaignStatusLabel,
  campaignStatusTone,
  canDelete,
  deleteCampaign,
  isLive,
  listCampaigns,
  pauseCampaign,
  resumeCampaign,
  type Campaign,
  type CampaignStatus,
} from "@/features/calls/api/campaigns";
import { useT } from "@/lib/i18n/language-provider";
import { useAccess } from "@/lib/auth/use-access";
import { cn } from "@/lib/utils";

type View = { mode: "list" } | { mode: "create" } | { mode: "detail"; id: string };

const statusOptions: CampaignStatus[] = ["draft", "scheduled", "running", "paused", "completed", "stopped"];
const PAGE_SIZES = [10, 25, 50];
const COLS = "minmax(0,2.2fr) minmax(0,1.1fr) minmax(0,1.2fr) minmax(0,0.9fr) minmax(0,1.7fr) minmax(0,0.9fr) minmax(0,1.5fr) 150px";
const REFRESH_MS = 8000;

function campaignInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

const iconBtnCls =
  "flex h-9 w-9 items-center justify-center max-md:h-10 max-md:w-10 rounded-[11px] border border-accent-violet-500/25 bg-white/80 text-accent-violet-600 shadow-[0_4px_10px_rgba(41,123,85,0.08)] transition-colors hover:bg-white";

export default function CampaignsPage() {
  const t = useT();
  const canEditCampaigns = useAccess().canEdit("outbound_campaigns.main");
  const [view, setView] = useState<View>({ mode: "list" });
  const [all, setAll] = useState<Campaign[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [client, setClient] = useState("all");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const anyLive = (all ?? []).some((c) => isLive(c.status));

  useEffect(() => {
    let cancelled = false;
    listCampaigns()
      .then((res) => {
        if (cancelled) return;
        setAll(res.campaigns);
        setLoadError(null);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(extractErrorDetail(e) ?? "Couldn't load campaigns.");
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  // Running campaigns change on their own (calls finish, the next contacts are dialed): keep the list fresh.
  useEffect(() => {
    if (!anyLive || view.mode !== "list") return;
    const id = window.setInterval(() => setVersion((v) => v + 1), REFRESH_MS);
    return () => window.clearInterval(id);
  }, [anyLive, view.mode]);

  const clientsInUse = useMemo(() => Array.from(new Set((all ?? []).map((c) => c.client).filter((c): c is string => !!c))).sort(), [all]);

  const counts = useMemo(
    () => ({
      total: (all ?? []).length,
      running: (all ?? []).filter((c) => c.status === "running").length,
      paused: (all ?? []).filter((c) => c.status === "paused").length,
      completed: (all ?? []).filter((c) => c.status === "completed").length,
    }),
    [all]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (all ?? []).filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (client !== "all" && c.client !== client) return false;
      if (q && !c.name.toLowerCase().includes(q) && !(c.agentName ?? "").toLowerCase().includes(q)) return false;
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

  const act = async (fn: () => Promise<Campaign>) => {
    setNotice(null);
    try {
      const updated = await fn();
      setAll((prev) => (prev ?? []).map((c) => (c.id === updated.id ? updated : c)));
    } catch (e) {
      setNotice(extractErrorDetail(e) ?? t("calls.campaigns.actionFailed", "That didn't work."));
    }
  };

  const remove = async (c: Campaign) => {
    if (!window.confirm(`${t("calls.campaigns.deleteConfirm1", "Delete")} "${c.name}"? ${t("calls.campaigns.deleteConfirm2", "Its list of people and progress will be removed for good. Call History keeps every call that was already made, and your saved Contacts are not touched. This can't be undone.")}`)) return;
    setNotice(null);
    try {
      await deleteCampaign(c.id);
      setAll((prev) => (prev ?? []).filter((x) => x.id !== c.id));
    } catch (e) {
      setNotice(extractErrorDetail(e) ?? t("calls.campaigns.deleteFailed", "Couldn't delete the campaign."));
    }
  };

  if (view.mode !== "list") {
    const open = view.mode === "detail" ? (all ?? []).find((c) => c.id === view.id) : null;
    return (
      <div className={cn("flex min-h-0 flex-1 flex-col", view.mode === "detail" && "max-sm:overflow-y-auto")}>
        <TopBar
          title={view.mode === "create" ? t("calls.campaigns.createCampaign", "Create Campaign") : (open?.name ?? t("calls.campaigns.title", "Outbound Campaigns"))}
          subtitle={t("calls.campaigns.title", "Outbound Campaigns")}
          icon={<Megaphone size={24} />}
        />
        <div className={cn("flex min-h-0 flex-1 p-4 max-sm:p-3", view.mode === "detail" && "max-sm:flex-none")}>
          <section className="glass-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {view.mode === "create" ? (
              <CampaignWizard
                onDone={(created, note) => {
                  setNotice(note);
                  setVersion((v) => v + 1);
                  setView({ mode: "detail", id: created.id });
                  setAll((prev) => [created, ...(prev ?? []).filter((c) => c.id !== created.id)]);
                }}
                onCancel={() => setView({ mode: "list" })}
              />
            ) : open ? (
              <CampaignDetailView
                key={open.id}
                campaign={open}
                onBack={() => {
                  setVersion((v) => v + 1);
                  setView({ mode: "list" });
                }}
                onChanged={(updated) => setAll((prev) => (prev ?? []).map((c) => (c.id === updated.id ? updated : c)))}
                onDeleted={(id) => {
                  setAll((prev) => (prev ?? []).filter((c) => c.id !== id));
                  setView({ mode: "list" });
                }}
              />
            ) : (
              <PageLoader label={t("common.loading", "Loading…")} />
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto">
      <TopBar
        title={t("calls.campaigns.title", "Outbound Campaigns")}
        subtitle={t("calls.campaigns.subtitle", "Create and manage outbound calling campaigns, track performance, and reach your contacts at scale.")}
        icon={<Megaphone size={24} />}
        actions={
          canEditCampaigns ? (
            <button type="button" onClick={() => setView({ mode: "create" })} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px]")}>
              <Plus size={16} /> {t("calls.campaigns.createCampaign", "Create Campaign")}
            </button>
          ) : undefined
        }
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 max-lg:flex-none max-sm:gap-3 max-sm:p-3">
        {(notice || loadError) && (
          <p role="alert" className="shrink-0 rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-[13px] text-status-danger-text">
            {notice ?? loadError}
          </p>
        )}

        {/* ---- stat cards ---- */}
        <div className="grid shrink-0 grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard icon={Megaphone} tone="blue" value={String(counts.total)} label={t("calls.campaigns.totalCampaigns", "Total Campaigns")} />
          <StatCard icon={PlayCircle} tone="green" value={String(counts.running)} label={t("calls.campaigns.running", "Running")} />
          <StatCard icon={Pause} tone="amber" value={String(counts.paused)} label={t("calls.campaigns.paused", "Paused")} />
          <StatCard icon={CheckCircle2} tone="slate" value={String(counts.completed)} label={t("calls.campaigns.completed", "Completed")} />
        </div>

        {/* ---- filters ---- */}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="glass-pill flex h-11 min-w-[260px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow max-sm:min-w-0 max-sm:basis-full focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => resetPageThen(setSearch)(e.target.value)}
              placeholder={t("calls.campaigns.searchPlaceholder", "Search campaigns by name...")}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>
          <GlassSelect
            ariaLabel={t("calls.campaigns.columns.status", "Status")}
            value={statusFilter}
            onChange={resetPageThen(setStatusFilter)}
            className="w-[170px] max-sm:w-auto max-sm:flex-1 max-sm:basis-[calc(50%-0.375rem)]"
            options={[{ value: "all", label: t("calls.campaigns.allStatuses", "All Statuses") }, ...statusOptions.map((s) => ({ value: s, label: campaignStatusLabel[s] }))]}
          />
          {clientsInUse.length > 0 && (
            <GlassSelect
              ariaLabel={t("calls.campaigns.columns.client", "Client")}
              value={client}
              onChange={resetPageThen(setClient)}
              className="w-[170px] max-sm:w-auto max-sm:flex-1 max-sm:basis-[calc(50%-0.375rem)]"
              options={[{ value: "all", label: t("calls.campaigns.allClients", "All Clients") }, ...clientsInUse.map((c) => ({ value: c, label: c }))]}
            />
          )}
        </div>

        {/* ---- table ---- */}
        <section className="glass-card flex min-h-0 flex-1 flex-col overflow-hidden max-lg:min-h-[220px]">
          <div
            className="grid shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-5 py-3.5 text-[12.5px] font-bold text-[#345746] max-md:hidden md:[grid-template-columns:var(--camp-cols)]"
            style={{ "--camp-cols": COLS } as React.CSSProperties}
          >
            <span>{t("calls.campaigns.columns.name", "Name")}</span>
            <span>{t("calls.campaigns.columns.status", "Status")}</span>
            <span>{t("calls.campaigns.columns.client", "Client")}</span>
            <span>{t("calls.campaigns.columns.contacts", "Contacts")}</span>
            <span>{t("calls.campaigns.columns.progress", "Progress")}</span>
            <span>{t("calls.campaigns.columns.connectRate", "Connect Rate")}</span>
            <span>{t("calls.campaigns.columns.scheduled", "Calling hours")}</span>
            <span className="text-right">{t("calls.campaigns.columns.actions", "Actions")}</span>
          </div>

          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {!all && !loadError ? (
              <PageLoader label={t("common.loading", "Loading…")} />
            ) : rows.length === 0 ? (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                <Megaphone className="text-ink-muted" size={28} />
                <p className="text-sm text-ink-muted">
                  {(all ?? []).length === 0
                    ? canEditCampaigns
                      ? t("calls.campaigns.noneYet", "No campaigns yet. Click Create Campaign to set up your first one.")
                      : t("calls.campaigns.noneYetView", "No campaigns yet.")
                    : t("calls.campaigns.noMatches", "No campaigns match these filters.")}
                </p>
              </div>
            ) : (
              rows.map((c) => {
                const open = () => setView({ mode: "detail", id: c.id });
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={open}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        open();
                      }
                    }}
                    className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-accent-violet-500/[0.07] px-4 py-3 transition-colors last:border-b-0 hover:bg-white/55 md:grid md:gap-3 md:px-5 md:py-3.5 md:[grid-template-columns:var(--camp-cols)]"
                    style={{ "--camp-cols": COLS } as React.CSSProperties}
                  >
                    <div className="flex min-w-0 items-center gap-3 max-md:flex-1">
                      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] text-[14px] font-bold", avatarTone(c.name))}>{campaignInitials(c.name)}</span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-bold text-ink" title={c.name}>
                          {c.name}
                        </p>
                        <p className="truncate text-[12.5px] text-ink-muted" title={c.agentName ?? ""}>
                          {c.agentName ?? "—"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-0.5 max-md:shrink-0">
                      <StatusPill status={campaignStatusTone[c.status]}>{campaignStatusLabel[c.status]}</StatusPill>
                      {c.status === "running" && !c.windowOpenNow && (
                        <span className="text-[11px] text-ink-muted">{t("calls.campaigns.waitingWindow", "Waiting for calling hours")}</span>
                      )}
                    </div>

                    <span className="truncate text-[13.5px] text-ink-muted max-md:order-2 max-md:max-w-full">
                      <span className="text-[12px] md:hidden">{t("calls.campaigns.columns.client", "Client")}: </span>
                      {c.client ?? t("calls.campaigns.allClientsShort", "All")}
                    </span>
                    <span className="text-[13.5px] font-semibold text-ink max-md:order-2">
                      <span className="text-[12px] font-normal text-ink-muted md:hidden">{t("calls.campaigns.columns.contacts", "Contacts")}: </span>
                      {c.counters.total.toLocaleString()}
                    </span>

                    <div className="flex items-center gap-2.5 max-md:order-1 max-md:basis-full">
                      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-ink/10">
                        <div className="h-full rounded-full bg-gradient-accent" style={{ width: `${c.counters.progressPct}%` }} />
                      </div>
                      <span className="w-9 shrink-0 text-right text-[12.5px] text-ink-muted">{c.counters.progressPct}%</span>
                    </div>

                    <span className={cn("text-[13.5px] font-semibold max-md:order-2", c.counters.connectRatePct > 0 ? "text-status-success-text" : "text-ink-muted")}>
                      <span className="text-[12px] font-normal text-ink-muted md:hidden">{t("calls.campaigns.columns.connectRate", "Connect Rate")}: </span>
                      {c.counters.connectRatePct}%
                    </span>

                    <span className="truncate text-[13.5px] text-ink-muted max-md:order-2 max-md:max-w-full" title={`${c.windowStart}–${c.windowEnd} ${c.timezone}`}>
                      <span className="text-[12px] md:hidden">{t("calls.campaigns.columns.scheduled", "Calling hours")}: </span>
                      {c.windowStart}–{c.windowEnd}
                    </span>

                    <div className="flex items-center justify-end gap-2 max-md:order-3 max-md:ml-auto" onClick={(e) => e.stopPropagation()}>
                      {canEditCampaigns && c.status === "running" && (
                        <button type="button" onClick={() => act(() => pauseCampaign(c.id))} aria-label={t("calls.campaigns.actions.pause", "Pause")} title={t("calls.campaigns.actions.pause", "Pause")} className={iconBtnCls}>
                          <Pause size={15} />
                        </button>
                      )}
                      {canEditCampaigns && c.status === "paused" && (
                        <button type="button" onClick={() => act(() => resumeCampaign(c.id))} aria-label={t("calls.campaigns.actions.resume", "Resume")} title={t("calls.campaigns.actions.resume", "Resume")} className={iconBtnCls}>
                          <Play size={15} />
                        </button>
                      )}
                      <button type="button" onClick={open} aria-label={t("calls.campaigns.actions.view", "View")} title={t("calls.campaigns.actions.view", "View")} className={iconBtnCls}>
                        <Eye size={15} />
                      </button>
                      {canEditCampaigns && canDelete(c.status) && (
                        <button
                          type="button"
                          onClick={() => remove(c)}
                          aria-label={t("calls.campaigns.actions.delete", "Delete")}
                          title={t("calls.campaigns.actions.delete", "Delete")}
                          className={cn(iconBtnCls, "border-[#ef4444]/30 text-[#dc2626]")}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-accent-violet-500/10 px-5 py-3 text-[13px] max-sm:justify-center max-sm:px-4">
            <p className="text-ink-muted max-sm:w-full max-sm:text-center">
              {filtered.length === 0
                ? t("calls.campaigns.showingNone", "Showing 0 campaigns")
                : `${t("calls.campaigns.showing", "Showing")} ${start + 1}–${start + rows.length} ${t("calls.campaigns.of", "of")} ${filtered.length} ${t("calls.campaigns.campaignsLower", "campaigns")}`}
            </p>
            <div className="flex items-center gap-2 max-sm:flex-wrap max-sm:justify-center">
              <button
                type="button"
                onClick={() => setPage(current - 1)}
                disabled={current <= 1}
                aria-label={t("common.previous", "Previous page")}
                className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40"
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
                    n === current ? "border border-white/35 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(41,123,85,0.3)]" : "glass-pill text-ink"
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
                className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40"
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
    </div>
  );
}
