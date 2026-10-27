"use client";

import { useEffect, useState } from "react";
import { Cable, Plus, RefreshCw, Trash2 } from "lucide-react";
import { IntegrationsPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/integrations/components/integrations-shell";
import { Drawer } from "@/components/ui/drawer";
import { Field, KeyValueRows, MultiSelect, TabPanel } from "@/features/agent-studio/components/agent-builder/tabs/shared";
import { useT } from "@/lib/i18n/language-provider";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import {
  listIntegrations,
  createIntegration,
  updateIntegration,
  deleteIntegration,
  testIntegration,
  type IntegrationRecord,
  type IntegrationHeader,
} from "@/features/integrations/api/integrations";
import { PageLoader } from "@/components/ui/loader";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

export default function IntegrationsPage() {
  const t = useT();
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<IntegrationRecord | "new" | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [headers, setHeaders] = useState<IntegrationHeader[]>([]);
  const [agentIds, setAgentIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean; message: string } | null>(null);

  function refresh() {
    setLoading(true);
    listIntegrations().then((res) => setIntegrations(res.integrations)).catch(() => setIntegrations([])).finally(() => setLoading(false));
  }

  useEffect(() => {
    refresh();
    listAgents({ pageSize: 100 }).then((res) => setAgents(res.agents)).catch(() => setAgents([]));
  }, []);

  function openNew() {
    setName("");
    setUrl("");
    setHeaders([]);
    setAgentIds([]);
    setEditing("new");
  }

  function openEdit(integration: IntegrationRecord) {
    setName(integration.name);
    setUrl(integration.url);
    setHeaders(integration.headers);
    setAgentIds(integration.agentIds);
    setEditing(integration);
  }

  async function handleSave() {
    setSaving(true);
    try {
      const input = { name: name.trim(), url: url.trim(), headers, agentIds };
      if (editing === "new") {
        await createIntegration(input);
      } else if (editing) {
        await updateIntegration(editing.id, input);
      }
      setEditing(null);
      refresh();
    } catch {
      // Keep the drawer open with the user's edits intact so they can retry.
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

  const canSave = name.trim().length > 0 && url.trim().length > 0;
  const headerRows = headers.map((h) => ({ key: h.key, value: h.value }));

  return (
    <>
      <IntegrationsPageHeader
        title={t("integrations.page.title", "Integrations")}
        subtitle={t("integrations.page.subtitle", "Connect external systems — CRMs, lead sources, automation tools like n8n or Zapier")}
      />

      <ToolbarRow>
        <div className="ml-auto">
          <BlueButton onClick={openNew}>
            <Plus size={15} /> {t("integrations.page.connectExternal", "Connect External")}
          </BlueButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {loading ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : integrations.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Cable className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t("integrations.page.emptyState", "No integrations connected yet — click \"Connect External\" to add one.")}
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted [&>th]:bg-[#F1F2F5] [&>th]:px-4 [&>th]:py-3 dark:[&>th]:bg-[#0E0F15]">
                  <th className="w-[20%]">{t("integrations.page.columns.name", "Name")}</th>
                  <th className="w-[30%]">{t("integrations.page.columns.url", "URL")}</th>
                  <th className="w-[25%]">{t("integrations.page.columns.agents", "Agents")}</th>
                  <th className="w-[15%]">{t("integrations.page.columns.createdDate", "Created Date")}</th>
                  <th className="w-[10%]" />
                </tr>
              </thead>
              <tbody>
                {integrations.map((i) => (
                  <tr
                    key={i.id}
                    onClick={() => openEdit(i)}
                    className="cursor-pointer border-t border-ink/10 hover:bg-ink/[0.02] dark:border-white/10 dark:hover:bg-white/[0.02]"
                  >
                    <td className="truncate px-4 py-3 font-medium text-ink dark:text-ink-dark">{i.name}</td>
                    <td className="truncate px-4 py-3 font-mono text-xs text-ink-muted dark:text-ink-dark-muted">{i.url}</td>
                    <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">
                      {i.agentNames.length > 0 ? i.agentNames.join(", ") : t("integrations.page.allAgents", "All Agents")}
                    </td>
                    <td className="px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{fmtDate(i.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleTest(i.id)}
                          disabled={testingId === i.id}
                          title={t("integrations.page.test", "Test")}
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-accent-blue-500/10 hover:text-accent-blue-600 dark:text-ink-dark-muted"
                        >
                          <RefreshCw size={13} className={testingId === i.id ? "animate-spin" : ""} />
                        </button>
                        <button
                          onClick={() => handleDelete(i.id)}
                          title={t("common.delete", "Delete")}
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/15"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {testResult?.id === i.id && (
                        <p className={`mt-1 text-xs ${testResult.ok ? "text-status-success-text dark:text-status-success" : "text-status-danger-text dark:text-status-danger"}`}>
                          {testResult.message}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ContentRegion>

      <Drawer
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === "new" ? t("integrations.page.connectExternal", "Connect External") : (editing?.name ?? "")}
        subtitle={t("integrations.page.drawerSubtitle", "A real webhook — most often an n8n/Zapier/Make endpoint that handles the external system for you.")}
        width="w-[560px]"
      >
        <TabPanel>
          <Field label={t("integrations.page.name", "Name")}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Salesforce via n8n"
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              autoFocus
            />
          </Field>
          <Field label={t("integrations.page.url", "Webhook URL")}>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://n8n.example.com/webhook/leads"
              className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </Field>
          <KeyValueRows
            label={t("integrations.page.headers", "Headers (for auth tokens, etc.)")}
            rows={headerRows}
            onChange={(rows) => setHeaders(rows)}
            emptyLabel={t("integrations.page.noHeaders", "No headers configured")}
          />
          <MultiSelect
            label={t("integrations.page.agentsLabel", "Agents")}
            selected={agentIds}
            onChange={setAgentIds}
            options={agents.map((a) => ({ value: a.id, label: a.name }))}
            hint={t("integrations.page.agentsHint", "Leave empty to apply account-wide, to every agent's data.")}
          />
        </TabPanel>

        <div className="flex justify-end gap-2 border-t border-ink/10 px-6 py-4 dark:border-white/10">
          <button
            onClick={() => setEditing(null)}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <BlueButton disabled={!canSave || saving} onClick={handleSave}>
            {saving ? t("common.saving", "Saving...") : t("common.save", "Save")}
          </BlueButton>
        </div>
      </Drawer>
    </>
  );
}
