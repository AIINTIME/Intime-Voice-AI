"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, MoreVertical, Plus, Send, X } from "lucide-react";
import {
  DevelopersPageHeader,
  ToolbarRow,
  ContentRegion,
  CyanButton,
  CodeBlock,
  ScopeChip,
} from "@/features/developers/components/developers-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Modal } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { useT } from "@/lib/i18n/language-provider";
import {
  webhookSubscriptions as initialSubscriptions,
  webhookDeliveries,
  webhookEventGroups,
  fmtRelative,
  fmtDateTime,
  type WebhookSubscription,
  type WebhookStatus,
  type WebhookEventType,
} from "@/features/developers/data/developers";

const statusTone: Record<WebhookStatus, "success" | "neutral" | "danger"> = {
  active: "success",
  paused: "neutral",
  failing: "danger",
};

export default function WebhooksPage() {
  const t = useT();

  const statusFilters: { value: WebhookStatus | "all"; label: string }[] = [
    { value: "all", label: t("developers.webhooks.status.all", "All statuses") },
    { value: "active", label: t("developers.webhooks.status.active", "Active") },
    { value: "paused", label: t("developers.webhooks.status.paused", "Paused") },
    { value: "failing", label: t("developers.webhooks.status.failing", "Failing") },
  ];

  const statusLabel: Record<WebhookStatus, string> = {
    active: t("developers.webhooks.status.active", "Active"),
    paused: t("developers.webhooks.status.paused", "Paused"),
    failing: t("developers.webhooks.status.failing", "Failing"),
  };

  const [subs, setSubs] = useState<WebhookSubscription[]>(initialSubscriptions);
  const [statusFilter, setStatusFilter] = useState<WebhookStatus | "all">("all");
  const [addOpen, setAddOpen] = useState(false);
  const [selected, setSelected] = useState<WebhookSubscription | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebhookSubscription | null>(null);
  const [testResult, setTestResult] = useState<{ status: number; label: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [secretRevealed, setSecretRevealed] = useState(false);
  const [expandedPayload, setExpandedPayload] = useState<string | null>(null);

  // Add webhook form state
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newEvents, setNewEvents] = useState<WebhookEventType[]>([]);

  const filtered = useMemo(
    () => (statusFilter === "all" ? subs : subs.filter((s) => s.status === statusFilter)),
    [subs, statusFilter]
  );

  const deliveries = useMemo(
    () => webhookDeliveries.filter((d) => d.subscriptionId === selected?.id),
    [selected]
  );

  const toggleEvent = (e: WebhookEventType) => {
    setNewEvents((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e]));
  };

  const closeAdd = () => {
    setAddOpen(false);
    setNewName("");
    setNewUrl("");
    setNewEvents([]);
  };

  const handleAdd = () => {
    if (!newName.trim() || !newUrl.trim() || newEvents.length === 0) return;
    const sub: WebhookSubscription = {
      id: `wh_${Date.now()}`,
      name: newName.trim(),
      targetUrl: newUrl.trim(),
      eventTypes: newEvents,
      signingSecretMasked: "whsec_····new",
      signingSecretFull: `whsec_${Math.random().toString(36).slice(2, 22)}`,
      status: "active",
      clientScope: null,
      lastDeliveryAt: null,
    };
    setSubs((prev) => [sub, ...prev]);
    closeAdd();
  };

  const handleTest = () => {
    if (!selected) return;
    setTesting(true);
    setTestResult(null);
    setTimeout(() => {
      setTesting(false);
      setTestResult({ status: 200, label: t("developers.webhooks.testDeliveredLabel", "Delivered — 200 OK (312ms)") });
    }, 1200);
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    setSubs((prev) => prev.filter((s) => s.id !== deleteTarget.id));
    setDeleteTarget(null);
    if (selected?.id === deleteTarget.id) setSelected(null);
  };

  const openDetail = (s: WebhookSubscription) => {
    setSelected(s);
    setSecretRevealed(false);
    setTestResult(null);
    setOpenMenuId(null);
  };

  return (
    <>
      <DevelopersPageHeader title={t("developers.webhooks.title", "Webhooks")} subtitle={t("developers.webhooks.subtitle", "Developers")} />

      <ToolbarRow>
        <ToolbarSelect
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as WebhookStatus | "all")}
          options={statusFilters.map((s) => ({ label: s.label, value: s.value }))}
        />
        <div className="ml-auto">
          <CyanButton onClick={() => setAddOpen(true)}>
            <Plus size={14} /> {t("developers.webhooks.addWebhook", "Add Webhook")}
          </CyanButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[16%]" />
            <col className="w-[26%]" />
            <col className="w-[24%]" />
            <col className="w-[12%]" />
            <col className="w-[14%]" />
            <col className="w-[8%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("developers.webhooks.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.webhooks.table.targetUrl", "Target URL")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.webhooks.table.events", "Events")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.webhooks.table.status", "Status")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.webhooks.table.lastDelivery", "Last Delivery")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr
                key={s.id}
                onClick={() => openDetail(s)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-cyan-50/40 dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={s.name}>
                  {s.name}
                </td>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <CodeBlock value={s.targetUrl} />
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {s.eventTypes.slice(0, 2).map((e) => (
                      <ScopeChip key={e}>{e}</ScopeChip>
                    ))}
                    {s.eventTypes.length > 2 && (
                      <span className="text-[11px] text-ink-muted dark:text-ink-dark-muted">
                        +{s.eventTypes.length - 2}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <StatusPill status={statusTone[s.status]}>{statusLabel[s.status]}</StatusPill>
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                  {fmtRelative(s.lastDeliveryAt)}
                </td>
                <td className="relative px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setOpenMenuId(openMenuId === s.id ? null : s.id)}
                    className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
                  >
                    <MoreVertical size={15} />
                  </button>
                  {openMenuId === s.id && (
                    <div className="absolute right-3 top-10 z-20 w-36 rounded-xl border border-ink/10 bg-white p-1 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
                      <button
                        onClick={() => openDetail(s)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                      >
                        {t("developers.webhooks.menu.test", "Test")}
                      </button>
                      <button
                        onClick={() => openDetail(s)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                      >
                        {t("common.edit", "Edit")}
                      </button>
                      <button
                        onClick={() => {
                          setDeleteTarget(s);
                          setOpenMenuId(null);
                        }}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-status-danger-text hover:bg-status-danger-bg dark:text-status-danger dark:hover:bg-status-danger/10"
                      >
                        {t("common.delete", "Delete")}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  {t("developers.webhooks.table.empty", "No webhooks match this filter.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>

      {/* Detail drawer */}
      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ""}
        subtitle={
          selected
            ? `${statusLabel[selected.status]}${selected.clientScope ? ` · ${selected.clientScope}` : ` · ${t("developers.webhooks.platformLevel", "Platform-level")}`}`
            : ""
        }
        width="w-[560px]"
      >
        {selected && (
          <div className="flex flex-col gap-5 px-6 py-5">
            <div>
              <p className="mb-1.5 text-xs text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.table.targetUrl", "Target URL")}</p>
              <CodeBlock value={selected.targetUrl} />
            </div>

            <div>
              <p className="mb-1.5 text-xs text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.drawer.signingSecret", "Signing secret")}</p>
              <CodeBlock
                value={selected.signingSecretFull}
                masked={selected.signingSecretMasked}
                revealed={secretRevealed}
                onToggleReveal={() => setSecretRevealed((r) => !r)}
              />
            </div>

            <div>
              <p className="mb-1.5 text-xs text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.drawer.subscribedEvents", "Subscribed events")}</p>
              <div className="flex flex-wrap gap-1.5">
                {selected.eventTypes.map((e) => (
                  <ScopeChip key={e}>{e}</ScopeChip>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <CyanButton onClick={handleTest} disabled={testing}>
                <Send size={13} /> {testing ? t("developers.webhooks.drawer.sending", "Sending…") : t("developers.webhooks.drawer.sendTestEvent", "Send Test Event")}
              </CyanButton>
              {testResult && (
                <StatusPill status={testResult.status < 400 ? "success" : "danger"}>
                  {testResult.label}
                </StatusPill>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                {t("developers.webhooks.drawer.deliveryLog", "Delivery Log")}
              </p>
              <table className="w-full table-fixed border-collapse text-xs">
                <colgroup>
                  <col className="w-[26%]" />
                  <col className="w-[22%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                  <col className="w-[24%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-ink/10 text-left text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                    <th className="px-2 py-2 font-medium">{t("developers.webhooks.deliveryTable.event", "Event")}</th>
                    <th className="px-2 py-2 font-medium">{t("developers.webhooks.deliveryTable.timestamp", "Timestamp")}</th>
                    <th className="px-2 py-2 font-medium">{t("developers.webhooks.deliveryTable.http", "HTTP")}</th>
                    <th className="px-2 py-2 font-medium">{t("developers.webhooks.deliveryTable.attempt", "Attempt")}</th>
                    <th className="px-2 py-2 font-medium">{t("developers.webhooks.deliveryTable.payload", "Payload")}</th>
                  </tr>
                </thead>
                <tbody>
                  {deliveries.map((d) => (
                    <tr key={d.id} className="border-b border-ink/10 dark:border-white/10">
                      <td className="truncate px-2 py-2 text-ink dark:text-ink-dark" title={d.eventType}>
                        {d.eventType}
                      </td>
                      <td className="truncate px-2 py-2 text-ink-muted dark:text-ink-dark-muted">
                        {fmtDateTime(d.deliveredAt)}
                      </td>
                      <td className="px-2 py-2">
                        <StatusPill status={d.httpStatus && d.httpStatus < 400 ? "success" : "danger"}>
                          {d.httpStatus ?? "—"}
                        </StatusPill>
                      </td>
                      <td className="px-2 py-2 text-ink-muted dark:text-ink-dark-muted">#{d.attemptCount}</td>
                      <td className="truncate px-2 py-2">
                        <button
                          onClick={() => setExpandedPayload(d.id)}
                          className="truncate font-mono text-[11px] text-accent-cyan-700 hover:underline dark:text-accent-cyan-300"
                          title={d.payloadSummary}
                        >
                          {d.payloadSummary}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {deliveries.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-2 py-6 text-center text-ink-muted dark:text-ink-dark-muted">
                        {t("developers.webhooks.deliveryTable.empty", "No deliveries recorded yet.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Drawer>

      {/* Expanded payload nested panel */}
      {expandedPayload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] dark:bg-black/70" onClick={() => setExpandedPayload(null)} />
          <div className="relative flex max-h-[70vh] w-full max-w-lg flex-col rounded-2xl border border-ink/10 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0D111C]">
            <div className="flex shrink-0 items-center justify-between border-b border-ink/10 px-5 py-3 dark:border-white/10">
              <p className="text-sm font-semibold text-ink dark:text-ink-dark">{t("developers.webhooks.payloadPanel.title", "Payload")}</p>
              <button onClick={() => setExpandedPayload(null)} className="rounded-lg p-1 text-ink-muted hover:bg-ink/5 dark:text-ink-dark-muted dark:hover:bg-white/10">
                <X size={16} />
              </button>
            </div>
            <pre className="scrollbar-thin min-h-0 flex-1 overflow-auto rounded-b-2xl bg-graphite/[0.04] p-4 font-mono text-xs text-graphite dark:bg-white/[0.04] dark:text-ink-dark">
              {webhookDeliveries.find((d) => d.id === expandedPayload)?.payloadFull}
            </pre>
          </div>
        </div>
      )}

      {/* Add Webhook modal */}
      <Modal
        open={addOpen}
        onClose={closeAdd}
        title={t("developers.webhooks.addModal.title", "Add Webhook")}
        subtitle={t("developers.webhooks.addModal.breadcrumb", "Developers · Webhooks")}
        width="max-h-[85vh] max-w-lg"
        footer={
          <>
            <button
              onClick={closeAdd}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <CyanButton onClick={handleAdd} disabled={!newName.trim() || !newUrl.trim() || newEvents.length === 0}>
              {t("developers.webhooks.addWebhook", "Add Webhook")}
            </CyanButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.table.name", "Name")}</label>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("developers.webhooks.addModal.namePlaceholder", "e.g. Slack — Compliance Alerts")}
              className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.table.targetUrl", "Target URL")}</label>
            <input
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder={t("developers.webhooks.addModal.urlPlaceholder", "https://your-service.example.com/webhooks/voiceops")}
              className="w-full rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.table.events", "Events")}</label>
            <div className="flex flex-col gap-3">
              {Object.entries(
                webhookEventGroups.reduce<Record<string, typeof webhookEventGroups[number]["events"]>>((acc, g) => {
                  acc[g.group] = [...(acc[g.group] ?? []), ...g.events];
                  return acc;
                }, {})
              ).map(([group, events]) => (
                <div key={group}>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                    {group}
                  </p>
                  <div className="flex flex-col gap-1">
                    {events.map((e) => (
                      <label
                        key={e.value}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                      >
                        <input
                          type="checkbox"
                          checked={newEvents.includes(e.value)}
                          onChange={() => toggleEvent(e.value)}
                          className="h-3.5 w-3.5 rounded accent-accent-cyan-500"
                        />
                        <code className="font-mono text-xs text-graphite dark:text-ink-dark-muted">{e.value}</code>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete confirm modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t("developers.webhooks.deleteModal.title", "Delete Webhook")}
        subtitle={deleteTarget?.name}
        width="max-w-md"
        footer={
          <>
            <button
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              onClick={handleDelete}
              className="rounded-xl bg-status-danger px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-95 dark:shadow-none"
            >
              {t("developers.webhooks.deleteModal.deleteWebhook", "Delete Webhook")}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-status-danger-bg dark:bg-status-danger/15">
            <AlertTriangle size={15} className="text-status-danger-text dark:text-status-danger" />
          </div>
          <p className="text-sm text-ink dark:text-ink-dark">
            {t("developers.webhooks.deleteModal.warning", "The target system will stop receiving these events immediately. This action is irreversible.")}
          </p>
        </div>
      </Modal>
    </>
  );
}
