"use client";

import { useMemo, useState } from "react";
import { Building2, RefreshCcw } from "lucide-react";
import { IntegrationsPageHeader, ToolbarRow, ContentRegion, AmberButton } from "@/components/integrations/integrations-shell";
import { ToolbarButton, ToolbarSelect } from "@/components/calls/form-controls";
import { BrandLogo } from "@/components/integrations/brand-logo";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import {
  clients,
  crmConnections,
  crmProviderMeta,
  crmSyncRuns,
  contactFields,
  fmtRelative,
  fmtDateTime,
  type CRMConnection,
  type CRMProvider,
  type CRMAuthStatus,
  type CRMSyncRun,
} from "@/lib/integrations-data";
import { cn } from "@/lib/utils";

const authMeta: Record<CRMAuthStatus, { label: string; status: "success" | "danger" | "warning" }> = {
  connected: { label: "Connected", status: "success" },
  error: { label: "Error", status: "danger" },
  expired: { label: "Expired", status: "warning" },
};

const allProviders = Object.keys(crmProviderMeta) as CRMProvider[];

export default function CRMPage() {
  const [client, setClient] = useState("all");
  const [selected, setSelected] = useState<CRMConnection | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectProvider, setConnectProvider] = useState<CRMProvider>("salesforce");

  const filtered = useMemo(
    () => crmConnections.filter((c) => client === "all" || c.client === client),
    [client]
  );

  const connectedProviderIds = new Set(filtered.map((c) => c.provider));

  function openConnect(provider: CRMProvider) {
    setConnectProvider(provider);
    setConnectOpen(true);
  }

  return (
    <>
      <IntegrationsPageHeader title="CRM" />

      <ToolbarRow>
        <ToolbarSelect
          value={client}
          onChange={setClient}
          options={[{ label: "All Clients", value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <div className="ml-auto">
          <AmberButton onClick={() => openConnect("salesforce")}>
            <Building2 size={15} /> Connect CRM
          </AmberButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        <div className="flex flex-col gap-8">
          {filtered.length > 0 && (
            <section>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                Connected
              </h3>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {filtered.map((conn) => (
                  <ConnectedCard key={conn.id} conn={conn} onOpen={() => setSelected(conn)} />
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              Available CRMs
            </h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {allProviders.map((p) => (
                <ProviderCard
                  key={p}
                  provider={p}
                  connected={connectedProviderIds.has(p)}
                  onConnect={() => openConnect(p)}
                />
              ))}
            </div>
          </section>
        </div>
      </ContentRegion>

      <CRMDetailDrawer conn={selected} onClose={() => setSelected(null)} />
      <ConnectCRMModal
        open={connectOpen}
        provider={connectProvider}
        onProviderChange={setConnectProvider}
        onClose={() => setConnectOpen(false)}
      />
    </>
  );
}

function ProviderCard({
  provider,
  connected,
  onConnect,
}: {
  provider: CRMProvider;
  connected: boolean;
  onConnect: () => void;
}) {
  const meta = crmProviderMeta[provider];
  return (
    <button
      onClick={onConnect}
      disabled={connected}
      className={cn(
        "group flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border-2 border-ink/15 bg-white/70 p-4 text-center shadow-neu-raised-sm backdrop-blur-lg transition-all duration-200 ease-soft",
        "dark:border-white/10 dark:bg-black/30",
        connected ? "cursor-default opacity-60" : "hover:-translate-y-0.5 hover:shadow-xl hover:border-accent-amber-300 dark:hover:border-accent-amber-500/40"
      )}
    >
      <BrandLogo icon={meta.icon} fallback={meta.fallback} size={36} />
      <span className="line-clamp-2 text-xs font-semibold text-ink dark:text-ink-dark">{meta.label}</span>
      {connected ? (
        <span className="text-[10px] font-medium text-status-success-text dark:text-status-success">Connected</span>
      ) : (
        <span className="text-[10px] font-medium text-accent-amber-600 opacity-0 transition-opacity group-hover:opacity-100 dark:text-accent-amber-400">
          Connect
        </span>
      )}
    </button>
  );
}

function ConnectedCard({ conn, onOpen }: { conn: CRMConnection; onOpen: () => void }) {
  const meta = crmProviderMeta[conn.provider];
  const am = authMeta[conn.authStatus];

  return (
    <button
      onClick={onOpen}
      className="flex aspect-square flex-col justify-between rounded-2xl border-2 border-ink/15 bg-white/70 p-4 text-left shadow-neu-raised-sm backdrop-blur-lg transition-all duration-200 ease-soft hover:-translate-y-0.5 hover:shadow-xl dark:border-white/10 dark:bg-black/30"
    >
      <div className="flex items-start justify-between">
        <BrandLogo icon={meta.icon} fallback={meta.fallback} size={32} />
        <StatusPill status={am.status} className="shrink-0">{am.label}</StatusPill>
      </div>
      <div>
        <p className="line-clamp-1 font-display text-sm font-bold text-ink dark:text-ink-dark">{meta.label}</p>
        <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{conn.client}</p>
        <p className="mt-1 text-[11px] text-ink-muted dark:text-ink-dark-muted">
          {conn.recordsSyncedCount.toLocaleString()} synced · {fmtRelative(conn.lastSyncedAt)}
        </p>
      </div>
    </button>
  );
}

function CRMDetailDrawer({ conn, onClose }: { conn: CRMConnection | null; onClose: () => void }) {
  const [forceSyncing, setForceSyncing] = useState(false);
  const [expandedRun, setExpandedRun] = useState<string | null>(null);

  const runs = conn ? crmSyncRuns.filter((r) => r.connectionId === conn.id) : [];
  const meta = conn ? crmProviderMeta[conn.provider] : null;

  return (
    <Drawer
      open={!!conn}
      onClose={onClose}
      title={meta?.label ?? ""}
      subtitle={conn ? `${conn.client} · ${conn.recordsSyncedCount.toLocaleString()} records synced` : ""}
      width="w-[720px]"
    >
      {conn && (
        <div className="flex flex-col gap-6 px-6 py-5">
          <div className="flex items-center justify-between">
            <StatusPill status={authMeta[conn.authStatus].status}>{authMeta[conn.authStatus].label}</StatusPill>
            <ToolbarButton
              variant="secondary"
              disabled={forceSyncing}
              onClick={() => {
                setForceSyncing(true);
                setTimeout(() => setForceSyncing(false), 1000);
              }}
            >
              <RefreshCcw size={14} className={cn(forceSyncing && "animate-spin")} /> {forceSyncing ? "Syncing…" : "Force Sync Now"}
            </ToolbarButton>
          </div>

          {/* Field mapping */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              Field Mapping
            </p>
            <div className="overflow-hidden rounded-xl border border-ink/10 dark:border-white/10">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[38%]" />
                  <col className="w-[38%]" />
                  <col className="w-[24%]" />
                </colgroup>
                <thead className="bg-base dark:bg-base-dark">
                  <tr className="text-left text-xs text-ink-muted dark:text-ink-dark-muted">
                    <th className="px-4 py-2.5 font-medium">CRM Field</th>
                    <th className="px-4 py-2.5 font-medium">VoiceOps Field</th>
                    <th className="px-4 py-2.5 font-medium">Type Check</th>
                  </tr>
                </thead>
                <tbody>
                  {conn.fieldMapping.map((fm, i) => (
                    <tr key={i} className="border-t border-ink/10 dark:border-white/10">
                      <td className="truncate px-4 py-2.5 font-mono text-ink dark:text-ink-dark" title={fm.crmField}>
                        {fm.crmField}
                      </td>
                      <td className="truncate px-4 py-2.5 text-ink dark:text-ink-dark" title={fm.contactField}>
                        {fm.contactField}
                      </td>
                      <td className="px-4 py-2.5" title={fm.mismatchReason}>
                        <StatusPill status={fm.typeCheck === "valid" ? "success" : "danger"}>
                          {fm.typeCheck === "valid" ? "Valid" : "Mismatch"}
                        </StatusPill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {conn.fieldMapping.some((fm) => fm.typeCheck === "mismatch") && (
              <p className="mt-2 text-xs text-status-danger-text dark:text-status-danger">
                Mismatched fields block save — fix the mapping before this connection can sync again.
              </p>
            )}
          </div>

          {/* Sync log */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              Sync Log
            </p>
            <div className="overflow-hidden rounded-xl border border-ink/10 dark:border-white/10">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[30%]" />
                  <col className="w-[18%]" />
                  <col className="w-[18%]" />
                  <col className="w-[16%]" />
                  <col className="w-[18%]" />
                </colgroup>
                <thead className="bg-base dark:bg-base-dark">
                  <tr className="text-left text-xs text-ink-muted dark:text-ink-dark-muted">
                    <th className="px-4 py-2.5 font-medium">Run Time</th>
                    <th className="px-3 py-2.5 font-medium">Created</th>
                    <th className="px-3 py-2.5 font-medium">Updated</th>
                    <th className="px-3 py-2.5 font-medium">Failed</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <SyncRunRow
                      key={r.id}
                      run={r}
                      expanded={expandedRun === r.id}
                      onToggle={() => setExpandedRun((e) => (e === r.id ? null : r.id))}
                    />
                  ))}
                  {runs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-ink-muted dark:text-ink-dark-muted">
                        No sync runs recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}

function SyncRunRow({
  run,
  expanded,
  onToggle,
}: {
  run: CRMSyncRun;
  expanded: boolean;
  onToggle: () => void;
}) {
  const failed = run.recordsFailed > 0;
  return (
    <>
      <tr
        onClick={failed ? onToggle : undefined}
        className={cn(
          "border-t border-ink/10 dark:border-white/10",
          failed && "cursor-pointer hover:bg-status-danger-bg/40 dark:hover:bg-status-danger/10"
        )}
      >
        <td className="truncate px-4 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtDateTime(run.startedAt)}</td>
        <td className="truncate px-3 py-2.5 text-ink dark:text-ink-dark">{run.recordsCreated}</td>
        <td className="truncate px-3 py-2.5 text-ink dark:text-ink-dark">{run.recordsUpdated}</td>
        <td className="truncate px-3 py-2.5 text-ink dark:text-ink-dark">{run.recordsFailed}</td>
        <td className="px-3 py-2.5">
          <StatusPill status={failed ? "danger" : "success"}>{failed ? "Errors" : "Clean"}</StatusPill>
        </td>
      </tr>
      {expanded && failed && (
        <tr className="border-t border-ink/10 bg-status-danger-bg/30 dark:border-white/10 dark:bg-status-danger/5">
          <td colSpan={5} className="px-4 py-3 text-xs text-status-danger-text dark:text-status-danger">
            {run.errorSummary}
          </td>
        </tr>
      )}
    </>
  );
}

function ConnectCRMModal({
  open,
  provider,
  onProviderChange,
  onClose,
}: {
  open: boolean;
  provider: CRMProvider;
  onProviderChange: (p: CRMProvider) => void;
  onClose: () => void;
}) {
  const meta = crmProviderMeta[provider];
  const oauth = meta.authMode === "oauth";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect CRM"
      subtitle="Pull leads directly into Contacts so speed-to-lead isn't gated on a manual export"
      footer={
        <>
          <ToolbarButton variant="secondary" onClick={onClose}>
            Cancel
          </ToolbarButton>
          <AmberButton onClick={onClose}>{oauth ? "Continue to OAuth" : "Connect"}</AmberButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Provider">
          <select
            value={provider}
            onChange={(e) => onProviderChange(e.target.value as CRMProvider)}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          >
            {(Object.keys(crmProviderMeta) as CRMProvider[]).map((p) => (
              <option key={p} value={p}>
                {crmProviderMeta[p].label}
              </option>
            ))}
          </select>
        </Field>

        <div className="flex items-center gap-3 rounded-xl bg-base px-4 py-3 dark:bg-base-dark">
          <BrandLogo icon={meta.icon} fallback={meta.fallback} size={28} />
          <span className="text-sm font-medium text-ink dark:text-ink-dark">{meta.label}</span>
        </div>

        {oauth ? (
          <div className="rounded-xl bg-accent-amber-50 px-4 py-3 text-sm text-accent-amber-700 dark:bg-accent-amber-500/10 dark:text-accent-amber-300">
            You&apos;ll be redirected to {meta.label} to authorize VoiceOps. Field mapping is configured after authorization completes.
          </div>
        ) : (
          <>
            <Field label="API Key">
              <input
                type="password"
                placeholder="••••••••••••••••"
                className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </Field>
            <Field label="Account Region / Endpoint">
              <input
                placeholder="e.g. in-1"
                className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </Field>
          </>
        )}

        <Field label="Sync Direction">
          <select className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark">
            <option>Inbound only — CRM → VoiceOps</option>
            <option>Bidirectional</option>
          </select>
        </Field>

        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          Field mapping onto {contactFields.join(", ")} is configured next, and validated before it can be saved.
        </p>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
        {label}
      </label>
      {children}
    </div>
  );
}
