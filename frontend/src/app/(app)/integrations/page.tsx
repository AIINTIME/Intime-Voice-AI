"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Cable, Check, Copy, Eye, EyeOff, History, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { IntegrationsPageHeader, ContentRegion, BlueButton } from "@/features/integrations/components/integrations-shell";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { FormSelect } from "@/components/ui/form-select";
import { Field, KeyValueRows, MultiSelect, Toggle } from "@/features/agent-studio/components/agent-builder/tabs/shared";
import { useT } from "@/lib/i18n/language-provider";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import {
  listIntegrations,
  createIntegration,
  updateIntegration,
  deleteIntegration,
  testIntegration,
  listDeliveries,
  retryDelivery,
  listConnectorKinds,
  INTEGRATION_EVENT_TYPES,
  TICKET_EVENT_TYPES,
  type ConnectorFieldSpec,
  type ConnectorKindSpec,
  type IntegrationDelivery,
  type IntegrationRecord,
  type IntegrationHeader,
} from "@/features/integrations/api/integrations";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { PageLoader } from "@/components/ui/loader";
import { cn } from "@/lib/utils";
import { EditOnly, ReadOnlyScope } from "@/lib/auth/use-access";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

const EVENT_LABELS: Record<string, { key: string; label: string; hint: string }> = {
  "call.ended": { key: "callEnded", label: "Call ended", hint: "Every call that finishes — completed, no answer or failed." },
  "call.disposition_changed": { key: "dispositionChanged", label: "Disposition changed", hint: "Someone changes a call's disposition in Call History." },
  "lead.qualified": { key: "leadQualified", label: "Lead qualified", hint: "A call is marked \"Qualified Lead\"." },
  "ticket.created": { key: "ticketCreated", label: "Support ticket created", hint: "A new ticket is logged in Customer Support." },
  "ticket.updated": { key: "ticketUpdated", label: "Support ticket updated", hint: "A ticket's status, priority, category or assignee changes." },
  "ticket.commented": { key: "ticketCommented", label: "Support ticket reply", hint: "A reply is added to a ticket (internal notes are never sent)." },
};

const inputCls =
  "min-h-11 rounded-xl bg-base px-3.5 py-2.5 text-sm text-ink shadow-neu-pressed outline-none";

const STATUS_STYLES: Record<string, string> = {
  success: "bg-status-success-bg text-status-success-text",
  pending: "bg-status-warning-bg text-status-warning-text",
  failed: "bg-status-danger-bg text-status-danger-text",
};

/** Connector kinds the backend still supports (existing integrations keep working) but that are not offered for new ones. */
const HIDDEN_KINDS = ["mysql", "sqlserver"];

