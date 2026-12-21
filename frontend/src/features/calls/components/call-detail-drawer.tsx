"use client";

import { useEffect, useState } from "react";
import { FileText, Mic, Cpu, Volume2, Plus, X as XIcon, ChevronDown, ClipboardList, Info, CheckCircle2, XCircle, Download } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { StatusPill } from "@/components/ui/status-pill";
import { BreachChip } from "@/features/calls/components/breach-chip";
import { CallTimeline } from "@/features/calls/components/call-timeline";
import { RecordingPlayer } from "@/features/calls/components/recording-player";
import { fmtDuration, fmtFullDateTime, dispositionStatus, breachTypes, type Disposition, type BreachType } from "@mock/calls/calls";
import { updateCallBreach, type CallRecord } from "@/features/calls/api/calls";
import { apiDownload } from "@/lib/api/client";
import { leadTemperatureLabel, leadTemperatureTone } from "@/features/calls/api/campaign-results";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { useAccess } from "@/lib/auth/use-access";

type Tab = "conversation" | "analysis" | "details";

interface TranscriptTurn {
  role?: string;
  content?: string;
  ts?: string;
  timing?: Record<string, number | null>;
  degraded?: boolean;
  interrupted?: boolean;
}

function TraceChip({ icon: Icon, label, value }: { icon: typeof Cpu; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl bg-accent-teal-50 px-3 py-2">
      <Icon size={14} className="shrink-0 text-accent-teal-600" />
      <div className="min-w-0">
        <p className="text-[10px] font-medium uppercase tracking-wide text-accent-teal-700">
          {label}
        </p>
        <p className="break-words text-xs font-semibold text-ink">{value}</p>
      </div>
    </div>
  );
}

function statusFor(disposition: string) {
  return dispositionStatus[disposition as Disposition] ?? "neutral";
}

/** Mirrors the backend's _recording_download_filename (app/routers/calls.py) so a transcript and
 * its call's recording, downloaded separately, land on disk with matching, recognizable names. */
function sanitizeForFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "call";
}

/** The data retention job leaves text such as "deleted_under30days_rule" where it cleaned a transcript or recording
 *  (backend app/services/retention_marker.py). Say why it is gone instead of "not available". */
function retentionText(note: string, t: (key: string, fallback?: string) => string): string {
  const days = /^deleted_under(\d+)days_rule$/.exec(note)?.[1];
  return days
    ? t("calls.detailDrawer.deletedUnderRule", "Deleted under the {days} day data retention rule.").replace("{days}", days)
    : t("calls.detailDrawer.deletedUnderRuleGeneric", "Deleted under the data retention rule.");
}

