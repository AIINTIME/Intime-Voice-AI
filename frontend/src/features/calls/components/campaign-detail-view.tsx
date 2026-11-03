"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock,
  Download,
  PhoneCall,
  PhoneForwarded,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Pause,
  Play,
  Search,
  ShieldOff,
  Square,
  Trash2,
  Users,
  Voicemail,
  XCircle,
} from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { GlassSelect, extractErrorDetail, primaryButtonCls } from "@/features/telephony/components/telephony-ui";
import { avatarTone } from "@/features/calls/lib/tones";
import { dispositionStatus, fmtDateTime, fmtDuration } from "@/features/calls/data/calls";
import { listCalls, type CallRecord } from "@/features/calls/api/calls";
import {
  campaignStatusLabel,
  campaignStatusTone,
  canDelete,
  contactStatusLabel,
  contactStatusTone,
  deleteCampaign,
  downloadCampaignContacts,
  getCampaign,
  isLive,
  listCampaignContacts,
  pauseCampaign,
  resumeCampaign,
  skipReasonLabel,
  startCampaign,
  stopCampaign,
  updateCampaign,
  type Campaign,
  type CampaignContact,
} from "@/features/calls/api/campaigns";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const tabs = ["Overview", "Contacts", "Call Log", "Settings"] as const;
type Tab = (typeof tabs)[number];

const tabKeys: Record<Tab, string> = {
  "Overview": "calls.campaignDetail.tabs.overview",
  "Contacts": "calls.campaignDetail.tabs.contacts",
  "Call Log": "calls.campaignDetail.tabs.callLog",
  "Settings": "calls.campaignDetail.tabs.settings",
};

const PAGE_SIZES = [10, 25, 50];
const REFRESH_MS = 5000;

const panelCls = "rounded-[18px] border border-white bg-white/45 dark:border-white/10 dark:bg-white/[0.03]";
const inputCls =
  "rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark";

// One icon + colour per call outcome, shared by the activity list and the call log.
const toneIcon = { success: PhoneCall, danger: PhoneMissed, warning: Voicemail, info: PhoneForwarded, neutral: PhoneOff } as const;
const toneTile = {
  success: "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success",
  danger: "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]",
  warning: "bg-[#f59e0b]/[0.14] text-[#d97706] dark:text-[#fcd34d]",
  info: "bg-accent-blue-500/10 text-accent-blue-600 dark:text-accent-blue-300",
  neutral: "bg-ink/[0.07] text-[#4b5d7c] dark:bg-white/10 dark:text-ink-dark-muted",
} as const;

function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