export default function IntegrationsPage() {
  const t = useT();
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<IntegrationRecord | "new" | null>(null);
  const [kinds, setKinds] = useState<ConnectorKindSpec[]>([]);
  const [kind, setKind] = useState("webhook");
  const [configValues, setConfigValues] = useState<Record<string, string>>({});
  const [secretValues, setSecretValues] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [headers, setHeaders] = useState<IntegrationHeader[]>([]);
  const [agentIds, setAgentIds] = useState<string[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [events, setEvents] = useState<string[]>([...INTEGRATION_EVENT_TYPES]);
  const [includeTranscript, setIncludeTranscript] = useState(false);
  const [includeRecording, setIncludeRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [secretVisible, setSecretVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean; message: string } | null>(null);
  const [logFor, setLogFor] = useState<IntegrationRecord | null>(null);
  const [deliveries, setDeliveries] = useState<IntegrationDelivery[] | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  function fetchIntegrations() {
    return listIntegrations().then((res) => setIntegrations(res.integrations)).catch(() => setIntegrations([])).finally(() => setLoading(false));
  }

  function refresh() {
    setLoading(true);
    fetchIntegrations();
  }

  useEffect(() => {
    fetchIntegrations(); // `loading` already starts true, so no setState is needed before the first fetch
    listAgents({ pageSize: 100 }).then((res) => setAgents(res.agents)).catch(() => setAgents([]));
    listConnectorKinds().then((res) => setKinds(res.kinds)).catch(() => setKinds([]));
  }, []);

  /** Defaults for a connector's non-secret fields (e.g. "Create the table: Yes"). */
  function defaultsFor(spec: ConnectorKindSpec | undefined): Record<string, string> {
    return Object.fromEntries((spec?.fields ?? []).filter((f) => !f.secret && f.default).map((f) => [f.name, f.default]));
  }

  function chooseKind(next: string) {
    setKind(next);
    setConfigValues(defaultsFor(kinds.find((k) => k.kind === next)));
    setSecretValues({});
    setSaveError(null);
  }

  function openNew() {
    setKind("webhook");
    setConfigValues({});
    setSecretValues({});
    setName("");
    setUrl("");
    setHeaders([]);
    setAgentIds([]);
    setEnabled(true);
    setEvents([...INTEGRATION_EVENT_TYPES]);
    setIncludeTranscript(false);
    setIncludeRecording(false);
    setSaveError(null);
    setSecretVisible(false);
    setEditing("new");
  }

  function openEdit(integration: IntegrationRecord) {
    setKind(integration.kind);
    setConfigValues(integration.config);
    setSecretValues({});
    setName(integration.name);
    setUrl(integration.url);
    setHeaders(integration.headers);
    setAgentIds(integration.agentIds);
    setEnabled(integration.enabled);
    setEvents(integration.events);
    setIncludeTranscript(integration.includeTranscript);
    setIncludeRecording(integration.includeRecording);
    setSaveError(null);
    setSecretVisible(false);
    setEditing(integration);
  }

  async function handleSave() {
    // Save is enabled as soon as the user types; if something required is still empty, say what instead of submitting.
    if (!canSave) {
      const missing: string[] = [];
      if (name.trim().length === 0) missing.push(t("integrations.page.name", "Name"));
      if (isWebhook && url.trim().length === 0) missing.push(t("integrations.page.webhookUrl", "Webhook URL"));
      if (!isWebhook && kindSpec) {
        for (const f of kindSpec.fields) {
          const filled = f.secret ? (secretValues[f.name] ?? "").trim() !== "" || secretSaved(f) : (configValues[f.name] ?? "").trim() !== "";
          if (f.required && !filled) missing.push(f.label);
        }
      }
      if (events.length === 0) missing.push(t("integrations.page.eventsToSend", "At least one event"));
      setSaveError(`${t("integrations.page.fillRequired", "Please fill in")}: ${missing.join(", ")}.`);
      requestAnimationFrame(() => document.getElementById("integration-save-error")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const secrets = Object.fromEntries(Object.entries(secretValues).filter(([, v]) => v.trim() !== ""));
      const input = {
        name: name.trim(),
        kind,
        url: url.trim(),
        headers,
        config: configValues,
        secrets,
        agentIds,
        enabled,
        events,
        includeTranscript,
        includeRecording,
      };
      if (editing === "new") {
        await createIntegration(input);
      } else if (editing) {
        await updateIntegration(editing.id, input);
      }
      setEditing(null);
      refresh();
    } catch (err) {
      // Keep the drawer open with the user's edits intact, and say WHY (e.g. a private URL is refused).
      setSaveError(extractErrorDetail(err) ?? t("integrations.page.saveError", "Couldn't save this integration."));
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(id: string) {
    setIntegrations((prev) => prev.filter((i) => i.id !== id));
    deleteIntegration(id).catch(() => refresh());
  }

  async function handleTest(id: string) {
    setTestingId(id);
    setTestResult(null);
    try {
      const res = await testIntegration(id);
      setTestResult({ id, ok: res.ok, message: res.ok ? `OK (${res.status}, ${res.latencyMs}ms)` : res.error ?? `Failed (${res.status})` });
    } catch (err) {
      setTestResult({ id, ok: false, message: err instanceof Error ? err.message : "Failed" });
    } finally {
      setTestingId(null);
    }
  }

  function loadDeliveries(integration: IntegrationRecord) {
    setDeliveries(null);
    listDeliveries(integration.id)
      .then((res) => setDeliveries(res.deliveries))
      .catch(() => setDeliveries([]));
  }

  function openLog(integration: IntegrationRecord) {
    setLogFor(integration);
    loadDeliveries(integration);
  }

  async function handleRetry(deliveryId: string) {
    setRetryingId(deliveryId);
    try {
      await retryDelivery(deliveryId);
      if (logFor) loadDeliveries(logFor);
    } finally {
      setRetryingId(null);
    }
  }

  async function copySecret(secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked (e.g. insecure context) — the secret is still visible to copy by hand.
    }
  }

  /** One input of a native connector's form, rendered from the field spec the backend sends. */
  function renderConnectorField(f: ConnectorFieldSpec) {
    const value = f.secret ? (secretValues[f.name] ?? "") : (configValues[f.name] ?? "");
    const set = (v: string) =>
      f.secret ? setSecretValues((prev) => ({ ...prev, [f.name]: v })) : setConfigValues((prev) => ({ ...prev, [f.name]: v }));
    const placeholder = f.secret && secretSaved(f) ? t("integrations.page.secretSaved", "•••••••• saved — leave blank to keep") : f.placeholder;
    let control: ReactNode;
    if (f.type === "select") {
      control = (
        <FormSelect value={value} onChange={set} options={f.options} ariaLabel={f.label} className={inputCls} />
      );
    } else if (f.type === "textarea") {
      control = (
        <textarea
          rows={6}
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          className={cn(inputCls, "font-mono text-xs")}
        />
      );
    } else {
      control = (
        <input
          type={f.type === "password" ? "password" : f.type === "number" ? "number" : "text"}
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder={placeholder}
          autoComplete={f.secret ? "new-password" : "off"}
          className={inputCls}
        />
      );
    }
    return (
      <Field key={f.name} label={`${f.label}${f.required ? " *" : ""}`} hint={f.hint || undefined}>
        {control}
      </Field>
    );
  }

  function toggleEvent(type: string) {
    setEvents((prev) => (prev.includes(type) ? prev.filter((e) => e !== type) : [...prev, type]));
  }

  const editingRecord = editing && editing !== "new" ? editing : null;
  const isWebhook = kind === "webhook";
  const kindSpec = kinds.find((k) => k.kind === kind);
  const secretSaved = (f: ConnectorFieldSpec) => !!editingRecord?.secretFieldsSet.includes(f.name);
  // A connector is ready once every required field has a value (a saved secret counts when editing).
  const connectorReady =
    !!kindSpec &&
    kindSpec.fields.every(
      (f) => !f.required || (f.secret ? (secretValues[f.name] ?? "").trim() !== "" || secretSaved(f) : (configValues[f.name] ?? "").trim() !== "")
    );
  // "Started typing": Save turns on once anything is entered (or always when editing an existing integration).
  const hasInput =
    !!editingRecord ||
    name.trim().length > 0 ||
    url.trim().length > 0 ||
    headers.some((h) => h.key.trim() !== "" || h.value.trim() !== "") ||
    Object.values(secretValues).some((v) => (v ?? "").trim() !== "");
  const canSave = name.trim().length > 0 && events.length > 0 && (isWebhook ? url.trim().length > 0 : connectorReady);
  const headerRows = headers.map((h) => ({ key: h.key, value: h.value }));
  const kindLabel = (k: string) => (k === "webhook" ? t("integrations.page.kindWebhook", "Webhook") : (kinds.find((x) => x.kind === k)?.label ?? k));

  /** The delivery log, test and delete buttons of one integration. `btn` sets the size: phones get a 44px target. */
  const rowActions = (i: IntegrationRecord, btn: string) => (
    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <button onClick={() => openLog(i)} title={t("integrations.page.deliveries", "Delivery log")} aria-label={t("integrations.page.deliveries", "Delivery log")} className={cn(btn, "hover:bg-accent-blue-500/10 hover:text-accent-blue-600")}>
        <History size={13} />
      </button>
      <EditOnly sub="integrations.main">
        <button
          onClick={() => handleTest(i.id)}
          disabled={testingId === i.id}
          title={t("integrations.page.test", "Send test event")}
          aria-label={t("integrations.page.test", "Send test event")}
          className={cn(btn, "hover:bg-accent-blue-500/10 hover:text-accent-blue-600")}
        >
          <RefreshCw size={13} className={testingId === i.id ? "animate-spin" : ""} />
        </button>
        <button onClick={() => handleDelete(i.id)} title={t("common.delete", "Delete")} aria-label={t("common.delete", "Delete")} className={cn(btn, "hover:bg-status-danger-bg hover:text-status-danger-text")}>
          <Trash2 size={13} />
        </button>
      </EditOnly>
    </div>
  );

  return (
    <>
      <IntegrationsPageHeader
        title={t("integrations.page.title", "Integrations")}
        subtitle={t("integrations.page.subtitle", "Connect external systems — CRMs, lead sources, automation tools like n8n or Zapier")}
        actions={
          <EditOnly sub="integrations.main">
            <BlueButton onClick={openNew} className="py-2.5 max-sm:min-h-11 max-sm:px-3.5 max-sm:text-[13px] sm:py-3">
              <Plus size={15} /> {t("integrations.page.connectExternal", "Connect External")}
            </BlueButton>
          </EditOnly>
        }
      />

      <ContentRegion className="p-4 sm:p-6">
        {loading ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : integrations.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 py-8 text-center">
            <Cable className="text-ink-muted" size={28} />
            <p className="text-sm text-ink-muted">
              {t("integrations.page.emptyState", "No integrations connected yet — click \"Connect External\" to add one.")}
            </p>
          </div>
        ) : (
          <>
          <ul className="flex list-none flex-col gap-3 md:hidden">
            {integrations.map((i) => (
              <li key={i.id} onClick={() => openEdit(i)} className="cursor-pointer rounded-2xl border border-ink/10 bg-white/70 p-3.5 shadow-neu-raised-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="flex min-w-0 flex-col items-start gap-1.5 text-sm font-semibold text-ink">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn("h-2 w-2 shrink-0 rounded-full", i.enabled ? "bg-status-success" : "bg-ink-muted")}
                        title={i.enabled ? t("integrations.page.active", "Active") : t("integrations.page.paused", "Paused")}
                      />
                      <span className="min-w-0 break-words">{i.name}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-[10.5px] font-semibold text-ink-muted">{kindLabel(i.kind)}</span>
                  </span>
                  <div className="-my-1.5 -mr-1.5 shrink-0">{rowActions(i, "flex h-11 w-11 items-center justify-center rounded-lg text-ink-muted")}</div>
                </div>
                <p className="mt-1.5 break-all font-mono text-xs text-ink-muted">{i.url}</p>
                <p className="mt-1.5 break-words text-xs text-ink-muted">{i.agentNames.length > 0 ? i.agentNames.join(", ") : t("integrations.page.allAgents", "All Agents")}</p>
                <p className="mt-1 text-xs text-ink-muted">{fmtDate(i.createdAt)}</p>
                {testResult?.id === i.id && (
                  <p className={`mt-1 text-xs ${testResult.ok ? "text-status-success-text" : "text-status-danger-text"}`}>{testResult.message}</p>
                )}
              </li>
            ))}
          </ul>
          <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm max-md:hidden">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-ink-muted [&>th]:bg-[#F0F3F2] [&>th]:px-4 [&>th]:py-3">
                  <th className="w-[20%]">{t("integrations.page.columns.name", "Name")}</th>
                  <th className="w-[28%]">{t("integrations.page.columns.url", "URL")}</th>
                  <th className="w-[22%]">{t("integrations.page.columns.agents", "Agents")}</th>
                  <th className="w-[14%]">{t("integrations.page.columns.createdDate", "Created Date")}</th>
                  <th className="w-[16%]" />
                </tr>
              </thead>
              <tbody>
                {integrations.map((i) => (
                  <tr
                    key={i.id}
                    onClick={() => openEdit(i)}
                    className="cursor-pointer border-t border-ink/10 hover:bg-ink/[0.02]"
                  >
                    <td className="truncate px-4 py-3 font-medium text-ink">
                      <span className="flex items-center gap-2">
                        <span
                          className={cn("h-2 w-2 shrink-0 rounded-full", i.enabled ? "bg-status-success" : "bg-ink-muted")}
                          title={i.enabled ? t("integrations.page.active", "Active") : t("integrations.page.paused", "Paused")}
                        />
                        <span className="truncate">{i.name}</span>
                        <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-[10.5px] font-semibold text-ink-muted">
                          {kindLabel(i.kind)}
                        </span>
                      </span>
                    </td>
                    <td className="truncate px-4 py-3 font-mono text-xs text-ink-muted">{i.url}</td>
                    <td className="truncate px-4 py-3 text-ink-muted">
                      {i.agentNames.length > 0 ? i.agentNames.join(", ") : t("integrations.page.allAgents", "All Agents")}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{fmtDate(i.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      {rowActions(i, "rounded-lg p-1.5 text-ink-muted")}
                      {testResult?.id === i.id && (
                        <p className={`mt-1 text-xs ${testResult.ok ? "text-status-success-text" : "text-status-danger-text"}`}>
                          {testResult.message}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </ContentRegion>

      {/* ---- add / edit ---- */}
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === "new" ? t("integrations.page.connectExternal", "Connect External") : (editing?.name ?? "")}
        subtitle={t(
          "integrations.page.drawerSubtitle",
          "Sends signed call events to a webhook — n8n, Make, Zapier or any HTTPS endpoint that handles the external system for you."
        )}
        width="max-w-6xl"
        centerInContent
        tintedHeader
        fillShell
        headerActions={
          <>
            <EditOnly sub="integrations.main">
              <BlueButton disabled={!hasInput || saving} onClick={handleSave}>
                {saving ? t("common.saving", "Saving...") : t("common.save", "Save")}
              </BlueButton>
            </EditOnly>
          </>
        }
      >
        <ReadOnlyScope sub="integrations.main">
        <div className="grid grid-cols-1 items-start gap-x-6 gap-y-3.5 md:grid-cols-2 lg:grid-cols-3">
          <Field
            label={t("integrations.page.type", "Type")}
            hint={isWebhook ? t("integrations.page.typeWebhookHint", "Sends signed JSON to any URL — n8n, Make, Zapier, your own service.") : kindSpec?.description}
          >
            {editingRecord ? (
              <p className="px-1 py-2 text-sm font-medium text-ink">{kindLabel(kind)}</p>
            ) : (
              <FormSelect
                value={kind}
                onChange={chooseKind}
                ariaLabel={t("integrations.page.type", "Type")}
                className={inputCls}
                options={[
                  { value: "webhook", label: t("integrations.page.typeWebhook", "Webhook — n8n, Make, Zapier or any URL") },
                  ...kinds.filter((k) => !HIDDEN_KINDS.includes(k.kind)).map((k) => ({ value: k.kind, label: k.label })),
                ]}
              />
            )}
          </Field>
          <Field label={t("integrations.page.name", "Name")}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isWebhook ? "e.g. Salesforce via n8n" : `e.g. ${kindLabel(kind)} — admissions`}
              className={inputCls}
              autoFocus
            />
          </Field>
          {isWebhook ? (
            <>
              <Field
                label={t("integrations.page.url", "Webhook URL")}
                hint={t(
                  "integrations.page.urlHint",
                  "n8n: Webhook node → Production URL · Make: Custom webhook · Zapier: Webhooks → Catch Hook · or any public HTTPS endpoint."
                )}
              >
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://n8n.example.com/webhook/leads"
                  className={cn(inputCls, "font-mono")}
                />
              </Field>
              <KeyValueRows
                label={t("integrations.page.headers", "Headers (for auth tokens, etc.)")}
                rows={headerRows}
                onChange={(rows) => setHeaders(rows)}
                emptyLabel={t("integrations.page.noHeaders", "No headers configured")}
                maxRowsClassName="max-h-[6.5rem]"
              />
            </>
          ) : kindSpec ? (
            <>
              {kindSpec.fields.map(renderConnectorField)}
              <p className="text-[12.5px] md:col-span-2 lg:col-span-3 text-ink-muted">
                {t("integrations.page.credentialsNote", "Credentials are encrypted before they're saved and are never shown again.")}
              </p>
            </>
          ) : (
            <div className="md:col-span-2 lg:col-span-3"><PageLoader label={t("common.loading", "Loading…")} /></div>
          )}
          <MultiSelect
            label={t("integrations.page.agentsLabel", "Agents")}
            selected={agentIds}
            onChange={setAgentIds}
            options={agents.map((a) => ({ value: a.id, label: a.name }))}
            hint={t("integrations.page.agentsHint", "Leave empty to apply account-wide, to every agent's data.")}
            placeholder={t("integrations.page.allAgents", "All Agents")}
          />

          <div className="grid grid-cols-1 gap-3 md:col-span-2 md:grid-cols-3 lg:col-span-3">
          <Toggle
            label={t("integrations.page.includeTranscript", "Include the call transcript")}
            description={t("integrations.page.includeTranscriptHint", "Off by default — transcripts contain what the caller said. Only turn on if the receiver needs it.")}
            checked={includeTranscript}
            onChange={setIncludeTranscript}
          />
          <Toggle
            label={t("integrations.page.includeRecording", "Include a recording link")}
            description={t("integrations.page.includeRecordingHint", "Adds a temporary download link to the call audio (expires after a short time).")}
            checked={includeRecording}
            onChange={setIncludeRecording}
          />
          <Toggle
            label={t("integrations.page.enabled", "Enabled")}
            description={t("integrations.page.enabledHint", "Turn off to pause sending without deleting this integration.")}
            checked={enabled}
            onChange={setEnabled}
          />
          </div>

          <Field label={t("integrations.page.eventsLabel", "Events to send")} className="md:col-span-2 lg:col-span-3">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
              {[...INTEGRATION_EVENT_TYPES, ...(isWebhook ? TICKET_EVENT_TYPES : [])].map((type) => {
                const meta = EVENT_LABELS[type];
                return (
                  <label
                    key={type}
                    className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white bg-white/60 px-3 py-2"
                  >
                    <input
                      type="checkbox"
                      checked={events.includes(type)}
                      onChange={() => toggleEvent(type)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-accent-violet-500"
                    />
                    <span>
                      <span className="block text-sm font-medium text-ink">
                        {t(`integrations.page.events.${meta.key}`, meta.label)} <span className="font-mono text-[11px] text-ink-muted">{type}</span>
                      </span>
                      <span className="block text-xs text-ink-muted">{t(`integrations.page.events.${meta.key}Hint`, meta.hint)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </Field>

          {isWebhook && editingRecord?.signingSecret && (
            <EditOnly sub="integrations.main">
              <Field
                className="md:col-span-2 lg:col-span-3"
                label={t("integrations.page.signingSecret", "Signing secret")}
                hint={t(
                  "integrations.page.signingSecretHint",
                  "Every request carries an X-Omnibound-Signature header (HMAC-SHA256 of the timestamp and body with this secret). Verify it so only we can trigger your workflow."
                )}
              >
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={secretVisible ? editingRecord.signingSecret : "•".repeat(24)}
                    className={cn(inputCls, "min-w-0 flex-1 font-mono text-xs")}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button
                    type="button"
                    onClick={() => setSecretVisible((v) => !v)}
                    title={secretVisible ? t("integrations.page.hideSecret", "Hide") : t("integrations.page.revealSecret", "Reveal")}
                    className="shrink-0 rounded-lg p-2 text-ink-muted hover:bg-ink/5 max-sm:p-3"
                  >
                    {secretVisible ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => copySecret(editingRecord.signingSecret ?? "")}
                    title={t("integrations.page.copySecret", "Copy")}
                    className="shrink-0 rounded-lg p-2 text-ink-muted hover:bg-ink/5 max-sm:p-3"
                  >
                    {copied ? <Check size={15} className="text-status-success" /> : <Copy size={15} />}
                  </button>
                </div>
              </Field>
            </EditOnly>
          )}

          {saveError && (
            <p id="integration-save-error" role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] md:col-span-2 lg:col-span-3 text-status-danger-text">
              {saveError}
            </p>
          )}
        </div>
        </ReadOnlyScope>
      </Modal>

      {/* ---- delivery log ---- */}
      <Drawer
        open={!!logFor}
        onClose={() => setLogFor(null)}
        title={t("integrations.page.deliveries", "Delivery log")}
        subtitle={logFor ? `${logFor.name} — ${t("integrations.page.deliveriesSub", "the 50 most recent events")}` : undefined}
        width="w-[640px]"
        headerActions={
          <button
            onClick={() => logFor && loadDeliveries(logFor)}
            title={t("integrations.page.refresh", "Refresh")}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink max-sm:p-2.5"
          >
            <RefreshCw size={15} />
          </button>
        }
      >
        <div className="px-4 py-4 sm:px-6">
          {deliveries === null ? (
            <PageLoader label={t("common.loading", "Loading…")} />
          ) : deliveries.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              {t("integrations.page.noDeliveries", "Nothing sent yet. Events appear here when a call ends or a disposition changes.")}
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {deliveries.map((d) => (
                <li key={d.id} className="rounded-2xl border border-white bg-white/60 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-all font-mono text-xs font-semibold text-ink">{d.eventType}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS_STYLES[d.status])}>{d.status}</span>
                    <span className="ml-auto text-[11.5px] text-ink-muted">{fmtDate(d.createdAt)} UTC</span>
                    {d.status !== "success" && (
                      <EditOnly sub="integrations.main">
                      <button
                        onClick={() => handleRetry(d.id)}
                        disabled={retryingId === d.id}
                        title={t("integrations.page.retry", "Retry now")}
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-accent-blue-500/10 hover:text-accent-blue-600 disabled:opacity-50 max-sm:p-3"
                      >
                        <RotateCcw size={13} className={retryingId === d.id ? "animate-spin" : ""} />
                      </button>
                      </EditOnly>
                    )}
                  </div>
                  <p className="mt-1 break-words text-xs text-ink-muted">
                    {t("integrations.page.attempts", "Attempts")}: {d.attempts}
                    {d.responseStatus ? ` · HTTP ${d.responseStatus}` : ""}
                    {d.status === "pending" && d.attempts > 0 ? ` · ${t("integrations.page.nextAttempt", "next try")} ${fmtDate(d.nextAttemptAt)} UTC` : ""}
                    {d.error ? ` · ${d.error}` : ""}
                    {d.status === "success" && d.detail ? ` · ${d.detail}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Drawer>
    </>
  );
}
