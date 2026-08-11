"use client";

import { useMemo, useState } from "react";
import { MessageCircleMore, RefreshCcw, Send } from "lucide-react";
import { IntegrationsPageHeader, ToolbarRow, ContentRegion, AmberButton } from "@/components/integrations/integrations-shell";
import { ToolbarButton, ToolbarSelect } from "@/components/calls/form-controls";
import { BrandLogo } from "@/components/integrations/brand-logo";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import {
  clients,
  omnichannelChannels,
  messageTemplates,
  leadChannelMeta,
  fmtRelative,
  type OmnichannelChannel,
  type MessageTemplate,
  type LeadChannelProvider,
  type ChannelAuthStatus,
  type TemplateStatus,
} from "@/lib/integrations-data";
import { cn } from "@/lib/utils";

const authMeta: Record<ChannelAuthStatus, { label: string; status: "success" | "danger" | "warning" }> = {
  connected: { label: "Connected", status: "success" },
  error: { label: "Error", status: "danger" },
  expired: { label: "Expired", status: "warning" },
};

const templateStatusMeta: Record<TemplateStatus, { label: string; status: "success" | "warning" | "danger" }> = {
  approved: { label: "Approved", status: "success" },
  pending: { label: "Pending", status: "warning" },
  rejected: { label: "Rejected", status: "danger" },
};

const allChannels = Object.keys(leadChannelMeta) as LeadChannelProvider[];