export function CampaignDetailView({
  campaign,
  onBack,
  onChanged,
  onDeleted,
}: {
  campaign: Campaign;
  onBack: () => void;
  onChanged?: (c: Campaign) => void;
  onDeleted?: (id: string) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("Overview");
  const [c, setC] = useState<Campaign>(campaign);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const k = c.counters;
  const countersKey = `${k.pending}-${k.dialing}-${k.completed}-${k.failed}-${k.skipped}-${c.status}`;
  const live = isLive(c.status);

  // Live campaigns change by themselves (calls finish, the next contacts are dialed): refresh while one is open.
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    const id = window.setInterval(() => {
      getCampaign(c.id)
        .then((fresh) => {
          if (cancelled) return;
          setC(fresh);
          onChanged?.(fresh);
        })
        .catch(() => {});
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [live, c.id, onChanged]);

  useEffect(() => {
    let cancelled = false;
    listCalls({ campaign: c.id, limit: 200, sort: "desc" })
      .then((res) => {
        if (!cancelled) setCalls(res.calls);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [c.id, countersKey]);

  const run = async (fn: () => Promise<Campaign>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await fn();
      setC(updated);
      onChanged?.(updated);
      return true;
    } catch (e) {
      setError(extractErrorDetail(e) ?? fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleStop = () => {
    if (!window.confirm(t("calls.campaignDetail.stopConfirm", "Stop this campaign for good? Calls already ringing will finish, but nobody else will be called and it can't be resumed."))) return;
    run(() => stopCampaign(c.id), t("calls.campaignDetail.stopFailed", "Couldn't stop the campaign."));
  };

  const handleDelete = async () => {
    if (!window.confirm(`${t("calls.campaignDetail.deleteConfirm1", "Delete")} "${c.name}"? ${t("calls.campaignDetail.deleteConfirm2", "Its list of people and progress will be removed for good. Call History keeps every call that was already made, and your saved Contacts are not touched. This can't be undone.")}`)) return;
    setBusy(true);
    setError(null);
    try {
      await deleteCampaign(c.id);
      onDeleted?.(c.id);
    } catch (e) {
      setError(extractErrorDetail(e) ?? t("calls.campaignDetail.deleteFailed", "Couldn't delete the campaign."));
      setBusy(false);
    }
  };

  const handleExport = async () => {
    setError(null);
    try {
      await downloadCampaignContacts(c.id);
    } catch (e) {
      setError(extractErrorDetail(e) ?? t("calls.campaignDetail.exportFailed", "Couldn't export."));
    }
  };

  const reachable = k.total - k.skipped;
  const done = k.completed + k.failed;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ---- header ---- */}
      <div className="flex shrink-0 flex-wrap items-center gap-4 px-5 py-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("common.back", "Back")}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[#34507c] transition-colors hover:bg-white/70 dark:text-ink-dark-muted dark:hover:bg-white/10"
        >
          <ArrowLeft size={20} />
        </button>
        <span className={cn("flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[16px] font-display text-[22px] font-bold", avatarTone(c.name))}>{initials(c.name)}</span>
        <div className="min-w-0 flex-1 basis-[240px]">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="truncate font-display text-[22px] font-bold tracking-[-0.02em] text-ink dark:text-ink-dark">{c.name}</h2>
            <StatusPill status={campaignStatusTone[c.status]}>{campaignStatusLabel[c.status]}</StatusPill>
          </div>
          <p className="mt-0.5 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
            {c.client ? `${c.client} · ` : ""}
            {c.agentName ?? "—"}
            {c.status === "scheduled" && c.startAt ? ` · ${t("calls.campaignDetail.startsAt", "starts")} ${fmtDateTime(c.startAt)}` : ""}
          </p>
          {c.status === "running" && !c.windowOpenNow && (
            <p className="mt-0.5 text-[12.5px] text-[#b45309] dark:text-[#fcd34d]">
              {t("calls.campaignDetail.outsideWindow", "Outside the calling hours right now — it will continue by itself when they open.")}
            </p>
          )}
        </div>
        {k.total > 0 && (
          <button type="button" onClick={handleExport} className="flex h-11 items-center gap-2 rounded-[14px] border border-white bg-white/70 px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-white dark:border-white/10 dark:bg-white/10 dark:text-ink-dark">
            <Download size={16} /> {t("calls.campaignDetail.export", "Export CSV")}
          </button>
        )}
        {c.status === "draft" && (
          <button type="button" disabled={busy} onClick={() => run(() => startCampaign(c.id), t("calls.campaignDetail.startFailed", "Couldn't start the campaign."))} className={primaryButtonCls}>
            <Play size={16} /> {t("calls.campaignDetail.start", "Start campaign")}
          </button>
        )}
        {c.status === "running" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => pauseCampaign(c.id), t("calls.campaignDetail.pauseFailed", "Couldn't pause."))}
            className="flex h-11 items-center gap-2 rounded-[14px] border border-[#f59e0b]/55 bg-[#f59e0b]/10 px-5 text-[13.5px] font-semibold text-[#b45309] transition-all hover:bg-[#f59e0b]/20 dark:text-[#fcd34d]"
          >
            <Pause size={16} /> {t("calls.campaignDetail.pause", "Pause")}
          </button>
        )}
        {c.status === "paused" && (
          <button type="button" disabled={busy} onClick={() => run(() => resumeCampaign(c.id), t("calls.campaignDetail.resumeFailed", "Couldn't resume."))} className={primaryButtonCls}>
            <Play size={16} /> {t("calls.campaignDetail.resume", "Resume")}
          </button>
        )}
        {(c.status === "running" || c.status === "paused" || c.status === "scheduled") && (
          <button
            type="button"
            disabled={busy}
            onClick={handleStop}
            className="flex h-11 items-center gap-2 rounded-[14px] border border-[#ef4444]/55 bg-[#ef4444]/10 px-5 text-[13.5px] font-semibold text-[#dc2626] transition-all hover:border-white/50 hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] hover:text-white dark:border-[#f87171]/45 dark:text-[#fca5a5] dark:hover:text-white"
          >
            <Square size={15} /> {t("calls.campaignDetail.stop", "Stop")}
          </button>
        )}
        {canDelete(c.status) && (
          <button
            type="button"
            disabled={busy}
            onClick={handleDelete}
            className="flex h-11 items-center gap-2 rounded-[14px] border border-[#ef4444]/55 bg-[#ef4444]/10 px-5 text-[13.5px] font-semibold text-[#dc2626] transition-all hover:bg-[#ef4444]/20 dark:text-[#fca5a5]"
          >
            <Trash2 size={15} /> {t("calls.campaignDetail.delete", "Delete")}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mx-5 mb-3 rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-[13px] text-status-danger-text dark:text-status-danger">
          {error}
        </p>
      )}

      {/* ---- tabs ---- */}
      <div role="tablist" className="flex shrink-0 gap-2 border-b border-accent-violet-500/10 px-5 dark:border-white/10">
        {tabs.map((tabItem) => (
          <button
            key={tabItem}
            type="button"
            role="tab"
            aria-selected={tab === tabItem}
            onClick={() => setTab(tabItem)}
            className={cn(
              "relative px-4 py-3 text-[14px] font-semibold transition-colors",
              tab === tabItem ? "text-accent-blue-600 dark:text-accent-blue-300" : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
            )}
          >
            {t(tabKeys[tabItem], tabItem)}
            {tab === tabItem && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-accent-blue-500" />}
          </button>
        ))}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-5">
        {tab === "Overview" && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <InfoTile icon={Users} tone="blue" label={t("calls.campaignDetail.contacts", "Contacts")} value={k.total.toLocaleString()} />
              <InfoTile icon={PhoneCall} tone="blue" label={t("calls.campaignDetail.callsPlaced", "Calls Placed")} value={k.dialAttempts.toLocaleString()} />
              <InfoTile icon={BarChart3} tone="green" label={t("calls.campaignDetail.connectRate", "Connect Rate")} value={`${k.connectRatePct}%`} />
              <InfoTile icon={Clock} tone="blue" label={t("calls.campaignDetail.callingHours", "Calling Hours")} value={`${c.windowStart}–${c.windowEnd}`} small />
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.45fr_1fr]">
              <section className={cn(panelCls, "p-5")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[18px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("calls.campaignDetail.campaignProgress", "Campaign progress")}</h3>
                    <p className="mt-0.5 text-[13px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.progressHint", "Track the calling progress for this campaign.")}</p>
                  </div>
                  {c.status === "running" && (
                    <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted dark:text-ink-dark-muted">
                      <span className="h-2 w-2 rounded-full bg-status-success" />
                      <span className="font-semibold text-status-success-text dark:text-status-success">{t("calls.campaignDetail.live", "Live")}</span> · {t("calls.campaignDetail.updatesAuto", "updates automatically")}
                    </span>
                  )}
                </div>

                <div className="mt-5 flex items-center gap-4">
                  <div className="h-4 min-w-0 flex-1 overflow-hidden rounded-full bg-accent-blue-500/10 dark:bg-white/10">
                    <div className="h-full rounded-full bg-gradient-accent transition-all duration-500" style={{ width: `${k.progressPct}%` }} />
                  </div>
                  <span className="w-12 shrink-0 text-right font-display text-[18px] font-bold text-accent-blue-600 dark:text-accent-blue-300">{k.progressPct}%</span>
                </div>
                <p className="mt-2 text-[13px] text-ink-muted dark:text-ink-dark-muted">
                  {done.toLocaleString()} {t("calls.campaignDetail.of", "of")} {reachable.toLocaleString()} {t("calls.campaignDetail.contactsFinished", "callable contacts finished")}
                  {k.skipped > 0 ? ` · ${k.skipped} ${t("calls.campaignDetail.skippedWord", "skipped")}` : ""}
                </p>

                <div className={cn(panelCls, "mt-4 overflow-hidden")}>
                  <ProgressRow icon={CheckCircle2} iconCls="bg-status-success text-white" barCls="bg-status-success" label={t("calls.campaignDetail.reached", "Reached")} count={k.completed} total={k.total} />
                  <ProgressRow icon={XCircle} iconCls="bg-[#ef4444] text-white" barCls="bg-[#ef4444]" label={t("calls.campaignDetail.notReached", "Not reached")} count={k.failed} total={k.total} />
                  <ProgressRow icon={PhoneCall} iconCls="bg-accent-blue-500 text-white" barCls="bg-accent-blue-500" label={t("calls.campaignDetail.calling", "Calling now")} count={k.dialing} total={k.total} />
                  <ProgressRow icon={CircleDashed} iconCls="bg-[#8294b5] text-white" barCls="bg-[#8294b5]" label={t("calls.campaignDetail.waiting", "Waiting")} count={k.pending} total={k.total} />
                  <ProgressRow icon={ShieldOff} iconCls="bg-[#f59e0b] text-white" barCls="bg-[#f59e0b]" label={t("calls.campaignDetail.skipped", "Skipped")} count={k.skipped} total={k.total} last />
                </div>
              </section>

              <section className={cn(panelCls, "flex min-h-0 flex-col p-5")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[18px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("calls.campaignDetail.recentActivity", "Recent activity")}</h3>
                    <p className="mt-0.5 text-[13px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.recentHint", "Latest call activity in this campaign.")}</p>
                  </div>
                  {calls.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab("Call Log")}
                      className="flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] border border-white bg-white/80 px-3 text-[13px] font-semibold text-accent-blue-600 shadow-[0_4px_10px_rgba(37,99,235,0.08)] transition-colors hover:bg-white dark:border-white/10 dark:bg-white/10 dark:text-accent-blue-300"
                    >
                      {t("calls.campaignDetail.viewAll", "View All")} <ArrowRight size={14} />
                    </button>
                  )}
                </div>
                {calls.length === 0 ? (
                  <p className="py-10 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.noCallsPlaced", "No calls placed yet for this campaign.")}</p>
                ) : (
                  <ul className="mt-3 flex flex-col">
                    {calls.slice(0, 4).map((call) => {
                      const tone = dispositionStatus[call.disposition as keyof typeof dispositionStatus] ?? "neutral";
                      const Icon = toneIcon[tone];
                      return (
                        <li key={call.id} className="flex items-center gap-3 border-b border-accent-violet-500/[0.07] py-3 last:border-b-0 dark:border-white/[0.06]">
                          <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", toneTile[tone])}>
                            <Icon size={18} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] font-bold text-ink dark:text-ink-dark">{call.contactName ?? call.contactPhone ?? "—"}</p>
                            <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{fmtDateTime(call.startedAt)}</p>
                          </div>
                          <StatusPill status={tone}>{call.disposition}</StatusPill>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}

        {tab === "Contacts" && <ContactsTab campaignId={c.id} refreshKey={countersKey} />}

        {tab === "Call Log" && (
          <div className={cn(panelCls, "overflow-hidden")}>
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-3 border-b border-accent-violet-500/10 px-4 py-3 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted">
              <span>{t("calls.campaignDetail.contact", "Contact")}</span>
              <span>{t("calls.campaignDetail.when", "Time")}</span>
              <span>{t("calls.campaignDetail.duration", "Duration")}</span>
              <span>{t("calls.campaignDetail.dispositionColumn", "Disposition")}</span>
            </div>
            {calls.length === 0 ? (
              <p className="py-10 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.noCallsPlaced", "No calls placed yet for this campaign.")}</p>
            ) : (
              calls.map((call) => (
                <div
                  key={call.id}
                  className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-3 border-b border-accent-violet-500/[0.07] px-4 py-3 last:border-b-0 hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                >
                  <span className="flex min-w-0 items-center gap-2 text-[14px] font-bold text-ink dark:text-ink-dark">
                    <PhoneOutgoing size={15} className="shrink-0 text-accent-blue-500" aria-label="Outbound" />
                    <span className="truncate">{call.contactName ?? call.contactPhone ?? "—"}</span>
                  </span>
                  <span className="text-[13px] text-ink-muted dark:text-ink-dark-muted">{fmtDateTime(call.startedAt)}</span>
                  <span className="text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{fmtDuration(call.durationSec ?? 0)}</span>
                  <span>
                    <StatusPill status={dispositionStatus[call.disposition as keyof typeof dispositionStatus] ?? "neutral"}>{call.disposition}</StatusPill>
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "Settings" && <SettingsTab c={c} onSaved={(updated) => { setC(updated); onChanged?.(updated); }} />}
      </div>
    </div>
  );
}

/* ---------- contacts tab: real list, server-side filter + paging ---------- */

function ContactsTab({ campaignId, refreshKey }: { campaignId: string; refreshKey: string }) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("all");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ contacts: CampaignContact[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    listCampaignContacts(campaignId, { status, q: debounced, limit: pageSize, offset: (page - 1) * pageSize })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(extractErrorDetail(e) ?? "Couldn't load contacts.");
      });
    return () => {
      cancelled = true;
    };
  }, [campaignId, status, debounced, pageSize, page, refreshKey]);

  const total = data?.total ?? 0;
  const rows = data?.contacts ?? [];
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const cols = "minmax(0,2fr) minmax(0,1.5fr) minmax(0,1.1fr) minmax(0,0.7fr) minmax(0,1.6fr)";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="glass-pill flex h-11 min-w-[240px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t("calls.campaignDetail.searchContacts", "Search contacts by name or phone...")}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
          />
        </label>
        <GlassSelect
          ariaLabel={t("calls.campaignDetail.status", "Status")}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          className="w-[190px]"
          options={[
            { value: "all", label: t("calls.campaignDetail.allStatuses", "All statuses") },
            ...(Object.keys(contactStatusLabel) as (keyof typeof contactStatusLabel)[]).map((s) => ({ value: s, label: contactStatusLabel[s] })),
          ]}
        />
      </div>

      {error && (
        <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-[13px] text-status-danger-text dark:text-status-danger">
          {error}
        </p>
      )}

      <div className={cn(panelCls, "overflow-hidden")}>
        <div className="grid items-center gap-3 border-b border-accent-violet-500/10 px-4 py-3 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted" style={{ gridTemplateColumns: cols }}>
          <span>{t("calls.campaignDetail.name", "Name")}</span>
          <span>{t("calls.campaignDetail.phone", "Phone")}</span>
          <span>{t("calls.campaignDetail.status", "Status")}</span>
          <span>{t("calls.campaignDetail.attempts", "Tries")}</span>
          <span>{t("calls.campaignDetail.lastResult", "Last result")}</span>
        </div>
        {rows.length === 0 ? (
          <p className="py-10 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
            {data ? t("calls.campaignDetail.noContacts", "No contacts match.") : t("common.loading", "Loading…")}
          </p>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="grid items-center gap-3 border-b border-accent-violet-500/[0.07] px-4 py-3 last:border-b-0 hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]" style={{ gridTemplateColumns: cols }}>
              <div className="flex min-w-0 items-center gap-3">
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12.5px] font-bold", avatarTone(r.name))}>{initials(r.name)}</span>
                <div className="min-w-0">
                  <span className="block truncate text-[14px] font-bold text-ink dark:text-ink-dark">{r.name || "—"}</span>
                  {r.tags.length > 0 && <span className="block truncate text-[11.5px] text-ink-muted dark:text-ink-dark-muted">{r.tags.join(" · ")}</span>}
                </div>
              </div>
              <span className="truncate text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{r.phone}</span>
              <span>
                <StatusPill status={contactStatusTone[r.status]}>{contactStatusLabel[r.status]}</StatusPill>
              </span>
              <span className="text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{r.attempts}</span>
              <span className="truncate text-[13px] text-ink-muted dark:text-ink-dark-muted">
                {r.skipReason ? (skipReasonLabel[r.skipReason] ?? r.skipReason) : (r.lastDisposition ?? "—")}
              </span>
            </div>
          ))
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <p className="text-ink-muted dark:text-ink-dark-muted">
          {total === 0
            ? t("calls.campaignDetail.showingNone", "Showing 0 contacts")
            : `${t("calls.campaignDetail.showing", "Showing")} ${start + 1}–${start + rows.length} ${t("calls.campaignDetail.of", "of")} ${total} ${t("calls.campaignDetail.contactsLower", "contacts")}`}
        </p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPage(current - 1)} disabled={current <= 1} aria-label={t("common.previous", "Previous page")} className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40 dark:text-ink-dark">
            <ChevronLeft size={16} />
          </button>
          <span className="px-2 font-semibold text-ink dark:text-ink-dark">
            {current} / {pageCount}
          </span>
          <button type="button" onClick={() => setPage(current + 1)} disabled={current >= pageCount} aria-label={t("common.next", "Next page")} className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40 dark:text-ink-dark">
            <ChevronRight size={16} />
          </button>
          <GlassSelect
            up
            ariaLabel={t("calls.campaignDetail.rowsPerPage", "Rows per page")}
            value={String(pageSize)}
            onChange={(v) => {
              setPageSize(Number(v));
              setPage(1);
            }}
            className="w-[88px]"
            options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
          />
        </div>
      </div>
    </div>
  );
}

