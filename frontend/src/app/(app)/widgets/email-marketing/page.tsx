"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Plus, Send } from "lucide-react";
import {
  WidgetsPageHeader,
  ToolbarRow,
  ContentRegion,
  OrangeButton,
} from "@/features/widgets/components/widgets-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Modal } from "@/components/ui/modal";
import { contacts } from "@/features/calls/data/calls";
import {
  emailCampaigns as initialCampaigns,
  clients,
  type EmailCampaign,
  type CampaignStatus,
  type Client,
} from "@/features/widgets/data/widgets";
import { useT } from "@/lib/i18n/language-provider";

const statusPillStatus: Record<CampaignStatus, "neutral" | "info" | "success"> = {
  draft: "neutral",
  scheduled: "info",
  sent: "success",
};

const statusLabelMeta: Record<CampaignStatus, { key: string; fallback: string }> = {
  draft: { key: "widgets.emailMarketing.status.draft", fallback: "draft" },
  scheduled: { key: "widgets.emailMarketing.status.scheduled", fallback: "scheduled" },
  sent: { key: "widgets.emailMarketing.status.sent", fallback: "sent" },
};

const allTags = Array.from(new Set(contacts.flatMap((c) => c.tags))).sort();

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function fmtPct(v: number | null) {
  if (v === null) return "—";
  return `${Math.round(v * 100)}%`;
}

