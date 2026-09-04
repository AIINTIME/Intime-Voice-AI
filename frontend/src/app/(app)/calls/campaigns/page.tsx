"use client";

import { useMemo, useState } from "react";
import { Pause, Play, Plus, Eye } from "lucide-react";
import { CallsPageHeader, ToolbarRow, ContentRegion } from "@/features/calls/components/calls-shell";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { CampaignWizard } from "@/features/calls/components/campaign-wizard";
import { CampaignDetailView } from "@/features/calls/components/campaign-detail-view";
import { campaigns, campaignStatusLabel, campaignStatusTone, clients, type Campaign, type CampaignStatus } from "@/features/calls/data/calls";
import { useT } from "@/lib/i18n/language-provider";

type View = { mode: "list" } | { mode: "create" } | { mode: "detail"; campaign: Campaign };

const statusOptions: CampaignStatus[] = ["draft", "scheduled", "running", "paused", "completed"];

export default function CampaignsPage() {
  const t = useT();
  const [view, setView] = useState<View>({ mode: "list" });
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [client, setClient] = useState<string>("all");

  const filtered = useMemo(() => {
    return campaigns.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (client !== "all" && c.client !== client) return false;
      return true;
    });
  }, [statusFilter, client]);

  return (
    <>
      <CallsPageHeader title={t("calls.campaigns.title", "Outbound Campaigns")} subtitle={t("calls.sectionLabel", "Calls")} />

      {view.mode === "list" && (
        <>
          <ToolbarRow>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
              >
                <option value="all">{t("calls.campaigns.allStatuses", "All Statuses")}</option>
                {statusOptions.map((s) => (
                  <option key={s} value={s}>
                    {campaignStatusLabel[s]}
                  </option>
                ))}
              </select>
              <select
                value={client}
                onChange={(e) => setClient(e.target.value)}
                className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
              >
                <option value="all">{t("calls.campaigns.allClients", "All Clients")}</option>
                {clients.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="ml-auto">
              <ToolbarButton variant="primary" onClick={() => setView({ mode: "create" })}>
                <Plus size={14} /> {t("calls.campaigns.createCampaign", "Create Campaign")}
              </ToolbarButton>
            </div>
          </ToolbarRow>

          <ContentRegion>
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[20%]" />
                <col className="w-[11%]" />
                <col className="w-[14%]" />
                <col className="w-[9%]" />
                <col className="w-[15%]" />
                <col className="w-[11%]" />
                <col className="w-[14%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-[#0D111C]/95">
                <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                  <th className="px-6 py-3 font-medium">{t("calls.campaigns.columns.name", "Name")}</th>
                  <th className="px-3 py-3 font-medium">{t("calls.campaigns.columns.status", "Status")}</th>
                  <th className="px-3 py-3 font-medium">{t("calls.campaigns.columns.client", "Client")}</th>
                  <th className="px-3 py-3 font-medium">{t("calls.campaigns.columns.contacts", "Contacts")}</th>
                  <th className="px-3 py-3 font-medium">{t("calls.campaigns.columns.progress", "Progress")}</th>
                  <th className="px-3 py-3 font-medium">{t("calls.campaigns.columns.connectRate", "Connect Rate")}</th>
                  <th className="px-3 py-3 font-medium">{t("calls.campaigns.columns.scheduled", "Scheduled")}</th>
                  <th className="px-6 py-3 text-right font-medium">{t("calls.campaigns.columns.action", "Action")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const progress = c.contactsTotal ? Math.round((c.callsPlaced / c.contactsTotal) * 100) : 0;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setView({ mode: "detail", campaign: c })}
                      className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-blue-50/50 dark:border-white/10 dark:hover:bg-white/5"
                    >
                      <td className="truncate px-6 py-2.5 font-medium text-ink dark:text-ink-dark">{c.name}</td>
                      <td className="px-3 py-2.5">
                        <StatusPill status={campaignStatusTone[c.status]}>{campaignStatusLabel[c.status]}</StatusPill>
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.client}</td>
                      <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.contactsTotal}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-ink/10 dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-gradient-accent"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <span className="shrink-0 text-xs text-ink-muted dark:text-ink-dark-muted">{progress}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.connectRate}%</td>
                      <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.callingHours}</td>
                      <td className="px-6 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {c.status === "running" && (
                            <button title={t("calls.campaigns.actions.pause", "Pause")} className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10">
                              <Pause size={14} />
                            </button>
                          )}
                          {c.status === "paused" && (
                            <button title={t("calls.campaigns.actions.resume", "Resume")} className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10">
                              <Play size={14} />
                            </button>
                          )}
                          <button
                            title={t("calls.campaigns.actions.view", "View")}
                            onClick={() => setView({ mode: "detail", campaign: c })}
                            className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10"
                          >
                            <Eye size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ContentRegion>
        </>
      )}

      {view.mode === "create" && (
        <ContentRegion className="overflow-hidden">
          <CampaignWizard onLaunch={() => setView({ mode: "list" })} onCancel={() => setView({ mode: "list" })} />
        </ContentRegion>
      )}

      {view.mode === "detail" && (
        <ContentRegion className="overflow-hidden">
          <CampaignDetailView campaign={view.campaign} onBack={() => setView({ mode: "list" })} />
        </ContentRegion>
      )}
    </>
  );
}
