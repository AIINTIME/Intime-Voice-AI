"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, PhoneCall, Wifi } from "lucide-react";
import { IntegrationsPageHeader, ContentRegion, BlueButton } from "@/features/integrations/components/integrations-shell";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusPill } from "@/components/ui/status-pill";
import {
  secondaryCarriers,
  secondaryCarrierMeta,
  type SecondaryCarrierConnection,
  type SecondaryCarrierStatus,
} from "@/features/integrations/data/integrations";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

const statusMeta: Record<SecondaryCarrierStatus, { key: string; fallback: string; status: "success" | "warning" | "neutral" }> = {
  not_configured: { key: "integrations.telephony.status.notConfigured", fallback: "Not Configured", status: "neutral" },
  configured: { key: "integrations.telephony.status.configuredStandby", fallback: "Configured — Standby", status: "warning" },
  standby: { key: "integrations.telephony.status.configuredStandby", fallback: "Configured — Standby", status: "warning" },
  active: { key: "integrations.telephony.status.active", fallback: "Active", status: "success" },
};

export default function TelephonyPage() {
  const t = useT();
  const [carriers, setCarriers] = useState(secondaryCarriers);
  const [testState, setTestState] = useState<Record<string, "idle" | "testing" | "done">>({});

  const anyConnected = carriers.some((c) => c.status !== "not_configured");

  function connect(id: string) {
    setCarriers((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, status: "configured", authStatus: "connected", failoverPriority: (prev.filter((x) => x.status !== "not_configured").length || 0) + 1 }
          : c
      )
    );
  }

  function updateTrigger(id: string, seconds: number) {
    setCarriers((prev) => prev.map((c) => (c.id === id ? { ...c, failoverTriggerSeconds: seconds } : c)));
  }

  function testConnection(id: string) {
    setTestState((s) => ({ ...s, [id]: "testing" }));
    setTimeout(() => setTestState((s) => ({ ...s, [id]: "done" })), 900);
  }

  return (
    <>
      <IntegrationsPageHeader title={t("integrations.telephony.title", "Telephony")} />

      <ContentRegion className="p-6">
        <div className="flex flex-col gap-5">
          {!anyConnected && (
            <div className="flex items-start gap-3 rounded-2xl border border-status-warning bg-status-warning-bg px-5 py-4 text-status-warning-text dark:border-status-warning/40 dark:bg-status-warning/10 dark:text-status-warning">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <p className="text-sm">
                <span className="font-semibold">{t("integrations.telephony.noCarrierWarningBold", "No secondary carrier configured.")}</span> {t("integrations.telephony.noCarrierWarningRest", "A Vobiz outage will stop all calls with no failover.")}
              </p>
            </div>
          )}

          {/* Primary — Vobiz, links to SIP Trunk for live health */}
          <GlassCard className="flex items-center justify-between p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-blue-50 dark:bg-accent-blue-500/10">
                <PhoneCall size={20} className="text-accent-blue-600 dark:text-accent-blue-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-display text-base font-bold text-ink dark:text-ink-dark">Vobiz</p>
                  <span className="rounded-full bg-accent-blue-500 px-2 py-0.5 text-[10px] font-semibold text-white">{t("integrations.telephony.primaryBadge", "PRIMARY")}</span>
                </div>
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{t("integrations.telephony.primaryConfigured", "Primary — configured")}</p>
              </div>
            </div>
            <Link
              href="/calls/sip-trunk"
              className="flex items-center gap-1.5 text-xs font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400"
            >
              {t("integrations.telephony.viewLiveHealth", "View live health on SIP Trunk")} <ArrowUpRight size={13} />
            </Link>
          </GlassCard>

          {carriers.map((carrier) => (
            <CarrierCard
              key={carrier.id}
              carrier={carrier}
              onConnect={() => connect(carrier.id)}
              onTriggerChange={(s) => updateTrigger(carrier.id, s)}
              testState={testState[carrier.id] ?? "idle"}
              onTest={() => testConnection(carrier.id)}
            />
          ))}
        </div>
      </ContentRegion>
    </>
  );
}

function CarrierCard({
  carrier,
  onConnect,
  onTriggerChange,
  testState,
  onTest,
}: {
  carrier: SecondaryCarrierConnection;
  onConnect: () => void;
  onTriggerChange: (seconds: number) => void;
  testState: "idle" | "testing" | "done";
  onTest: () => void;
}) {
  const t = useT();
  const meta = secondaryCarrierMeta[carrier.provider];
  const sm = statusMeta[carrier.status];
  const connected = carrier.status !== "not_configured";

  return (
    <GlassCard className="flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-blue-50 dark:bg-accent-blue-500/10">
            <PhoneCall size={20} className="text-accent-blue-600 dark:text-accent-blue-400" />
          </div>
          <div>
            <p className="font-display text-base font-bold text-ink dark:text-ink-dark">{meta.label}</p>
            <StatusPill status={sm.status}>{t(sm.key, sm.fallback)}</StatusPill>
          </div>
        </div>

        {connected ? (
          <ToolbarButton variant="secondary" onClick={onTest} disabled={testState === "testing"}>
            <Wifi size={14} /> {testState === "testing" ? t("integrations.telephony.testing", "Testing…") : t("integrations.telephony.testConnection", "Test Connection")}
          </ToolbarButton>
        ) : (
          <BlueButton onClick={onConnect}>{t("integrations.telephony.addCarrier", "Add Carrier")}</BlueButton>
        )}
      </div>

      {testState === "done" && (
        <div className="rounded-xl bg-status-success-bg px-4 py-2.5 text-sm text-status-success-text dark:bg-status-success/15 dark:text-status-success">
          {t("integrations.telephony.connectionHealthy", "Connection healthy — handshake completed in 340ms.")}
        </div>
      )}

      {connected && (
        <div className="grid grid-cols-2 gap-4 border-t border-ink/10 pt-4 dark:border-white/10">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("integrations.telephony.failoverPriority", "Failover Priority")}
            </p>
            <div className="flex items-center gap-2 rounded-xl bg-base px-3 py-2 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-blue-500 text-[10px] font-bold text-white">
                {carrier.failoverPriority ?? "—"}
              </span>
              <span className="text-sm text-ink dark:text-ink-dark">{t("integrations.telephony.failoverPriorityDesc", "Order carrier is tried after primary")}</span>
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("integrations.telephony.failoverTrigger", "Failover Trigger")}
            </p>
            <div className="flex items-center gap-2 rounded-xl bg-base px-3 py-2 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <span className="text-sm text-ink dark:text-ink-dark">{t("integrations.telephony.failoverTriggerDesc", "Switch if primary unreachable for")}</span>
              <input
                type="number"
                min={5}
                value={carrier.failoverTriggerSeconds}
                onChange={(e) => onTriggerChange(Number(e.target.value))}
                className={cn(
                  "w-16 rounded-lg bg-white px-2 py-1 text-center text-sm text-ink outline-none dark:bg-black/30 dark:text-ink-dark"
                )}
              />
              <span className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("integrations.telephony.seconds", "sec")}</span>
            </div>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
