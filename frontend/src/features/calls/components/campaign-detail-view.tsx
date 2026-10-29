"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock,
  PhoneCall,
  PhoneForwarded,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Pause,
  Play,
  Search,
  Users,
  Voicemail,
} from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { GlassSelect, primaryButtonCls } from "@/features/telephony/components/telephony-ui";
import { avatarTone } from "@/features/calls/lib/tones";
import {
  campaignStatusLabel,
  campaignStatusTone,
  contacts,
  calls,
  dispositionStatus,
  fmtDateTime,
  fmtDuration,
  type Campaign,
  type CampaignStatus,
} from "@/features/calls/data/calls";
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

const panelCls = "rounded-[18px] border border-white bg-white/45 dark:border-white/10 dark:bg-white/[0.03]";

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
  onStatusChange,
}: {
  campaign: Campaign;
  onBack: () => void;
  onStatusChange?: (status: CampaignStatus) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("Overview");

  const scopedContacts = useMemo(
    () => contacts.filter((c) => c.client === campaign.client).slice(0, campaign.contactsTotal > 20 ? 15 : campaign.contactsTotal),
    [campaign]
  );
  const scopedCalls = useMemo(
    () => calls.filter((c) => c.campaignId === campaign.id).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [campaign.id]
  );
  const progress = campaign.contactsTotal ? Math.round((campaign.callsPlaced / campaign.contactsTotal) * 100) : 0;
  const pending = Math.max(0, campaign.contactsTotal - campaign.callsPlaced);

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
        <span className={cn("flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[16px] font-display text-[22px] font-bold", avatarTone(campaign.name))}>
          {initials(campaign.name)}
        </span>
        <div className="min-w-0 flex-1 basis-[240px]">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="truncate font-display text-[22px] font-bold tracking-[-0.02em] text-ink dark:text-ink-dark">{campaign.name}</h2>
            <StatusPill status={campaignStatusTone[campaign.status]}>{campaignStatusLabel[campaign.status]}</StatusPill>
          </div>
          <p className="mt-0.5 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
            {campaign.client} · {campaign.agent}
          </p>
        </div>
        {campaign.status === "running" && (
          <button
            type="button"
            onClick={() => onStatusChange?.("paused")}
            className="flex h-11 items-center gap-2 rounded-[14px] border border-[#ef4444]/55 bg-[#ef4444]/10 px-5 text-[13.5px] font-semibold text-[#dc2626] transition-all hover:border-white/50 hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] hover:text-white hover:shadow-[0_10px_22px_rgba(239,68,68,0.32)] dark:border-[#f87171]/45 dark:text-[#fca5a5] dark:hover:text-white"
          >
            <Pause size={16} /> {t("calls.campaignDetail.pause", "Pause")}
          </button>
        )}
        {campaign.status === "paused" && (
          <button type="button" onClick={() => onStatusChange?.("running")} className={primaryButtonCls}>
            <Play size={16} /> {t("calls.campaignDetail.resume", "Resume")}
          </button>
        )}
      </div>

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
              <InfoTile icon={Users} tone="blue" label={t("calls.campaignDetail.contacts", "Contacts")} value={campaign.contactsTotal.toLocaleString()} />
              <InfoTile icon={PhoneCall} tone="blue" label={t("calls.campaignDetail.callsPlaced", "Calls Placed")} value={campaign.callsPlaced.toLocaleString()} />
              <InfoTile icon={BarChart3} tone="green" label={t("calls.campaignDetail.connectRate", "Connect Rate")} value={`${campaign.connectRate}%`} />
              <InfoTile icon={Clock} tone="blue" label={t("calls.campaignDetail.callingHours", "Calling Hours")} value={campaign.callingHours} small />
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.45fr_1fr]">
              {/* progress */}
              <section className={cn(panelCls, "p-5")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[18px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("calls.campaignDetail.campaignProgress", "Campaign progress")}</h3>
                    <p className="mt-0.5 text-[13px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.progressHint", "Track the calling progress for this campaign.")}</p>
                  </div>
                  {campaign.status === "running" && (
                    <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted dark:text-ink-dark-muted">
                      <span className="h-2 w-2 rounded-full bg-status-success" />
                      <span className="font-semibold text-status-success-text dark:text-status-success">{t("calls.campaignDetail.live", "Live")}</span> · {t("calls.campaignDetail.updatesAuto", "updates automatically")}
                    </span>
                  )}
                </div>

                <div className="mt-5 flex items-center gap-4">
                  <div className="h-4 min-w-0 flex-1 overflow-hidden rounded-full bg-accent-blue-500/10 dark:bg-white/10">
                    <div className="h-full rounded-full bg-gradient-accent transition-all duration-500" style={{ width: `${progress}%` }} />
                  </div>
                  <span className="w-12 shrink-0 text-right font-display text-[18px] font-bold text-accent-blue-600 dark:text-accent-blue-300">{progress}%</span>
                </div>
                <p className="mt-2 text-[13px] text-ink-muted dark:text-ink-dark-muted">
                  {campaign.callsPlaced.toLocaleString()} {t("calls.campaignDetail.of", "of")} {campaign.contactsTotal.toLocaleString()} {t("calls.campaignDetail.contactsReached", "contacts reached")}
                </p>

                <div className={cn(panelCls, "mt-4 overflow-hidden")}>
                  <ProgressRow icon={CheckCircle2} iconCls="bg-status-success text-white" barCls="bg-status-success" label={t("calls.campaignDetail.completed", "Completed")} count={campaign.callsPlaced} total={campaign.contactsTotal} />
                  <ProgressRow icon={CircleDashed} iconCls="bg-[#8294b5] text-white" barCls="bg-[#8294b5]" label={t("calls.campaignDetail.pending", "Pending")} count={pending} total={campaign.contactsTotal} last />
                </div>
              </section>

              {/* recent activity */}
              <section className={cn(panelCls, "flex min-h-0 flex-col p-5")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[18px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("calls.campaignDetail.recentActivity", "Recent activity")}</h3>
                    <p className="mt-0.5 text-[13px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.recentHint", "Latest call activity in this campaign.")}</p>
                  </div>
                  {scopedCalls.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab("Call Log")}
                      className="flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] border border-white bg-white/80 px-3 text-[13px] font-semibold text-accent-blue-600 shadow-[0_4px_10px_rgba(37,99,235,0.08)] transition-colors hover:bg-white dark:border-white/10 dark:bg-white/10 dark:text-accent-blue-300"
                    >
                      {t("calls.campaignDetail.viewAll", "View All")} <ArrowRight size={14} />
                    </button>
                  )}
                </div>
                {scopedCalls.length === 0 ? (
                  <p className="py-10 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.noCallsPlaced", "No calls placed yet for this campaign.")}</p>
                ) : (
                  <ul className="mt-3 flex flex-col">
                    {scopedCalls.slice(0, 4).map((c) => {
                      const tone = dispositionStatus[c.disposition] ?? "neutral";
                      const Icon = toneIcon[tone];
                      return (
                        <li key={c.id} className="flex items-center gap-3 border-b border-accent-violet-500/[0.07] py-3 last:border-b-0 dark:border-white/[0.06]">
                          <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", toneTile[tone])}>
                            <Icon size={18} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] font-bold text-ink dark:text-ink-dark">{c.contactName}</p>
                            <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{fmtDateTime(c.timestamp)}</p>
                          </div>
                          <StatusPill status={tone}>{c.disposition}</StatusPill>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}

        {tab === "Contacts" && <ContactsTab contacts={scopedContacts} />}

        {tab === "Call Log" && (
          <div className={cn(panelCls, "overflow-hidden")}>
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-3 border-b border-accent-violet-500/10 px-4 py-3 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted">
              <span>{t("calls.campaignDetail.contact", "Contact")}</span>
              <span>{t("calls.campaignDetail.direction", "Direction")}</span>
              <span>{t("calls.campaignDetail.duration", "Duration")}</span>
              <span>{t("calls.campaignDetail.dispositionColumn", "Disposition")}</span>
            </div>
            {scopedCalls.length === 0 ? (
              <p className="py-10 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.noCallsPlaced", "No calls placed yet for this campaign.")}</p>
            ) : (
              scopedCalls.map((c) => (
                <div
                  key={c.id}
                  className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-3 border-b border-accent-violet-500/[0.07] px-4 py-3 last:border-b-0 hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                >
                  <span className="truncate text-[14px] font-bold text-ink dark:text-ink-dark">{c.contactName}</span>
                  <span>
                    {c.direction === "inbound" ? (
                      <PhoneIncoming size={16} className="text-status-success" aria-label="Inbound" />
                    ) : (
                      <PhoneOutgoing size={16} className="text-accent-blue-500" aria-label="Outbound" />
                    )}
                  </span>
                  <span className="text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{fmtDuration(c.durationSec)}</span>
                  <span>
                    <StatusPill status={dispositionStatus[c.disposition] ?? "neutral"}>{c.disposition}</StatusPill>
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "Settings" && (
          <div className={cn(panelCls, "flex max-w-2xl flex-col px-5 py-2")}>
            <SettingRow label={t("calls.campaignDetail.agent", "Agent")} value={campaign.agent} />
            <SettingRow label={t("calls.campaignDetail.promptVersion", "Prompt Version")} value={campaign.promptVersion} />
            <SettingRow label={t("calls.campaignDetail.callingHoursSetting", "Calling Hours")} value={campaign.callingHours} />
            <SettingRow
              label={t("calls.campaignDetail.dndScrub", "DND Scrub")}
              value={campaign.ddndScrubbed ? t("calls.campaignDetail.confirmed", "Confirmed") : t("calls.campaignDetail.notConfirmed", "Not confirmed")}
              last
            />
            {campaign.status !== "draft" && (
              <p className="border-t border-accent-violet-500/10 py-3 text-[12.5px] text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                {t("calls.campaignDetail.readOnlyAfterLaunch", "Settings are read-only after launch. Pause the campaign to make changes.")}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- contacts tab: name, phone and DND only ---------- */

function ContactsTab({ contacts: list }: { contacts: (typeof contacts)[number][] }) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [dnd, setDnd] = useState("all");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return list.filter((c) => {
      if (dnd !== "all" && c.dndStatus !== dnd) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q) || (digits.length > 0 && c.phone.replace(/\D/g, "").includes(digits));
    });
  }, [list, search, dnd]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);
  const cols = "minmax(0,2fr) minmax(0,1.5fr) minmax(0,1fr)";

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
          ariaLabel={t("calls.campaignDetail.dnd", "DND")}
          value={dnd}
          onChange={(v) => {
            setDnd(v);
            setPage(1);
          }}
          className="w-[170px]"
          options={[
            { value: "all", label: t("calls.campaignDetail.allDnd", "All DND") },
            { value: "clear", label: t("calls.campaignDetail.dndClear", "Clear") },
            { value: "flagged", label: t("calls.campaignDetail.dndFlagged", "Flagged") },
          ]}
        />
      </div>

      <div className={cn(panelCls, "overflow-hidden")}>
        <div className="grid items-center gap-3 border-b border-accent-violet-500/10 px-4 py-3 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted" style={{ gridTemplateColumns: cols }}>
          <span>{t("calls.campaignDetail.name", "Name")}</span>
          <span>{t("calls.campaignDetail.phone", "Phone")}</span>
          <span>{t("calls.campaignDetail.dnd", "DND")}</span>
        </div>
        {rows.length === 0 ? (
          <p className="py-10 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.noContacts", "No contacts match.")}</p>
        ) : (
          rows.map((c) => (
            <div
              key={c.id}
              className="grid items-center gap-3 border-b border-accent-violet-500/[0.07] px-4 py-3 last:border-b-0 hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
              style={{ gridTemplateColumns: cols }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12.5px] font-bold", avatarTone(c.name))}>{initials(c.name)}</span>
                <span className="truncate text-[14px] font-bold text-ink dark:text-ink-dark">{c.name}</span>
              </div>
              <span className="truncate text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{c.phone}</span>
              <span>
                <StatusPill status={c.dndStatus === "clear" ? "success" : "danger"}>{c.dndStatus}</StatusPill>
              </span>
            </div>
          ))
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <p className="text-ink-muted dark:text-ink-dark-muted">
          {filtered.length === 0
            ? t("calls.campaignDetail.showingNone", "Showing 0 contacts")
            : `${t("calls.campaignDetail.showing", "Showing")} ${start + 1}–${start + rows.length} ${t("calls.campaignDetail.of", "of")} ${filtered.length} ${t("calls.campaignDetail.contactsLower", "contacts")}`}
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
                n === current ? "border border-white/35 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(37,99,235,0.3)]" : "glass-pill text-ink dark:text-ink-dark"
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
          <span className="ml-2 text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.rowsPerPage", "Rows per page")}</span>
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

/* ---------- small pieces ---------- */

function InfoTile({ icon: Icon, tone, label, value, small }: { icon: React.ElementType; tone: "blue" | "green"; label: string; value: string; small?: boolean }) {
  return (
    <div className={cn(panelCls, "flex items-center gap-4 p-4")}>
      <span
        className={cn(
          "flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl",
          tone === "green"
            ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
            : "bg-accent-blue-500/10 text-accent-blue-600 dark:text-accent-blue-300"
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
      <span className="w-24 shrink-0 text-[14px] font-semibold text-ink dark:text-ink-dark">{label}</span>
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
      <span className="font-semibold text-ink dark:text-ink-dark">{value}</span>
    </div>
  );
}
