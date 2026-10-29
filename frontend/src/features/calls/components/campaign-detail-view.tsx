"use client";

import { useState } from "react";
import { ArrowLeft, Pause, Play, PhoneIncoming, PhoneOutgoing } from "lucide-react";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import {
  campaigns,
  campaignStatusLabel,
  campaignStatusTone,
  contacts,
  calls,
  dispositionStatus,
  fmtDuration,
  type Campaign,
} from "@/features/calls/data/calls";
import { useT } from "@/lib/i18n/language-provider";

const tabs = ["Overview", "Contacts", "Call Log", "Settings"] as const;
type Tab = (typeof tabs)[number];

const tabKeys: Record<Tab, string> = {
  "Overview": "calls.campaignDetail.tabs.overview",
  "Contacts": "calls.campaignDetail.tabs.contacts",
  "Call Log": "calls.campaignDetail.tabs.callLog",
  "Settings": "calls.campaignDetail.tabs.settings",
};

export function CampaignDetailView({ campaign, onBack }: { campaign: Campaign; onBack: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("Overview");

  const scopedContacts = contacts.filter((c) => c.client === campaign.client).slice(0, campaign.contactsTotal > 20 ? 15 : campaign.contactsTotal);
  const scopedCalls = calls.filter((c) => c.campaignId === campaign.id);
  const progress = campaign.contactsTotal ? Math.round((campaign.callsPlaced / campaign.contactsTotal) * 100) : 0;

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-ink/10 px-6 py-4 dark:border-white/10">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10"
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <h2 className="font-display text-base font-bold text-ink dark:text-ink-dark">{campaign.name}</h2>
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{campaign.client} · {campaign.agent}</p>
          </div>
          <StatusPill status={campaignStatusTone[campaign.status]}>{campaignStatusLabel[campaign.status]}</StatusPill>
        </div>
        {campaign.status === "running" && (
          <ToolbarButton variant="secondary">
            <Pause size={14} /> {t("calls.campaignDetail.pause", "Pause")}
          </ToolbarButton>
        )}
        {campaign.status === "paused" && (
          <ToolbarButton variant="primary">
            <Play size={14} /> {t("calls.campaignDetail.resume", "Resume")}
          </ToolbarButton>
        )}
      </div>

      <div className="flex shrink-0 gap-1 border-b border-ink/10 px-6 dark:border-white/10">
        {tabs.map((tabItem) => (
          <button
            key={tabItem}
            onClick={() => setTab(tabItem)}
            className={`relative px-3 py-2.5 text-sm font-medium transition-colors ${
              tab === tabItem ? "text-accent-blue-600 dark:text-accent-blue-400" : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
            }`}
          >
            {t(tabKeys[tabItem], tabItem)}
            {tab === tabItem && <span className="absolute inset-x-3 -bottom-[1px] h-0.5 rounded-full bg-accent-blue-500" />}
          </button>
        ))}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-6">
        {tab === "Overview" && (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-4 gap-4">
              <StatBlock label={t("calls.campaignDetail.contacts", "Contacts")} value={String(campaign.contactsTotal)} />
              <StatBlock label={t("calls.campaignDetail.callsPlaced", "Calls Placed")} value={String(campaign.callsPlaced)} />
              <StatBlock label={t("calls.campaignDetail.connectRate", "Connect Rate")} value={`${campaign.connectRate}%`} />
              <StatBlock label={t("calls.campaignDetail.callingHours", "Calling Hours")} value={campaign.callingHours} />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-ink dark:text-ink-dark">{t("calls.campaignDetail.progress", "Progress")}</span>
                <span className="text-ink-muted dark:text-ink-dark-muted">{progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-ink/10 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-accent transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              {campaign.status === "running" && (
                <p className="mt-1 text-[11px] text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignDetail.liveUpdates", "Live · updates via WebSocket")}</p>
              )}
            </div>
          </div>
        )}

        {tab === "Contacts" && (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="py-2 pr-4 font-medium">{t("calls.campaignDetail.name", "Name")}</th>
                <th className="py-2 pr-4 font-medium">{t("calls.campaignDetail.phone", "Phone")}</th>
                <th className="py-2 font-medium">{t("calls.campaignDetail.dnd", "DND")}</th>
              </tr>
            </thead>
            <tbody>
              {scopedContacts.map((c) => (
                <tr key={c.id} className="border-b border-ink/10 dark:border-white/10">
                  <td className="py-2 pr-4 font-medium text-ink dark:text-ink-dark">{c.name}</td>
                  <td className="py-2 pr-4 text-ink-muted dark:text-ink-dark-muted">{c.phone}</td>
                  <td className="py-2">
                    <StatusPill status={c.dndStatus === "clear" ? "success" : "danger"}>{c.dndStatus}</StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === "Call Log" && (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="py-2 pr-4 font-medium">{t("calls.campaignDetail.contact", "Contact")}</th>
                <th className="py-2 pr-4 font-medium">{t("calls.campaignDetail.direction", "Direction")}</th>
                <th className="py-2 pr-4 font-medium">{t("calls.campaignDetail.duration", "Duration")}</th>
                <th className="py-2 font-medium">{t("calls.campaignDetail.dispositionColumn", "Disposition")}</th>
              </tr>
            </thead>
            <tbody>
              {scopedCalls.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-ink-muted dark:text-ink-dark-muted">
                    {t("calls.campaignDetail.noCallsPlaced", "No calls placed yet for this campaign.")}
                  </td>
                </tr>
              ) : (
                scopedCalls.map((c) => (
                  <tr key={c.id} className="border-b border-ink/10 dark:border-white/10">
                    <td className="py-2 pr-4 font-medium text-ink dark:text-ink-dark">{c.contactName}</td>
                    <td className="py-2 pr-4">
                      {c.direction === "inbound" ? (
                        <PhoneIncoming size={14} className="text-status-success" />
                      ) : (
                        <PhoneOutgoing size={14} className="text-accent-blue-500" />
                      )}
                    </td>
                    <td className="py-2 pr-4 text-ink-muted dark:text-ink-dark-muted">
                      {c.disposition === "no_answer" ? "—" : fmtDuration(c.durationSec)}
                    </td>
                    <td className="py-2">
                      <StatusPill status={dispositionStatus[c.disposition]}>{c.disposition}</StatusPill>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === "Settings" && (
          <div className="flex max-w-lg flex-col gap-3">
            <SettingRow label={t("calls.campaignDetail.agent", "Agent")} value={campaign.agent} />
            <SettingRow label={t("calls.campaignDetail.promptVersion", "Prompt Version")} value={campaign.promptVersion} />
            <SettingRow label={t("calls.campaignDetail.callingHoursSetting", "Calling Hours")} value={campaign.callingHours} />
            <SettingRow
              label={t("calls.campaignDetail.dndScrub", "DND Scrub")}
              value={campaign.ddndScrubbed ? t("calls.campaignDetail.confirmed", "Confirmed") : t("calls.campaignDetail.notConfirmed", "Not confirmed")}
            />
            {campaign.status !== "draft" && (
              <p className="mt-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("calls.campaignDetail.readOnlyAfterLaunch", "Settings are read-only after launch. Pause the campaign to make changes.")}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function StatBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
      <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{label}</p>
      <p className="font-display text-lg font-bold text-ink dark:text-ink-dark">{value}</p>
    </div>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-ink/10 py-2 text-sm dark:border-white/10">
      <span className="text-ink-muted dark:text-ink-dark-muted">{label}</span>
      <span className="font-medium text-ink dark:text-ink-dark">{value}</span>
    </div>
  );
}
