"use client";

import { useState } from "react";
import { Eye, EyeOff, PhoneCall, ShieldCheck, Network } from "lucide-react";
import { CallsPageHeader, ContentRegion } from "@/components/calls/calls-shell";
import { ToolbarButton } from "@/components/calls/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { trunks, type Trunk, type TrunkStatus } from "@/lib/calls-data";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export default function SipTrunkPage() {
  const t = useT();
  const statusMeta: Record<TrunkStatus, { label: string; dot: string; text: string }> = {
    healthy: { label: t("calls.sipTrunk.status.healthy", "Healthy"), dot: "bg-accent-blue-500", text: "text-accent-blue-600 dark:text-accent-blue-400" },
    degraded: { label: t("calls.sipTrunk.status.degraded", "Degraded"), dot: "bg-status-warning", text: "text-status-warning-text dark:text-status-warning" },
    down: { label: t("calls.sipTrunk.status.down", "Down"), dot: "bg-status-danger", text: "text-status-danger-text dark:text-status-danger" },
    not_configured: { label: t("calls.sipTrunk.status.notConfigured", "Not configured — Phase 2"), dot: "bg-ink/20 dark:bg-white/20", text: "text-ink-muted dark:text-ink-dark-muted" },
  };

  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [testCallSent, setTestCallSent] = useState<Record<string, boolean>>({});

  return (
    <>
      <CallsPageHeader title={t("calls.sipTrunk.title", "SIP Trunk")} subtitle={t("calls.sectionLabel", "Calls")} />

      <ContentRegion className="p-6">
        <div className="flex flex-col gap-5">
          {trunks.map((trunk) => (
            <TrunkCard
              key={trunk.id}
              trunk={trunk}
              revealed={!!revealed[trunk.id]}
              onToggleReveal={() => setRevealed((r) => ({ ...r, [trunk.id]: !r[trunk.id] }))}
              testCallSent={!!testCallSent[trunk.id]}
              onSendTestCall={() => setTestCallSent((s) => ({ ...s, [trunk.id]: true }))}
            />
          ))}
        </div>
      </ContentRegion>
    </>
  );
}

