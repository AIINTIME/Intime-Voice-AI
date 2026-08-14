"use client";

import { useState } from "react";
import { Play, Pause, FileText, Mic, Cpu, Volume2, Plus, X as XIcon } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { StatusPill } from "@/components/ui/status-pill";
import { BreachChip } from "@/components/calls/breach-chip";
import { fmtDuration, fmtFullDateTime, dispositionStatus, breachTypes, type CallRecord, type BreachType } from "@/lib/calls-data";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

function TraceChip({ icon: Icon, label, value }: { icon: typeof Cpu; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-accent-teal-50 px-3 py-2 dark:bg-accent-teal-500/10">
      <Icon size={14} className="text-accent-teal-600 dark:text-accent-teal-400" />
      <div>
        <p className="text-[10px] font-medium uppercase tracking-wide text-accent-teal-700 dark:text-accent-teal-300">
          {label}
        </p>
        <p className="text-xs font-semibold text-ink dark:text-ink-dark">{value}</p>
      </div>
    </div>
  );
}

export function CallDetailDrawer({
  call,
  onClose,
}: {
  call: CallRecord | null;
  onClose: () => void;
}) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const [editingBreach, setEditingBreach] = useState(false);
  const [tags, setTags] = useState<BreachType[]>(call?.breachTags ?? []);
  const [reason, setReason] = useState("");

  if (!call) return null;

  const toggleTag = (t: BreachType) => {
    setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  return (
    <Drawer
      open={!!call}
      onClose={onClose}
      title={call.contactName}
      subtitle={`${call.contactPhone} · ${fmtFullDateTime(call.timestamp)}`}
    >
      <div className="flex flex-col gap-6 p-6">
        {/* Metadata */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{t("calls.detailDrawer.direction", "Direction")}</p>
            <p className="font-medium capitalize text-ink dark:text-ink-dark">{call.direction}</p>
          </div>
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{t("calls.detailDrawer.duration", "Duration")}</p>
            <p className="font-medium text-ink dark:text-ink-dark">{fmtDuration(call.durationSec)}</p>
          </div>
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{t("calls.detailDrawer.disposition", "Disposition")}</p>
            <StatusPill status={dispositionStatus[call.disposition]}>{call.disposition}</StatusPill>
          </div>
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{t("calls.detailDrawer.agentPrompt", "Agent / Prompt")}</p>
            <p className="font-medium text-ink dark:text-ink-dark">
              {call.agent} <span className="text-ink-muted dark:text-ink-dark-muted">{call.promptVersion}</span>
            </p>
          </div>
        </div>

        {/* Fallback-chain trace */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("calls.detailDrawer.fallbackChainTrace", "Fallback-Chain Trace")}
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <TraceChip icon={Mic} label={t("calls.detailDrawer.sttLabel", "STT")} value={call.sttProvider} />
            <TraceChip icon={Cpu} label={t("calls.detailDrawer.llmLabel", "LLM")} value={call.llmProvider} />
            <TraceChip icon={Volume2} label={t("calls.detailDrawer.ttsLabel", "TTS")} value={call.ttsProvider} />
          </div>
        </div>

        {/* Recording */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("calls.detailDrawer.recording", "Recording")}
          </h3>
          {call.hasRecording ? (
            <div className="flex items-center gap-3 rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <button
                onClick={() => setPlaying((p) => !p)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-accent text-white shadow-neu-raised-sm dark:shadow-none"
                aria-label={playing ? t("calls.detailDrawer.pause", "Pause") : t("calls.detailDrawer.play", "Play")}
              >
                {playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
              </button>
              <div className="h-1.5 flex-1 rounded-full bg-ink/10 dark:bg-white/10">
                <div className={cn("h-full rounded-full bg-accent-blue-500 transition-all", playing ? "w-1/3" : "w-0")} />
              </div>
              <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{fmtDuration(call.durationSec)}</span>
            </div>
          ) : (
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("calls.detailDrawer.noRecording", "No recording captured for this call.")}</p>
          )}
        </div>

        {/* Transcript */}
        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            <FileText size={13} /> {t("calls.detailDrawer.transcript", "Transcript")}
          </h3>
          {call.hasTranscript ? (
            <div className="scrollbar-thin max-h-48 overflow-y-auto rounded-xl bg-base p-4 text-sm shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="mb-2"><span className="font-semibold text-ink dark:text-ink-dark">Agent:</span> <span className="text-ink-muted dark:text-ink-dark-muted">Hi, this is {call.agent.split(" ")[0]} calling on behalf of HIT admissions...</span></p>
              <p className="mb-2"><span className="font-semibold text-ink dark:text-ink-dark">{call.contactName.split(" ")[0]}:</span> <span className="text-ink-muted dark:text-ink-dark-muted">Yes, go ahead, I have a few minutes.</span></p>
              <p><span className="font-semibold text-ink dark:text-ink-dark">Agent:</span> <span className="text-ink-muted dark:text-ink-dark-muted">Great — I wanted to follow up on your application status...</span></p>
            </div>
          ) : (
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("calls.detailDrawer.noTranscript", "No transcript available.")}</p>
          )}
        </div>

        {/* Breach tags */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("calls.detailDrawer.breachTags", "Breach Tags")}
            </h3>
            <button
              onClick={() => setEditingBreach((e) => !e)}
              className="text-[11px] font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400"
            >
              {editingBreach ? t("calls.detailDrawer.done", "Done") : t("calls.detailDrawer.editQa", "Edit (QA)")}
            </button>
          </div>

          {!editingBreach && (
            <div className="flex flex-wrap gap-1.5">
              {tags.length === 0 ? (
                <span className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("calls.detailDrawer.none", "—")}</span>
              ) : (
                tags.map((t) => <BreachChip key={t} type={t} />)
              )}
            </div>
          )}

          {editingBreach && (
            <div className="flex flex-col gap-3 rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <div className="flex flex-wrap gap-1.5">
                {breachTypes.map((breachType) => {
                  const active = tags.includes(breachType);
                  return (
                    <button
                      key={breachType}
                      onClick={() => toggleTag(breachType)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-colors",
                        active
                          ? "bg-accent-blue-500 text-white"
                          : "bg-ink/5 text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
                      )}
                    >
                      {active ? <XIcon size={10} /> : <Plus size={10} />}
                      {breachType}
                    </button>
                  );
                })}
              </div>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("calls.detailDrawer.reasonPlaceholder", "Reason for tag change (required for audit trail)...")}
                rows={2}
                className="resize-none rounded-lg bg-white px-3 py-2 text-xs text-ink outline-none placeholder:text-ink-muted dark:bg-white/5 dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
              />
              <button
                disabled={!reason.trim()}
                className="self-end rounded-lg bg-gradient-accent px-3 py-1.5 text-xs font-semibold text-white shadow-neu-raised-sm disabled:cursor-not-allowed disabled:opacity-40 dark:shadow-none"
              >
                {t("calls.detailDrawer.saveTagChange", "Save Tag Change")}
              </button>
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
}