function downloadTranscript(call: CallRecord, transcript: TranscriptTurn[]) {
  const header = `${call.contactName ?? "Unknown Contact"} — ${fmtFullDateTime(call.startedAt)}\n${"=".repeat(60)}\n\n`;
  const lines = transcript.map((turn) => {
    const time = turn.ts ? new Date(turn.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
    const role = turn.role === "assistant" ? "Agent" : "User";
    return `[${time}] ${role}: ${turn.content ?? ""}`;
  });

  const safeName = sanitizeForFilename(call.contactName ?? "call");
  const datePart = call.startedAt.slice(0, 10);
  const filename = `${safeName}-${datePart}-${call.id.slice(0, 8)}-transcript.txt`;

  const blob = new Blob([header + lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** "counselling_date" / "counsellingDate" -> "Counselling Date" */
function humanizeFieldName(name: string): string {
  const spaced = name.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  return spaced.replace(/\b\w/g, (c) => c.toUpperCase());
}

function fmtExtractedValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  return String(value);
}

function TranscriptMessage({ turn, t }: { turn: TranscriptTurn; t: (k: string, d: string) => string }) {
  const [showMetrics, setShowMetrics] = useState(false);
  const isAgent = turn.role === "assistant";
  const time = turn.ts ? new Date(turn.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
  const hasMetrics = isAgent && turn.timing && Object.values(turn.timing).some((v) => v !== null && v !== undefined);

  return (
    <div
      className={cn(
        "max-w-[88%] rounded-2xl border border-l-4 px-4 py-2.5 text-sm shadow-sm",
        isAgent
          ? "mr-auto rounded-tl-sm border-emerald-200 border-l-emerald-500 bg-emerald-50"
          : "ml-auto rounded-tr-sm border-slate-200 border-l-slate-500 bg-slate-50"
      )}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className="text-[10px] font-mono text-ink-muted">{time}</span>
        <span
          className={cn(
            "text-[10px] font-semibold uppercase tracking-wide",
            isAgent ? "text-emerald-700" : "text-slate-700"
          )}
        >
          {isAgent ? t("calls.detailDrawer.roleAgent", "Agent") : t("calls.detailDrawer.roleUser", "User")}
        </span>
        {turn.interrupted && (
          <span className="rounded-full bg-status-warning-bg px-2 py-0.5 text-[10px] font-medium text-status-warning-text">
            {t("calls.detailDrawer.interrupted", "Interrupted")}
          </span>
        )}
        {turn.degraded && (
          <span className="rounded-full bg-status-danger-bg px-2 py-0.5 text-[10px] font-medium text-status-danger-text">
            {t("calls.detailDrawer.degraded", "Fallback reply")}
          </span>
        )}
      </div>
      <p className="text-ink">{turn.content ?? ""}</p>

      {hasMetrics && (
        <div className="mt-2">
          <button
            onClick={() => setShowMetrics((s) => !s)}
            className="flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink"
          >
            <ChevronDown size={12} className={cn("transition-transform", showMetrics && "rotate-180")} />
            {t("calls.detailDrawer.showMetrics", "Show metrics")}
          </button>
          {showMetrics && (
            <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-ink/5 p-2.5 text-[11px] text-ink-muted">
              {Object.entries(turn.timing ?? {}).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-2">
                  <span>{humanizeFieldName(key.replace(/Ms$/, ""))}</span>
                  <span className="font-mono text-ink">{value === null || value === undefined ? "—" : `${value} ms`}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function CallDetailDrawer({
  call,
  onClose,
  onUpdated,
}: {
  call: CallRecord | null;
  onClose: () => void;
  onUpdated: (call: CallRecord) => void;
}) {
  const t = useT();
  const canEditCalls = useAccess().canEdit("call_history.calls");
  const [tab, setTab] = useState<Tab>("conversation");
  const [editingBreach, setEditingBreach] = useState(false);
  const [tags, setTags] = useState<string[]>(call?.breachTags ?? []);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTags(call?.breachTags ?? []);
    setEditingBreach(false);
    setReason("");
    setTab("conversation");
  }, [call?.id]);

  if (!call) return null;

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]));
  };

  const saveTagChange = async () => {
    setSaving(true);
    try {
      const updated = await updateCallBreach(call.id, { breachTags: tags, reason });
      onUpdated(updated);
      setEditingBreach(false);
      setReason("");
    } catch {
      // Keep the editor open with the reason still filled in so the user can retry.
    } finally {
      setSaving(false);
    }
  };

  const transcript = (call.transcript as TranscriptTurn[] | null) ?? [];
  const extractedEntries = call.extractedData ? Object.entries(call.extractedData) : [];

  // call.recordingUrl is this app's own backend path (/api/calls/{id}/recording), not a bare S3
  // link (2026-11-24) — it needs the usual Authorization header, which a plain `<a href download>`
  // can never send, so the download goes through apiDownload (fetch + blob) instead. The real
  // filename comes back on the response's Content-Disposition header; this is only the fallback.
  const downloadRecording = () => {
    if (!call.recordingUrl) return;
    const safeName = (call.contactName ?? "call").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    apiDownload(call.recordingUrl, `${safeName || "call"}-${call.startedAt.slice(0, 10)}-${call.id.slice(0, 8)}.mp3`);
  };

  return (
    <Drawer
      open={!!call}
      onClose={onClose}
      width="w-[640px]"
      title={call.contactName ?? t("calls.detailDrawer.unknownContact", "Unknown Contact")}
      subtitle={`${call.contactPhone ?? ""} · ${fmtFullDateTime(call.startedAt)}`}
      headerActions={
        call.hasRecording && call.recordingUrl ? (
          <button
            type="button"
            onClick={downloadRecording}
            title={t("calls.detailDrawer.downloadRecording", "Download recording")}
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink max-sm:p-2.5"
          >
            <Download size={18} />
          </button>
        ) : undefined
      }
    >
      <div className="scrollbar-thin sticky top-0 z-10 flex gap-1 border-b border-ink/10 bg-white px-4 pt-3 max-sm:overflow-x-auto sm:px-6">
        {([
          { key: "conversation", label: t("calls.detailDrawer.tabConversation", "Conversation"), icon: FileText },
          { key: "analysis", label: t("calls.detailDrawer.tabAnalysis", "Analysis"), icon: ClipboardList },
          { key: "details", label: t("calls.detailDrawer.tabDetails", "Details"), icon: Info },
        ] as const).map((tabDef) => (
          <button
            key={tabDef.key}
            onClick={() => setTab(tabDef.key)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-medium transition-colors max-sm:min-h-11",
              tab === tabDef.key
                ? "border-b-2 border-accent-blue-500 text-ink"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <tabDef.icon size={14} />
            {tabDef.label}
          </button>
        ))}
      </div>

      {tab === "conversation" && (
        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("calls.detailDrawer.recording", "Recording")}
              </h3>
              {call.hasRecording && call.recordingUrl && (
                <button
                  type="button"
                  onClick={downloadRecording}
                  title={t("calls.detailDrawer.downloadRecording", "Download recording")}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink max-sm:min-h-10 max-sm:px-3"
                >
                  <Download size={13} /> {t("common.download", "Download")}
                </button>
              )}
            </div>
            {call.hasRecording && call.recordingUrl ? (
              call.sessionEvents && call.sessionEvents.length > 0 ? (
                <CallTimeline
                  key={call.recordingUrl}
                  url={call.recordingUrl}
                  durationSec={call.durationSec ?? 0}
                  events={call.sessionEvents}
                />
              ) : (
                <RecordingPlayer key={call.recordingUrl} url={call.recordingUrl} />
              )
            ) : (
              <p className="text-sm text-ink-muted">
                {call.retentionNote
                  ? retentionText(call.retentionNote, t)
                  : t("calls.detailDrawer.noRecording", "No recording captured for this call.")}
              </p>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <FileText size={13} className="shrink-0" /> {t("calls.detailDrawer.transcript", "Transcript")} {transcript.length > 0 && `(${transcript.length})`}
              </h3>
              {transcript.length > 0 && (
                <button
                  onClick={() => downloadTranscript(call, transcript)}
                  title={t("calls.detailDrawer.downloadTranscript", "Download transcript")}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink max-sm:min-h-10 max-sm:px-3"
                >
                  <Download size={13} /> {t("common.download", "Download")}
                </button>
              )}
            </div>
            {transcript.length > 0 ? (
              <div className="scrollbar-thin flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
                {transcript.map((turn, i) => (
                  <TranscriptMessage key={i} turn={turn} t={t} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">
                {call.retentionNote
                  ? retentionText(call.retentionNote, t)
                  : t("calls.detailDrawer.noTranscript", "No transcript available.")}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "analysis" && (
        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t("calls.detailDrawer.postCallAnalysis", "Post-Call Analysis")}
            </h3>
            <p className="mb-3 text-xs text-ink-muted">
              {t(
                "calls.detailDrawer.postCallAnalysisHint",
                "Only the fields declared on the agent's Post-Call Analysis tab are captured here, even if the conversation covered other things."
              )}
            </p>
            {extractedEntries.length === 0 ? (
              <p className="text-sm text-ink-muted">
                {t(
                  "calls.detailDrawer.noAnalysis",
                  "No analysis fields configured for this agent, or extraction hasn't run for this call yet."
                )}
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-ink/5 rounded-xl bg-base shadow-neu-pressed">
                {extractedEntries.map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="min-w-0 text-ink-muted">{humanizeFieldName(key)}</span>
                    <span className="min-w-0 break-words text-right font-medium text-ink">{fmtExtractedValue(value)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {call.evaluationResult && (
            <div>
              <h3 className="mb-1 break-words text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("calls.detailDrawer.evaluation", "Evaluation")} — {call.evaluationResult.evaluatorName}
              </h3>
              <p className="mb-3 text-xs text-ink-muted">
                {call.evaluationResult.passCount} {t("agentStudio.regressionTests.history.pass", "pass")} ·{" "}
                {call.evaluationResult.failCount} {t("agentStudio.regressionTests.history.fail", "fail")}
              </p>
              <div className="flex flex-col gap-3">
                {call.evaluationResult.criteria.map((c) => (
                  <div key={c.criterionId} className="flex flex-col gap-1 rounded-xl bg-base p-3 shadow-neu-pressed">
                    <div className="flex items-center gap-2 text-sm font-medium text-ink">
                      {c.passed ? (
                        <CheckCircle2 size={14} className="text-status-success" />
                      ) : (
                        <XCircle size={14} className="text-status-danger" />
                      )}
                      {c.name}
                    </div>
                    <p className="text-xs text-ink-muted">{c.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "details" && (
        <div className="flex flex-col gap-6 p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-[11px] text-ink-muted">{t("calls.detailDrawer.direction", "Direction")}</p>
              <p className="break-words font-medium capitalize text-ink">{call.direction}</p>
            </div>
            <div>
              <p className="text-[11px] text-ink-muted">{t("calls.detailDrawer.duration", "Duration")}</p>
              <p className="font-medium text-ink">
                {call.disposition === "no_answer" ? "—" : fmtDuration(call.durationSec ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-ink-muted">{t("calls.detailDrawer.disposition", "Disposition")}</p>
              <StatusPill status={statusFor(call.disposition)}>{call.disposition}</StatusPill>
            </div>
            <div>
              <p className="text-[11px] text-ink-muted">{t("calls.detailDrawer.agentPrompt", "Agent")}</p>
              <p className="break-words font-medium text-ink">{call.agentName ?? "—"}</p>
            </div>
          </div>

          {call.leadTemperature && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Lead rating</h3>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={leadTemperatureTone[call.leadTemperature]}>{leadTemperatureLabel[call.leadTemperature]}</StatusPill>
                <span className="min-w-0 break-words text-[12.5px] text-ink">{call.leadReason ?? ""}</span>
                <span className="text-[11px] text-ink-muted">{call.leadSource === "manual" ? "Set by a person" : "Set by AI"}</span>
                {call.leadConverted && <StatusPill status="success">Converted</StatusPill>}
              </div>
            </div>
          )}

          {(call.sttProvider || call.llmProvider || call.ttsProvider) && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("calls.detailDrawer.fallbackChainTrace", "Provider Trace")}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <TraceChip icon={Mic} label={t("calls.detailDrawer.sttLabel", "STT")} value={call.sttProvider ?? "—"} />
                <TraceChip icon={Cpu} label={t("calls.detailDrawer.llmLabel", "LLM")} value={call.llmProvider ?? "—"} />
                <TraceChip icon={Volume2} label={t("calls.detailDrawer.ttsLabel", "TTS")} value={call.ttsProvider ?? "—"} />
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("calls.detailDrawer.breachTags", "Breach Tags")}
              </h3>
              {call.disposition !== "scheduled" && canEditCalls && (
                <button
                  onClick={() => setEditingBreach((e) => !e)}
                  className="text-[11px] font-medium text-accent-blue-600 hover:underline max-sm:min-h-10 max-sm:px-2"
                >
                  {editingBreach ? t("calls.detailDrawer.done", "Done") : t("calls.detailDrawer.editQa", "Edit (QA)")}
                </button>
              )}
            </div>

            {!editingBreach && (
              <div className="flex flex-wrap gap-1.5">
                {tags.length === 0 ? (
                  <span className="text-sm text-ink-muted">{t("calls.detailDrawer.none", "—")}</span>
                ) : (
                  tags.map((tag) => <BreachChip key={tag} type={tag as BreachType} />)
                )}
              </div>
            )}

            {editingBreach && (
              <div className="flex flex-col gap-3 rounded-xl bg-base p-4 shadow-neu-pressed">
                <div className="flex flex-wrap gap-1.5">
                  {breachTypes.map((breachType) => {
                    const active = tags.includes(breachType);
                    return (
                      <button
                        key={breachType}
                        onClick={() => toggleTag(breachType)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-colors max-sm:min-h-10 max-sm:px-3",
                          active
                            ? "bg-accent-blue-500 text-white"
                            : "bg-ink/5 text-ink-muted hover:bg-ink/10"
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
                  className="resize-none rounded-lg bg-white px-3 py-2 text-xs text-ink outline-none placeholder:text-ink-muted"
                />
                <button
                  disabled={!reason.trim() || saving}
                  onClick={saveTagChange}
                  className="self-end rounded-lg bg-gradient-accent px-3 py-1.5 text-xs font-semibold text-white shadow-neu-raised-sm disabled:cursor-not-allowed disabled:opacity-40 max-sm:min-h-10 max-sm:px-4"
                >
                  {saving ? t("common.saving", "Saving…") : t("calls.detailDrawer.saveTagChange", "Save Tag Change")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