/* ---------- settings: read-only once running; editable while draft or paused ---------- */

function SettingsTab({ c, onSaved }: { c: Campaign; onSaved: (c: Campaign) => void }) {
  const t = useT();
  const editable = c.status === "draft" || c.status === "paused";
  const [start, setStart] = useState(c.windowStart);
  const [end, setEnd] = useState(c.windowEnd);
  const [conc, setConc] = useState(c.maxConcurrency);
  const [attempts, setAttempts] = useState(c.maxAttempts);
  const [delay, setDelay] = useState(c.retryDelayMinutes);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const updated = await updateCampaign(c.id, { windowStart: start, windowEnd: end, maxConcurrency: conc, maxAttempts: attempts, retryDelayMinutes: delay });
      onSaved(updated);
      setMsg({ ok: true, text: t("calls.campaignDetail.saved", "Saved.") });
    } catch (e) {
      setMsg({ ok: false, text: extractErrorDetail(e) ?? t("calls.campaignDetail.saveFailed", "Couldn't save.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cn(panelCls, "flex max-w-2xl flex-col px-5 py-2")}>
      <SettingRow label={t("calls.campaignDetail.agent", "Agent")} value={c.agentName ?? "—"} />
      <SettingRow
        label={t("calls.campaignDetail.audienceSetting", "Audience")}
        value={`${c.audienceSource === "csv" ? t("calls.campaignDetail.fromCsv", "Uploaded CSV (kept only in this campaign)") : (c.client ?? t("calls.campaignDetail.allClients", "All clients"))}${c.audienceTags.length ? ` · ${c.audienceTags.join(", ")}` : ""}`}
      />
      <SettingRow label={t("calls.campaignDetail.dndScrub", "Skip Do-Not-Disturb contacts")} value={c.skipDnd ? t("calls.campaignDetail.yes", "Yes") : t("calls.campaignDetail.no", "No")} />
      <SettingRow label={t("calls.campaignDetail.consentSetting", "Only contacts with consent")} value={c.requireConsent ? t("calls.campaignDetail.yes", "Yes") : t("calls.campaignDetail.no", "No")} />
      <SettingRow label={t("calls.campaignDetail.days", "Calling days")} value={c.windowDays.join(", ")} />
      <SettingRow label={t("calls.campaignDetail.timezone", "Timezone")} value={c.timezone} last={!editable} />

      {editable ? (
        <div className="flex flex-col gap-3 border-t border-accent-violet-500/10 py-4 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
              {t("calls.campaignDetail.callingHoursSetting", "Calling Hours")}
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
              <span>–</span>
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={inputCls} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
              {t("calls.campaignDetail.concurrency", "At the same time")}
              <input type="number" min={1} value={conc} onChange={(e) => setConc(Number(e.target.value) || 1)} className={cn(inputCls, "w-20")} />
            </label>
            <label className="flex items-center gap-2 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
              {t("calls.campaignDetail.maxAttempts", "Attempts")}
              <input type="number" min={1} max={5} value={attempts} onChange={(e) => setAttempts(Number(e.target.value) || 1)} className={cn(inputCls, "w-20")} />
            </label>
            <label className="flex items-center gap-2 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
              {t("calls.campaignDetail.retryDelay", "Retry after (min)")}
              <input type="number" min={1} value={delay} onChange={(e) => setDelay(Number(e.target.value) || 1)} className={cn(inputCls, "w-24")} />
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" disabled={saving} onClick={save} className={primaryButtonCls}>
              {saving ? t("common.saving", "Saving…") : t("common.save", "Save")}
            </button>
            {msg && (
              <span role="status" className={cn("text-[13px]", msg.ok ? "text-status-success-text dark:text-status-success" : "text-status-danger-text dark:text-status-danger")}>
                {msg.text}
              </span>
            )}
          </div>
        </div>
      ) : (
        <>
          <SettingRow label={t("calls.campaignDetail.callingHoursSetting", "Calling Hours")} value={`${c.windowStart} – ${c.windowEnd}`} />
          <SettingRow label={t("calls.campaignDetail.concurrency", "At the same time")} value={String(c.maxConcurrency)} />
          <SettingRow label={t("calls.campaignDetail.retries", "Retries")} value={`${c.maxAttempts} ${t("calls.campaignDetail.attemptsWord", "attempts")}, ${c.retryDelayMinutes} min`} last />
          <p className="border-t border-accent-violet-500/10 py-3 text-[12.5px] text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
            {c.status === "running" || c.status === "scheduled"
              ? t("calls.campaignDetail.readOnlyAfterLaunch", "Settings are read-only while the campaign is running. Pause it to make changes.")
              : t("calls.campaignDetail.readOnlyFinished", "This campaign has finished, so its settings can no longer be changed.")}
          </p>
        </>
      )}
    </div>
  );
}

/* ---------- small pieces ---------- */

function InfoTile({ icon: Icon, tone, label, value, small }: { icon: React.ElementType; tone: "blue" | "green"; label: string; value: string; small?: boolean }) {
  return (
    <div className={cn(panelCls, "flex items-center gap-4 p-4")}>
      <span
        className={cn(
          "flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl",
          tone === "green" ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success" : "bg-accent-blue-500/10 text-accent-blue-600 dark:text-accent-blue-300"
        )}
      >
        <Icon size={26} />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-ink-muted dark:text-ink-dark-muted">{label}</p>
        <p className={cn("font-display font-bold tracking-[-0.02em] text-ink dark:text-ink-dark", small ? "text-[17px] leading-tight" : "text-[26px] leading-none")}>{value}</p>
      </div>
    </div>
  );
}

function ProgressRow({
  icon: Icon,
  iconCls,
  barCls,
  label,
  count,
  total,
  last,
}: {
  icon: React.ElementType;
  iconCls: string;
  barCls: string;
  label: string;
  count: number;
  total: number;
  last?: boolean;
}) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  return (
    <div className={cn("flex items-center gap-4 px-4 py-3.5", !last && "border-b border-accent-violet-500/[0.07] dark:border-white/[0.06]")}>
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", iconCls)}>
        <Icon size={17} />
      </span>
      <span className="w-28 shrink-0 text-[14px] font-semibold text-ink dark:text-ink-dark">{label}</span>
      <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-accent-blue-500/10 dark:bg-white/10">
        <div className={cn("h-full rounded-full", barCls)} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-14 shrink-0 text-right text-[14px] font-bold text-ink dark:text-ink-dark">{count.toLocaleString()}</span>
      <span className="w-10 shrink-0 text-right text-[13px] text-ink-muted dark:text-ink-dark-muted">{pct}%</span>
    </div>
  );
}

function SettingRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-4 py-3.5 text-[14px]", !last && "border-b border-accent-violet-500/10 dark:border-white/10")}>
      <span className="text-ink-muted dark:text-ink-dark-muted">{label}</span>
      <span className="text-right font-semibold text-ink dark:text-ink-dark">{value}</span>
    </div>
  );
}