export default function EmailMarketingPage() {
  const t = useT();
  const [campaigns, setCampaigns] = useState<EmailCampaign[]>(initialCampaigns);
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | "all">("all");
  const [clientFilter, setClientFilter] = useState<Client | "all">("all");

  const [editing, setEditing] = useState<EmailCampaign | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftClient, setDraftClient] = useState<Client>(clients[0]);
  const [draftSubject, setDraftSubject] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftTag, setDraftTag] = useState<string>(allTags[0] ?? "");
  const [testSent, setTestSent] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleConfirmed, setScheduleConfirmed] = useState(false);

  const filtered = useMemo(
    () =>
      campaigns.filter((c) => {
        if (statusFilter !== "all" && c.status !== statusFilter) return false;
        if (clientFilter !== "all" && c.client !== clientFilter) return false;
        return true;
      }),
    [campaigns, statusFilter, clientFilter]
  );

  const audienceSize = (tag: string) => contacts.filter((c) => c.tags.includes(tag)).length;

  const openEditor = (c: EmailCampaign | null) => {
    setTestSent(false);
    if (c) {
      setEditing(c);
      setIsNew(false);
      setDraftName(c.name);
      setDraftClient(c.client);
      setDraftSubject(c.subject);
      setDraftBody(c.body);
      setDraftTag(c.audienceTag);
    } else {
      setEditing(null);
      setIsNew(true);
      setDraftName("");
      setDraftClient(clients[0]);
      setDraftSubject("");
      setDraftBody("");
      setDraftTag(allTags[0] ?? "");
    }
  };

  const closeEditor = () => {
    setEditing(null);
    setIsNew(false);
  };

  const persistDraft = (status: CampaignStatus, scheduledAt: string | null) => {
    if (editing) {
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === editing.id
            ? { ...c, name: draftName.trim(), client: draftClient, subject: draftSubject.trim(), body: draftBody, audienceTag: draftTag, status, scheduledAt }
            : c
        )
      );
    } else {
      const newCampaign: EmailCampaign = {
        id: `ec_${Date.now()}`,
        name: draftName.trim(),
        client: draftClient,
        status,
        subject: draftSubject.trim(),
        body: draftBody,
        audienceTag: draftTag,
        sentCount: 0,
        openRate: null,
        clickRate: null,
        scheduledAt,
      };
      setCampaigns((prev) => [newCampaign, ...prev]);
    }
  };

  const handleSaveDraft = () => {
    if (!draftName.trim() || !draftSubject.trim()) return;
    persistDraft("draft", null);
    closeEditor();
  };

  const handleSendTest = () => {
    setTestSent(true);
  };

  const openSchedule = () => {
    if (!draftName.trim() || !draftSubject.trim()) return;
    setScheduleDate("");
    setScheduleConfirmed(false);
    setScheduleOpen(true);
  };

  const confirmSchedule = () => {
    if (!scheduleDate) return;
    persistDraft("scheduled", new Date(scheduleDate).toISOString());
    setScheduleConfirmed(true);
  };

  const isValid = draftName.trim() && draftSubject.trim();

  // --- Composer view ---
  if (editing || isNew) {
    return (
      <>
        <WidgetsPageHeader title={isNew ? t("widgets.emailMarketing.newCampaign", "New Campaign") : editing!.name} subtitle={t("widgets.emailMarketing.editorSubtitle", "Widgets · Email Marketing")} />
        <ToolbarRow>
          <button
            onClick={closeEditor}
            className="flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <ArrowLeft size={15} /> {t("widgets.emailMarketing.backToList", "Back to Email Marketing")}
          </button>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={handleSendTest}
              disabled={!isValid}
              className="flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
            >
              <Send size={14} /> {t("widgets.emailMarketing.sendTest", "Send Test")}
            </button>
            <button
              onClick={handleSaveDraft}
              disabled={!isValid}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
            >
              {t("widgets.emailMarketing.saveDraft", "Save Draft")}
            </button>
            <OrangeButton onClick={openSchedule} disabled={!isValid}>
              {t("widgets.emailMarketing.schedule", "Schedule")}
            </OrangeButton>
          </div>
        </ToolbarRow>

        <ContentRegion className="px-6 py-5">
          {testSent && (
            <div className="mb-4 rounded-xl bg-accent-orange-50 px-4 py-3 text-sm text-accent-orange-700 dark:bg-accent-orange-500/10 dark:text-accent-orange-300">
              {t("widgets.emailMarketing.testEmailSent", "Test email sent to your inbox.")}
            </div>
          )}
          <div className="grid grid-cols-12 gap-5">
            {/* Composer — 6 span */}
            <div className="col-span-6 flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.emailMarketing.campaignName", "Campaign Name")}</label>
                  <input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={t("widgets.emailMarketing.campaignNamePlaceholder", "e.g. Fall Intake Deadline Reminder")}
                    className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.emailMarketing.client", "Client")}</label>
                  <ToolbarSelect
                    value={draftClient}
                    onChange={(v) => setDraftClient(v as Client)}
                    options={clients.map((c) => ({ label: c, value: c }))}
                    className="w-full [&>select]:w-full"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.emailMarketing.subject", "Subject")}</label>
                <input
                  value={draftSubject}
                  onChange={(e) => setDraftSubject(e.target.value)}
                  placeholder={t("widgets.emailMarketing.subjectPlaceholder", "Subject line…")}
                  className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.emailMarketing.body", "Body")}</label>
                <textarea
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  rows={14}
                  placeholder={t("widgets.emailMarketing.bodyPlaceholder", "Write the email body… supports {{first_name}} merge fields.")}
                  className="w-full resize-none rounded-xl bg-base px-3 py-2.5 text-sm leading-relaxed text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                />
              </div>
            </div>

            {/* Audience picker — 6 span */}
            <div className="col-span-6 flex flex-col gap-3 rounded-2xl border border-ink/10 bg-white p-4 dark:border-white/10 dark:bg-white/[0.02]">
              <p className="text-sm font-semibold text-ink dark:text-ink-dark">{t("widgets.emailMarketing.audience", "Audience")}</p>
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("widgets.emailMarketing.audienceHint", "Reuses the existing Contacts tag system — no separate segmentation is built for this page.")}
              </p>
              <ToolbarSelect
                value={draftTag}
                onChange={setDraftTag}
                options={allTags.map((tag) => ({ label: tag, value: tag }))}
                className="w-full [&>select]:w-full"
              />
              <div className="mt-1 rounded-xl bg-base px-3 py-2.5 text-sm text-ink dark:bg-base-dark dark:text-ink-dark">
                <span className="font-semibold">{audienceSize(draftTag)}</span> {audienceSize(draftTag) === 1 ? t("widgets.emailMarketing.contactSingular", "contact") : t("widgets.emailMarketing.contactPlural", "contacts")} {t("widgets.emailMarketing.tagged", "tagged")}{" "}
                <span className="font-medium">&ldquo;{draftTag}&rdquo;</span>
              </div>
              <Link
                href={`/calls/contacts?tag=${encodeURIComponent(draftTag)}`}
                className="flex items-center gap-1.5 text-xs font-medium text-accent-orange-600 hover:underline dark:text-accent-orange-400"
              >
                {t("widgets.emailMarketing.viewContacts", "View these contacts")} <ExternalLink size={12} />
              </Link>
            </div>
          </div>
        </ContentRegion>

        <Modal
          open={scheduleOpen}
          onClose={() => setScheduleOpen(false)}
          title={scheduleConfirmed ? t("widgets.emailMarketing.campaignScheduled", "Campaign Scheduled") : t("widgets.emailMarketing.scheduleSend", "Schedule Send")}
          subtitle={draftName || undefined}
          width="max-w-md"
          footer={
            scheduleConfirmed ? (
              <button
                onClick={() => {
                  setScheduleOpen(false);
                  closeEditor();
                }}
                className="rounded-xl bg-gradient-widgets px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 dark:shadow-none"
              >
                {t("widgets.emailMarketing.done", "Done")}
              </button>
            ) : (
              <>
                <button
                  onClick={() => setScheduleOpen(false)}
                  className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark"
                >
                  {t("common.cancel", "Cancel")}
                </button>
                <OrangeButton onClick={confirmSchedule} disabled={!scheduleDate}>
                  {t("widgets.emailMarketing.confirmSchedule", "Confirm Schedule")}
                </OrangeButton>
              </>
            )
          }
        >
          {scheduleConfirmed ? (
            <p className="text-sm text-ink dark:text-ink-dark">
              {t("widgets.emailMarketing.willSendTo", "This will send to")} <span className="font-semibold">{audienceSize(draftTag)} {t("widgets.emailMarketing.contactPlural", "contacts")}</span> {t("widgets.emailMarketing.tagged", "tagged")} &ldquo;{draftTag}&rdquo; {t("widgets.emailMarketing.on", "on")}{" "}
              <span className="font-semibold">{fmtDate(new Date(scheduleDate).toISOString())}</span>.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
                {t("widgets.emailMarketing.sendsToPrefix", "This sends to")} <span className="font-semibold text-ink dark:text-ink-dark">{audienceSize(draftTag)} {t("widgets.emailMarketing.realContacts", "real contacts")}</span>. {t("widgets.emailMarketing.confirmDateHint", "Confirm the date before scheduling.")}
              </p>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.emailMarketing.sendDate", "Send Date")}</label>
                <input
                  type="date"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                />
              </div>
            </div>
          )}
        </Modal>
      </>
    );
  }

  // --- List view ---
  return (
    <>
      <WidgetsPageHeader title={t("widgets.emailMarketing.title", "Email Marketing")} subtitle={t("widgets.title", "Widgets")} />

      <ToolbarRow>
        <ToolbarSelect
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as CampaignStatus | "all")}
          options={[
            { label: t("widgets.emailMarketing.allStatuses", "All statuses"), value: "all" },
            { label: t("widgets.emailMarketing.status.draft", "Draft"), value: "draft" },
            { label: t("widgets.emailMarketing.status.scheduled", "Scheduled"), value: "scheduled" },
            { label: t("widgets.emailMarketing.status.sent", "Sent"), value: "sent" },
          ]}
        />
        <ToolbarSelect
          value={clientFilter}
          onChange={(v) => setClientFilter(v as Client | "all")}
          options={[{ label: t("widgets.emailMarketing.allClients", "All clients"), value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <div className="ml-auto">
          <OrangeButton onClick={() => openEditor(null)}>
            <Plus size={14} /> {t("widgets.emailMarketing.newCampaign", "New Campaign")}
          </OrangeButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[22%]" />
            <col className="w-[14%]" />
            <col className="w-[10%]" />
            <col className="w-[14%]" />
            <col className="w-[10%]" />
            <col className="w-[10%]" />
            <col className="w-[10%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.client", "Client")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.status", "Status")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.audience", "Audience")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.sent", "Sent")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.openRate", "Open Rate")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.clickRate", "Click Rate")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.emailMarketing.table.scheduled", "Scheduled")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr
                key={c.id}
                onClick={() => openEditor(c)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-orange-50/40 dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={c.name}>
                  {c.name}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.client}</td>
                <td className="px-3 py-2.5">
                  <StatusPill status={statusPillStatus[c.status]}>{t(statusLabelMeta[c.status].key, statusLabelMeta[c.status].fallback)}</StatusPill>
                </td>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <Link
                    href={`/calls/contacts?tag=${encodeURIComponent(c.audienceTag)}`}
                    className="inline-flex items-center gap-1 rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:bg-accent-orange-50 hover:text-accent-orange-700 dark:bg-white/5 dark:text-ink-dark-muted dark:hover:bg-accent-orange-500/15 dark:hover:text-accent-orange-300"
                  >
                    {c.audienceTag}
                  </Link>
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.sentCount.toLocaleString()}</td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtPct(c.openRate)}</td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtPct(c.clickRate)}</td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtDate(c.scheduledAt)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  {t("widgets.emailMarketing.noResults", "No campaigns match this filter.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>
    </>
  );
}