export default function OmnichannelPage() {
  const [client, setClient] = useState("all");
  const [selected, setSelected] = useState<OmnichannelChannel | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectType, setConnectType] = useState<LeadChannelProvider>("whatsapp");

  const filtered = useMemo(
    () => omnichannelChannels.filter((c) => client === "all" || c.client === client),
    [client]
  );

  const connectedTypeIds = new Set(filtered.map((c) => c.type));

  function openConnect(type: LeadChannelProvider) {
    setConnectType(type);
    setConnectOpen(true);
  }

  return (
    <>
      <IntegrationsPageHeader title="Omnichannel" />

      <ToolbarRow>
        <ToolbarSelect
          value={client}
          onChange={setClient}
          options={[{ label: "All Clients", value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <div className="ml-auto">
          <AmberButton onClick={() => openConnect("whatsapp")}>
            <MessageCircleMore size={15} /> Connect Channel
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
                {filtered.map((ch) => (
                  <ConnectedCard key={ch.id} channel={ch} onOpen={() => setSelected(ch)} />
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              Available Lead Channels
            </h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {allChannels.map((type) => (
                <ProviderCard
                  key={type}
                  type={type}
                  connected={connectedTypeIds.has(type)}
                  onConnect={() => openConnect(type)}
                />
              ))}
            </div>
          </section>
        </div>
      </ContentRegion>

      <ChannelDetailDrawer channel={selected} onClose={() => setSelected(null)} />
      <ConnectChannelModal
        open={connectOpen}
        type={connectType}
        onTypeChange={setConnectType}
        onClose={() => setConnectOpen(false)}
      />
    </>
  );
}

function ProviderCard({
  type,
  connected,
  onConnect,
}: {
  type: LeadChannelProvider;
  connected: boolean;
  onConnect: () => void;
}) {
  const meta = leadChannelMeta[type];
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

function ConnectedCard({ channel, onOpen }: { channel: OmnichannelChannel; onOpen: () => void }) {
  const meta = leadChannelMeta[channel.type];
  const am = authMeta[channel.authStatus];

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
        <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{channel.client}</p>
        <p className="mt-1 truncate font-mono text-[11px] text-ink-muted dark:text-ink-dark-muted" title={channel.senderId}>
          {channel.senderId}
        </p>
      </div>
    </button>
  );
}

function ChannelDetailDrawer({ channel, onClose }: { channel: OmnichannelChannel | null; onClose: () => void }) {
  const [syncing, setSyncing] = useState(false);
  const [testSent, setTestSent] = useState(false);

  const templates = channel ? messageTemplates.filter((t) => t.channelId === channel.id) : [];
  const meta = channel ? leadChannelMeta[channel.type] : null;

  return (
    <Drawer
      open={!!channel}
      onClose={onClose}
      title={meta?.label ?? ""}
      subtitle={channel ? `${channel.client} · ${channel.senderId}` : ""}
      width="w-[720px]"
    >
      {channel && (
        <div className="flex flex-col gap-6 px-6 py-5">
          <div className="flex items-center justify-between">
            <StatusPill status={authMeta[channel.authStatus].status}>{authMeta[channel.authStatus].label}</StatusPill>
            <div className="flex items-center gap-2">
              <ToolbarButton
                variant="secondary"
                disabled={syncing}
                onClick={() => {
                  setSyncing(true);
                  setTimeout(() => setSyncing(false), 900);
                }}
              >
                <RefreshCcw size={14} className={cn(syncing && "animate-spin")} /> {syncing ? "Syncing…" : "Sync Template Status"}
              </ToolbarButton>
              <AmberButton onClick={() => setTestSent(true)}>
                <Send size={14} /> Send Test Message
              </AmberButton>
            </div>
          </div>

          {testSent && (
            <div className="rounded-xl bg-status-success-bg px-4 py-2.5 text-sm text-status-success-text dark:bg-status-success/15 dark:text-status-success">
              Test message sent to {channel.senderId} — delivery confirmed.
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              Templates
            </p>
            <div className="overflow-hidden rounded-xl border border-ink/10 dark:border-white/10">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[36%]" />
                  <col className="w-[20%]" />
                  <col className="w-[22%]" />
                  <col className="w-[22%]" />
                </colgroup>
                <thead className="bg-base dark:bg-base-dark">
                  <tr className="text-left text-xs text-ink-muted dark:text-ink-dark-muted">
                    <th className="px-4 py-2.5 font-medium">Template Name</th>
                    <th className="px-3 py-2.5 font-medium">Category</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Last Used</th>
                  </tr>
                </thead>
                <tbody>
                  {templates.map((t) => (
                    <TemplateRow key={t.id} template={t} />
                  ))}
                  {templates.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-ink-muted dark:text-ink-dark-muted">
                        No templates yet.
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

function TemplateRow({ template }: { template: MessageTemplate }) {
  const sm = templateStatusMeta[template.status];
  return (
    <tr
      className="border-t border-ink/10 dark:border-white/10"
      title={template.status === "rejected" ? template.rejectionReason : undefined}
    >
      <td className="truncate px-4 py-2.5 font-mono text-ink dark:text-ink-dark" title={template.name}>
        {template.name}
      </td>
      <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{template.category}</td>
      <td className="px-3 py-2.5">
        <StatusPill status={sm.status}>{sm.label}</StatusPill>
      </td>
      <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
        {template.lastUsedAt ? fmtRelative(template.lastUsedAt) : "Never"}
      </td>
    </tr>
  );
}

function ConnectChannelModal({
  open,
  type,
  onTypeChange,
  onClose,
}: {
  open: boolean;
  type: LeadChannelProvider;
  onTypeChange: (t: LeadChannelProvider) => void;
  onClose: () => void;
}) {
  const meta = leadChannelMeta[type];
  const oauth = meta.authMode === "oauth";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect Channel"
      subtitle="Give agent follow-up tool calls somewhere to actually send to"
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
        <Field label="Channel">
          <select
            value={type}
            onChange={(e) => onTypeChange(e.target.value as LeadChannelProvider)}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          >
            {(Object.keys(leadChannelMeta) as LeadChannelProvider[]).map((t) => (
              <option key={t} value={t}>
                {leadChannelMeta[t].label}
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
            You&apos;ll be redirected to {meta.label} to authorize VoiceOps.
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
            <Field label="Sender ID / Number">
              <input
                placeholder="e.g. HITADM"
                className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </Field>
          </>
        )}

        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          Template approval status is controlled by the provider — VoiceOps mirrors it and can&apos;t set it directly.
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