function TrunkCard({
  trunk,
  revealed,
  onToggleReveal,
  testCallSent,
  onSendTestCall,
}: {
  trunk: Trunk;
  revealed: boolean;
  onToggleReveal: () => void;
  testCallSent: boolean;
  onSendTestCall: () => void;
}) {
  const t = useT();
  const statusMeta: Record<TrunkStatus, { label: string; dot: string; text: string }> = {
    healthy: { label: t("calls.sipTrunk.status.healthy", "Healthy"), dot: "bg-accent-blue-500", text: "text-accent-blue-600 dark:text-accent-blue-400" },
    degraded: { label: t("calls.sipTrunk.status.degraded", "Degraded"), dot: "bg-status-warning", text: "text-status-warning-text dark:text-status-warning" },
    down: { label: t("calls.sipTrunk.status.down", "Down"), dot: "bg-status-danger", text: "text-status-danger-text dark:text-status-danger" },
    not_configured: { label: t("calls.sipTrunk.status.notConfigured", "Not configured — Phase 2"), dot: "bg-ink/20 dark:bg-white/20", text: "text-ink-muted dark:text-ink-dark-muted" },
  };
  const meta = statusMeta[trunk.status];
  const notConfigured = trunk.status === "not_configured";

  if (notConfigured) {
    return (
      <GlassCard className="flex items-center justify-between p-5 opacity-70">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-ink/5 dark:bg-white/5">
            <Network size={20} className="text-ink-muted dark:text-ink-dark-muted" />
          </div>
          <div>
            <p className="font-display text-base font-bold text-ink dark:text-ink-dark">{trunk.label}</p>
            <p className="flex items-center gap-1.5 text-xs text-ink-muted dark:text-ink-dark-muted">
              <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
              {meta.label}
            </p>
          </div>
        </div>
        <span className="text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
          {t("calls.sipTrunk.singleCarrierRisk", "Single-carrier risk: no failover trunk configured")}
        </span>
      </GlassCard>
    );
  }

  return (
    <GlassCard className="flex flex-col gap-5 p-6">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-blue-50 dark:bg-accent-blue-500/10">
            <Network size={20} className="text-accent-blue-600 dark:text-accent-blue-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="font-display text-base font-bold text-ink dark:text-ink-dark">{trunk.label}</p>
              {trunk.isPrimary && (
                <span className="rounded-full bg-accent-blue-500 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {t("calls.sipTrunk.primary", "PRIMARY")}
                </span>
              )}
            </div>
            <p className={cn("flex items-center gap-1.5 text-xs font-medium", meta.text)}>
              <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
              {meta.label}
            </p>
          </div>
        </div>
        <ToolbarButton variant="primary" onClick={onSendTestCall}>
          <PhoneCall size={14} /> {t("calls.sipTrunk.sendTestCall", "Send Test Call")}
        </ToolbarButton>
      </div>

      {testCallSent && (
        <div className="flex items-center gap-2 rounded-xl bg-status-success-bg px-4 py-2.5 text-sm text-status-success-text dark:bg-status-success/15 dark:text-status-success">
          <ShieldCheck size={15} /> {t("calls.sipTrunk.testCallPlaced", `Test call placed via ${trunk.label} — check agent console for connection status.`)}
        </div>
      )}

      {/* CPS / Concurrency bars */}
      <div className="grid grid-cols-2 gap-4">
        <UsageBar label={t("calls.sipTrunk.cps", "CPS")} current={trunk.cpsCurrent} limit={trunk.cpsLimit} />
        <UsageBar label={t("calls.sipTrunk.concurrency", "Concurrency")} current={trunk.concurrencyCurrent} limit={trunk.concurrencyLimit} />
      </div>

      {/* Credentials */}
      <div className="flex items-center justify-between rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
        <div>
          <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{t("calls.sipTrunk.credentials", "Credentials")}</p>
          <p className="font-mono text-sm text-ink dark:text-ink-dark">
            {trunk.credentialUser} · {revealed ? trunk.credentialSecretFull : trunk.credentialSecretMasked}
          </p>
        </div>
        <button
          onClick={onToggleReveal}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10"
        >
          {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
          {revealed ? t("calls.sipTrunk.hide", "Hide") : t("calls.sipTrunk.reveal", "Reveal")}
        </button>
      </div>

      {/* IP ACL */}
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("calls.sipTrunk.ipAcl", "IP ACL")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {trunk.ipAcl.map((ip) => (
            <span key={ip} className="rounded-full bg-ink/5 px-2.5 py-1 font-mono text-xs text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
              {ip}
            </span>
          ))}
        </div>
      </div>

      {/* Origination URIs */}
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("calls.sipTrunk.originationUris", "Origination URIs — failover order (top = first)")}
        </p>
        <ol className="flex flex-col gap-1.5">
          {trunk.originationUris.map((o, i) => (
            <li
              key={o.uri}
              className="flex items-center gap-3 rounded-lg bg-base px-3 py-2 text-sm shadow-neu-raised-sm dark:bg-base-dark dark:shadow-neu-raised-dark"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-blue-500 text-[10px] font-bold text-white">
                {i + 1}
              </span>
              <span className="flex-1 font-mono text-ink dark:text-ink-dark">{o.uri}</span>
              <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("calls.sipTrunk.priority", "priority")} {o.priority} · {t("calls.sipTrunk.weight", "weight")} {o.weight}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </GlassCard>
  );
}

function UsageBar({ label, current, limit }: { label: React.ReactNode; current: number; limit: number }) {
  const pct = limit ? Math.min(100, Math.round((current / limit) * 100)) : 0;
  const danger = pct >= 90;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-ink dark:text-ink-dark">{label}</span>
        <span className="text-ink-muted dark:text-ink-dark-muted">
          {current} / {limit}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-ink/10 dark:bg-white/10">
        <div
          className={cn("h-full rounded-full transition-all", danger ? "bg-status-danger" : "bg-accent-blue-500")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
