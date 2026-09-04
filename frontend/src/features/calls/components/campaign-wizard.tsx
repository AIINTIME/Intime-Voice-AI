"use client";

import { useMemo, useState } from "react";
import { Check, ChevronRight, AlertTriangle, ShieldCheck } from "lucide-react";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { contacts, clients } from "@/features/calls/data/calls";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

const steps = ["Audience", "Agent & Prompt Version", "Compliance & Schedule", "Review"] as const;
type Step = (typeof steps)[number];

const stepKeys: Record<Step, string> = {
  "Audience": "calls.campaignWizard.steps.audience",
  "Agent & Prompt Version": "calls.campaignWizard.steps.agentPromptVersion",
  "Compliance & Schedule": "calls.campaignWizard.steps.complianceSchedule",
  "Review": "calls.campaignWizard.steps.review",
};

const agentOptions = [
  "HIT Inbound Admissions",
  "HIT Outbound Admissions",
  "HIT Support Concierge",
  "HIT Billing Assistant",
  "HIT Callback Scheduler",
];

export function CampaignWizard({ onLaunch, onCancel }: { onLaunch: () => void; onCancel: () => void }) {
  const t = useT();
  const [stepIdx, setStepIdx] = useState(0);
  const step: Step = steps[stepIdx];

  const [name, setName] = useState("");
  const [client, setClient] = useState(clients[0]);
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [agent, setAgent] = useState(agentOptions[0]);
  const [promptVersion, setPromptVersion] = useState("v3.2");
  const [callingStart, setCallingStart] = useState("09:00");
  const [callingEnd, setCallingEnd] = useState("19:00");
  const [dndScrubbed, setDndScrubbed] = useState(false);
  const [cpsLimit, setCpsLimit] = useState(10);

  const audienceCount = useMemo(() => {
    if (tagFilter.length === 0) return contacts.filter((c) => c.client === client).length;
    return contacts.filter((c) => c.client === client && c.tags.some((tag) => tagFilter.includes(tag))).length;
  }, [client, tagFilter]);

  const flaggedDndCount = useMemo(
    () => contacts.filter((c) => c.client === client && c.dndStatus === "flagged").length,
    [client]
  );

  const withinTraiHours = callingStart >= "08:00" && callingEnd <= "21:00";
  const gatePassed = dndScrubbed && withinTraiHours && audienceCount > 0;

  const gateReasons: string[] = [];
  if (!dndScrubbed) gateReasons.push(t("calls.campaignWizard.gateReasonDndScrub", "DND scrub not confirmed"));
  if (!withinTraiHours) gateReasons.push(t("calls.campaignWizard.gateReasonHours", "Calling hours outside TRAI-permitted window (8 AM–9 PM)"));
  if (audienceCount === 0) gateReasons.push(t("calls.campaignWizard.gateReasonEmptyAudience", "Audience is empty"));

  const allTags = Array.from(new Set(contacts.flatMap((c) => c.tags)));

  return (
    <div className="flex h-full flex-col">
      {/* Step indicator */}
      <div className="flex shrink-0 items-center gap-2 border-b border-ink/10 px-6 py-4 dark:border-white/10">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                i < stepIdx
                  ? "bg-status-success text-white"
                  : i === stepIdx
                  ? "bg-gradient-accent text-white"
                  : "bg-ink/10 text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted"
              )}
            >
              {i < stepIdx ? <Check size={13} /> : i + 1}
            </div>
            <span
              className={cn(
                "text-sm font-medium",
                i === stepIdx ? "text-ink dark:text-ink-dark" : "text-ink-muted dark:text-ink-dark-muted"
              )}
            >
              {t(stepKeys[s], s)}
            </span>
            {i < steps.length - 1 && <ChevronRight size={14} className="text-ink-muted dark:text-ink-dark-muted" />}
          </div>
        ))}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-6 py-6">
        {step === "Audience" && (
          <div className="flex max-w-lg flex-col gap-4">
            <Field label={t("calls.campaignWizard.campaignName", "Campaign Name")}>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("calls.campaignWizard.campaignNamePlaceholder", "e.g. Fall Admissions Push")}
                className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </Field>
            <Field label={t("calls.campaignWizard.client", "Client")}>
              <select
                value={client}
                onChange={(e) => setClient(e.target.value as typeof client)}
                className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              >
                {clients.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("calls.campaignWizard.filterAudienceByTag", "Filter Audience by Tag")}>
              <div className="flex flex-wrap gap-1.5">
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    onClick={() => setTagFilter((p) => (p.includes(tag) ? p.filter((x) => x !== tag) : [...p, tag]))}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      tagFilter.includes(tag)
                        ? "bg-accent-blue-500 text-white"
                        : "bg-ink/5 text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
                    )}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </Field>
            <div className="rounded-xl bg-accent-blue-50 px-4 py-3 text-sm font-medium text-accent-blue-700 dark:bg-accent-blue-500/10 dark:text-accent-blue-300">
              {audienceCount} {t("calls.campaignWizard.contactsMatchAudience", "contacts match this audience")}
              {flaggedDndCount > 0 && (
                <span className="ml-1 text-ink-muted dark:text-ink-dark-muted">
                  ({flaggedDndCount} {t("calls.campaignWizard.dndFlaggedExcluded", "DND-flagged will be excluded")})
                </span>
              )}
            </div>
          </div>
        )}

        {step === "Agent & Prompt Version" && (
          <div className="flex max-w-lg flex-col gap-4">
            <Field label={t("calls.campaignWizard.agent", "Agent")}>
              <select
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
                className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              >
                {agentOptions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("calls.campaignWizard.promptVersion", "Prompt Version")}>
              <select
                value={promptVersion}
                onChange={(e) => setPromptVersion(e.target.value)}
                className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              >
                {["v3.2", "v3.1", "v2.8"].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("calls.campaignWizard.concurrencyCpsLimit", "Concurrency / CPS Limit")}>
              <input
                type="number"
                value={cpsLimit}
                onChange={(e) => setCpsLimit(Number(e.target.value))}
                min={1}
                max={20}
                className="w-32 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </Field>
          </div>
        )}

        {step === "Compliance & Schedule" && (
          <div className="flex max-w-lg flex-col gap-4">
            <Field label={t("calls.campaignWizard.callingHours", "Calling Hours")}>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={callingStart}
                  onChange={(e) => setCallingStart(e.target.value)}
                  className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                />
                <span className="text-ink-muted dark:text-ink-dark-muted">{t("calls.campaignWizard.to", "to")}</span>
                <input
                  type="time"
                  value={callingEnd}
                  onChange={(e) => setCallingEnd(e.target.value)}
                  className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                />
              </div>
              {!withinTraiHours && (
                <p className="mt-1 flex items-center gap-1 text-xs text-status-danger-text dark:text-status-danger">
                  <AlertTriangle size={12} /> {t("calls.campaignWizard.outsideTraiWindow", "Outside TRAI-permitted window (8:00 AM–9:00 PM)")}
                </p>
              )}
            </Field>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <input
                type="checkbox"
                checked={dndScrubbed}
                onChange={(e) => setDndScrubbed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-accent-blue-500"
              />
              <div>
                <p className="text-sm font-medium text-ink dark:text-ink-dark">{t("calls.campaignWizard.confirmDndScrub", "Confirm DND scrub complete")}</p>
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                  {flaggedDndCount} {t("calls.campaignWizard.of", "of")} {audienceCount + flaggedDndCount} {t(
                    "calls.campaignWizard.dndFlaggedWillBeExcluded",
                    "matched contacts are DND-flagged and will be excluded from dialing."
                  )}
                </p>
              </div>
            </label>

            <div
              className={cn(
                "flex items-start gap-2 rounded-xl px-4 py-3 text-sm",
                gatePassed
                  ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
                  : "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning"
              )}
            >
              {gatePassed ? <ShieldCheck size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
              <div>
                <p className="font-semibold">
                  {gatePassed
                    ? t("calls.campaignWizard.complianceGatePassed", "Compliance gate passed")
                    : t("calls.campaignWizard.complianceGateNotSatisfied", "Compliance gate not yet satisfied")}
                </p>
                {!gatePassed && (
                  <ul className="mt-1 list-inside list-disc">
                    {gateReasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {step === "Review" && (
          <div className="flex max-w-lg flex-col gap-3">
            <ReviewRow label={t("calls.campaignWizard.campaignName", "Campaign Name")} value={name || t("calls.campaignWizard.untitled", "(untitled)")} />
            <ReviewRow label={t("calls.campaignWizard.client", "Client")} value={client} />
            <ReviewRow label={t("calls.campaignWizard.audience", "Audience")} value={`${audienceCount} ${t("calls.campaignWizard.contactsSuffix", "contacts")}`} />
            <ReviewRow label={t("calls.campaignWizard.agentReview", "Agent")} value={`${agent} · ${promptVersion}`} />
            <ReviewRow label={t("calls.campaignWizard.callingHoursReview", "Calling Hours")} value={`${callingStart} – ${callingEnd}`} />
            <ReviewRow label={t("calls.campaignWizard.cpsLimit", "CPS Limit")} value={String(cpsLimit)} />
            <ReviewRow
              label={t("calls.campaignWizard.complianceGate", "Compliance Gate")}
              value={gatePassed ? t("calls.campaignWizard.passed", "Passed") : t("calls.campaignWizard.notPassed", "Not passed")}
            />
          </div>
        )}
      </div>

      {/* Footer nav */}
      <div className="flex shrink-0 items-center justify-between border-t border-ink/10 px-6 py-4 dark:border-white/10">
        <ToolbarButton variant="secondary" onClick={stepIdx === 0 ? onCancel : () => setStepIdx((i) => i - 1)}>
          {stepIdx === 0 ? t("common.cancel", "Cancel") : t("calls.campaignWizard.back", "Back")}
        </ToolbarButton>
        {stepIdx < steps.length - 1 ? (
          <ToolbarButton variant="primary" onClick={() => setStepIdx((i) => i + 1)}>
            {t("calls.campaignWizard.next", "Next")}
          </ToolbarButton>
        ) : (
          <ToolbarButton
            variant="primary"
            disabled={!gatePassed}
            title={!gatePassed ? gateReasons.join("; ") : undefined}
            onClick={onLaunch}
          >
            {t("calls.campaignWizard.launchCampaign", "Launch Campaign")}
          </ToolbarButton>
        )}
      </div>
    </div>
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

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-ink/10 py-2 text-sm dark:border-white/10">
      <span className="text-ink-muted dark:text-ink-dark-muted">{label}</span>
      <span className="font-medium text-ink dark:text-ink-dark">{value}</span>
    </div>
  );
}
