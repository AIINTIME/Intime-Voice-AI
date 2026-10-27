"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Braces, Check, EllipsisVertical, Eye, Link2, Plus, Search, Send, Tag, Trash2, Webhook } from "lucide-react";
import { DevelopersPageHeader, CodeBlock, ScopeChip } from "@/features/developers/components/developers-shell";
import { MenuItem, PopoverMenu, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { DialogFooter, FormField, GlassDialog, GlassSelect, IconField, fieldBase } from "@/features/telephony/components/telephony-ui";
import { Drawer } from "@/components/ui/drawer";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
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

const COLS = "minmax(0,1.6fr) minmax(0,2fr) minmax(0,2fr) minmax(0,1fr) minmax(0,1.1fr) 64px";

const statusStyles: Record<WebhookStatus, { pill: string; dot: string }> = {
  active: { pill: "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success", dot: "bg-status-success" },
  failing: { pill: "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]", dot: "bg-[#ef4444]" },
  paused: { pill: "bg-ink/[0.07] text-[#4b5d7c] dark:bg-white/10 dark:text-ink-dark-muted", dot: "bg-[#8294b5]" },
};

function StatusBadge({ status, label }: { status: WebhookStatus; label: string }) {
  const s = statusStyles[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold", s.pill)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
      {label}
    </span>
  );
}

export default function WebhooksPage() {
  const t = useT();

  const statusLabel: Record<WebhookStatus, string> = {
    active: t("developers.webhooks.status.active", "Active"),
    paused: t("developers.webhooks.status.paused", "Paused"),
    failing: t("developers.webhooks.status.failing", "Failing"),
  };

  const [subs, setSubs] = useState<WebhookSubscription[]>(initialSubscriptions);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [addOpen, setAddOpen] = useState(false);
  const [selected, setSelected] = useState<WebhookSubscription | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebhookSubscription | null>(null);
  const [testResult, setTestResult] = useState<{ status: number; label: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [secretRevealed, setSecretRevealed] = useState(false);
  const [expandedPayload, setExpandedPayload] = useState<string | null>(null);

  // Add webhook form state
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newEvents, setNewEvents] = useState<WebhookEventType[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subs.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.targetUrl.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subs, search, statusFilter]);

  const deliveries = useMemo(() => webhookDeliveries.filter((d) => d.subscriptionId === selected?.id), [selected]);

  const eventGroups = useMemo(
    () =>
      Object.entries(
        webhookEventGroups.reduce<Record<string, (typeof webhookEventGroups)[number]["events"]>>((acc, g) => {
          acc[g.group] = [...(acc[g.group] ?? []), ...g.events];
          return acc;
        }, {})
      ),
    []
  );

  const toggleEvent = (e: WebhookEventType) => setNewEvents((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e]));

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
    if (selected?.id === deleteTarget.id) setSelected(null);
    setDeleteTarget(null);
  };

  const openDetail = (s: WebhookSubscription) => {
    setSelected(s);
    setSecretRevealed(false);
    setTestResult(null);
  };

  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" });

  return (
    <>
      <DevelopersPageHeader
        icon={<Webhook size={24} />}
        title={t("developers.webhooks.title", "Webhooks")}
        subtitle={t("developers.webhooks.pageSubtitle", "Send real-time event notifications to your own systems.")}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        {/* ---- filters ---- */}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="glass-pill flex h-11 min-w-[260px] max-w-[560px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("developers.webhooks.searchPlaceholder", "Search by name or URL...")}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
            />
          </label>
          <div className="ml-auto flex items-center gap-3">
            <GlassSelect
              ariaLabel={t("developers.webhooks.table.status", "Status")}
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-[170px]"
              options={[
                { value: "all", label: t("developers.webhooks.status.all", "All statuses") },
                { value: "active", label: statusLabel.active },
                { value: "paused", label: statusLabel.paused },
                { value: "failing", label: statusLabel.failing },
              ]}
            />
            <button type="button" onClick={() => setAddOpen(true)} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px]")}>
              <Plus size={16} /> {t("developers.webhooks.addWebhook", "Add Webhook")}
            </button>
          </div>
        </div>

        {/* ---- table ---- */}
        <section className="glass-card flex min-h-0 flex-col overflow-hidden">
          <div
            className="grid shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-5 py-3.5 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted"
            style={{ gridTemplateColumns: COLS }}
          >
            <span>{t("developers.webhooks.table.name", "Name")}</span>
            <span>{t("developers.webhooks.table.targetUrl", "Target URL")}</span>
            <span>{t("developers.webhooks.table.events", "Events")}</span>
            <span>{t("developers.webhooks.table.status", "Status")}</span>
            <span>{t("developers.webhooks.table.lastDelivery", "Last Delivery")}</span>
            <span className="text-right">{t("developers.webhooks.table.actions", "Actions")}</span>
          </div>

          <div className="scrollbar-thin min-h-0 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
                <Webhook className="text-ink-muted dark:text-ink-dark-muted" size={28} />
                <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.table.empty", "No webhooks match this filter.")}</p>
              </div>
            ) : (
              filtered.map((s) => (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openDetail(s)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      openDetail(s);
                    }
                  }}
                  className="grid cursor-pointer items-center gap-3 border-b border-accent-violet-500/[0.07] px-5 py-4 transition-colors last:border-b-0 hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span className="truncate text-[14.5px] font-bold text-ink dark:text-ink-dark" title={s.name}>
                    {s.name}
                  </span>
                  <div onClick={(e) => e.stopPropagation()}>
                    <CodeBlock value={s.targetUrl} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {s.eventTypes.slice(0, 2).map((e) => (
                      <ScopeChip key={e}>{e}</ScopeChip>
                    ))}
                    {s.eventTypes.length > 2 && (
                      <span className="text-[12px] font-semibold text-ink-muted dark:text-ink-dark-muted" title={s.eventTypes.slice(2).join(", ")}>
                        +{s.eventTypes.length - 2}
                      </span>
                    )}
                  </div>
                  <div>
                    <StatusBadge status={s.status} label={statusLabel[s.status]} />
                  </div>
                  <div className="min-w-0">
                    {s.lastDeliveryAt ? (
                      <>
                        <p className="text-[14px] font-semibold text-ink dark:text-ink-dark">{fmtRelative(s.lastDeliveryAt)}</p>
                        <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{fmtDay(s.lastDeliveryAt)}</p>
                      </>
                    ) : (
                      <p className="text-[14px] text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.neverDelivered", "No deliveries yet")}</p>
                    )}
                  </div>
                  <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                    <PopoverMenu
                      align="right"
                      panelClassName="w-52"
                      trigger={({ toggle }) => (
                        <button
                          type="button"
                          onClick={toggle}
                          aria-label={t("developers.webhooks.rowActions", "Webhook actions")}
                          className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-white bg-white/70 text-[#34507c] shadow-[0_2px_8px_rgba(37,99,235,0.06)] transition-colors hover:bg-white dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:shadow-none dark:hover:bg-white/10"
                        >
                          <EllipsisVertical size={17} />
                        </button>
                      )}
                    >
                      {(close) => (
                        <>
                          <MenuItem
                            onClick={() => {
                              close();
                              openDetail(s);
                            }}
                          >
                            <span className="flex items-center gap-2">
                              <Eye size={14} /> {t("developers.webhooks.menu.viewDetails", "View details & test")}
                            </span>
                          </MenuItem>
                          <MenuItem
                            onClick={() => {
                              close();
                              setDeleteTarget(s);
                            }}
                          >
                            <span className="flex items-center gap-2 text-[#dc2626] dark:text-[#fca5a5]">
                              <Trash2 size={14} /> {t("common.delete", "Delete")}
                            </span>
                          </MenuItem>
                        </>
                      )}
                    </PopoverMenu>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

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
              <p className="mb-1.5 text-[13px] font-semibold text-ink dark:text-ink-dark">{t("developers.webhooks.table.targetUrl", "Target URL")}</p>
              <CodeBlock value={selected.targetUrl} />
            </div>

            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink dark:text-ink-dark">{t("developers.webhooks.drawer.signingSecret", "Signing secret")}</p>
              <CodeBlock
                value={selected.signingSecretFull}
                masked={selected.signingSecretMasked}
                revealed={secretRevealed}
                onToggleReveal={() => setSecretRevealed((r) => !r)}
              />
            </div>

            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink dark:text-ink-dark">{t("developers.webhooks.drawer.subscribedEvents", "Subscribed events")}</p>
              <div className="flex flex-wrap gap-1.5">
                {selected.eventTypes.map((e) => (
                  <ScopeChip key={e}>{e}</ScopeChip>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={handleTest} disabled={testing} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px] disabled:opacity-60")}>
                <Send size={14} /> {testing ? t("developers.webhooks.drawer.sending", "Sending…") : t("developers.webhooks.drawer.sendTestEvent", "Send Test Event")}
              </button>
              {testResult && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold",
                    testResult.status < 400
                      ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
                      : "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]"
                  )}
                >
                  {testResult.label}
                </span>
              )}
            </div>

            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink dark:text-ink-dark">{t("developers.webhooks.drawer.deliveryLog", "Delivery Log")}</p>
              <div className="overflow-hidden rounded-[16px] border border-white bg-white/45 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1.5fr)] items-center gap-2 border-b border-accent-violet-500/10 px-3 py-2.5 text-[11.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted">
                  <span>{t("developers.webhooks.deliveryTable.event", "Event")}</span>
                  <span>{t("developers.webhooks.deliveryTable.timestamp", "Timestamp")}</span>
                  <span>{t("developers.webhooks.deliveryTable.http", "HTTP")}</span>
                  <span>{t("developers.webhooks.deliveryTable.attempt", "Attempt")}</span>
                  <span>{t("developers.webhooks.deliveryTable.payload", "Payload")}</span>
                </div>
                {deliveries.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[13px] text-ink-muted dark:text-ink-dark-muted">{t("developers.webhooks.deliveryTable.empty", "No deliveries recorded yet.")}</p>
                ) : (
                  deliveries.map((d) => {
                    const ok = !!d.httpStatus && d.httpStatus < 400;
                    return (
                      <div
                        key={d.id}
                        className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1.5fr)] items-center gap-2 border-b border-accent-violet-500/[0.07] px-3 py-2.5 text-[12.5px] last:border-b-0 dark:border-white/[0.06]"
                      >
                        <span className="truncate text-ink dark:text-ink-dark" title={d.eventType}>
                          {d.eventType}
                        </span>
                        <span className="truncate text-ink-muted dark:text-ink-dark-muted">{fmtDateTime(d.deliveredAt)}</span>
                        <span>
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                              ok ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success" : "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]"
                            )}
                          >
                            {d.httpStatus ?? "—"}
                          </span>
                        </span>
                        <span className="text-ink-muted dark:text-ink-dark-muted">#{d.attemptCount}</span>
                        <button
                          type="button"
                          onClick={() => setExpandedPayload(d.id)}
                          className="truncate text-left font-mono text-[11.5px] text-accent-blue-700 hover:underline dark:text-accent-blue-300"
                          title={d.payloadSummary}
                        >
                          {d.payloadSummary}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Expanded payload */}
      <GlassDialog
        open={!!expandedPayload}
        onClose={() => setExpandedPayload(null)}
        icon={Braces}
        title={t("developers.webhooks.payloadPanel.title", "Payload")}
        subtitle={webhookDeliveries.find((d) => d.id === expandedPayload)?.eventType}
      >
        <pre className="scrollbar-thin max-h-[50vh] overflow-auto rounded-[14px] border border-white bg-white/70 p-4 font-mono text-[12.5px] text-ink dark:border-white/10 dark:bg-white/[0.05] dark:text-ink-dark">
          {webhookDeliveries.find((d) => d.id === expandedPayload)?.payloadFull}
        </pre>
      </GlassDialog>

      {/* Add Webhook dialog */}
      <GlassDialog
        open={addOpen}
        onClose={closeAdd}
        icon={Webhook}
        width="max-w-[560px]"
        title={t("developers.webhooks.addModal.title", "Add Webhook")}
        subtitle={t("developers.webhooks.addModal.breadcrumb", "Developers · Webhooks")}
        footer={
          <DialogFooter
            onCancel={closeAdd}
            onConfirm={handleAdd}
            disabled={!newName.trim() || !newUrl.trim() || newEvents.length === 0}
            confirmLabel={t("developers.webhooks.addWebhook", "Add Webhook")}
          />
        }
      >
        <FormField label={t("developers.webhooks.table.name", "Name")} required>
          <IconField icon={Tag}>
            <input
              name="webhook-name"
              autoComplete="off"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("developers.webhooks.addModal.namePlaceholder", "e.g. Slack — Compliance Alerts")}
              className={fieldBase}
            />
          </IconField>
        </FormField>
        <FormField label={t("developers.webhooks.table.targetUrl", "Target URL")} required>
          <IconField icon={Link2}>
            <input
              name="webhook-url"
              autoComplete="off"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder={t("developers.webhooks.addModal.urlPlaceholder", "https://your-service.example.com/webhooks/voiceops")}
              className={cn(fieldBase, "font-mono text-[13px]")}
            />
          </IconField>
        </FormField>
        <FormField label={t("developers.webhooks.table.events", "Events")} required>
          <div className="flex flex-col gap-3">
            {eventGroups.map(([group, events]) => (
              <div key={group}>
                <p className="mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-muted dark:text-ink-dark-muted">{group}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {events.map((e) => {
                    const on = newEvents.includes(e.value);
                    return (
                      <button
                        key={e.value}
                        type="button"
                        onClick={() => toggleEvent(e.value)}
                        aria-pressed={on}
                        className={cn(
                          "flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left transition-colors",
                          on
                            ? "border-accent-violet-500/45 bg-accent-blue-500/10"
                            : "border-white bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                            on ? "border-transparent bg-gradient-accent text-white" : "border-accent-violet-500/30 bg-white/80 dark:bg-white/10"
                          )}
                        >
                          {on && <Check size={13} strokeWidth={3} />}
                        </span>
                        <code className="min-w-0 truncate font-mono text-[12.5px] text-ink dark:text-ink-dark">{e.value}</code>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </FormField>
      </GlassDialog>

      {/* Delete confirm dialog */}
      <GlassDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        icon={AlertTriangle}
        width="max-w-[480px]"
        title={t("developers.webhooks.deleteModal.title", "Delete Webhook")}
        subtitle={deleteTarget?.name}
        footer={<DialogFooter danger onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} confirmLabel={t("developers.webhooks.deleteModal.deleteWebhook", "Delete Webhook")} />}
      >
        <p className="text-[14px] text-ink dark:text-ink-dark">
          {t("developers.webhooks.deleteModal.warning", "The target system will stop receiving these events immediately. This action is irreversible.")}
        </p>
      </GlassDialog>
    </>
  );
}
