"use client";

import { useEffect, useState } from "react";
import { UploadCloud, FileSpreadsheet, CheckCircle2, AlertCircle, XCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import {
  listCountries,
  validateBulkCallCsv,
  placeBulkCalls,
  SAMPLE_BULK_CALL_CSV,
  type CountryOption,
  type BulkCallRowValidation,
  type BulkCallRowResult,
} from "@/features/calls/api/bulk-calls";
import { useT } from "@/lib/i18n/language-provider";

type Step = "setup" | "validate" | "results";

const inputClass =
  "w-full rounded-lg bg-base px-3 py-2 text-sm text-ink outline-none dark:bg-white/5 dark:text-ink-dark";

export function BulkCallFromCsvModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [step, setStep] = useState<Step>("setup");
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentId, setAgentId] = useState("");
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [country, setCountry] = useState("IN");
  const [file, setFile] = useState<File | null>(null);
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<{ allValid: boolean; results: BulkCallRowValidation[] } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<BulkCallRowResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    listAgents({ pageSize: 100 }).then((res) => setAgents(res.agents)).catch(() => setAgents([]));
    listCountries().then((res) => setCountries(res.countries)).catch(() => setCountries([]));
  }, [open]);

  const reset = () => {
    setStep("setup");
    setAgentId("");
    setCountry("IN");
    setFile(null);
    setValidation(null);
    setResults(null);
    setError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  async function handleValidate() {
    if (!file) return;
    setValidating(true);
    setError(null);
    try {
      const res = await validateBulkCallCsv(file, country);
      setValidation(res);
      setStep("validate");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("calls.bulkCallModal.validateFailed", "Failed to validate this file."));
    } finally {
      setValidating(false);
    }
  }

  async function handlePlaceCalls() {
    if (!file || !agentId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await placeBulkCalls(file, country, agentId);
      setResults(res.results);
      setStep("results");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("calls.bulkCallModal.callsFailed", "Failed to place these calls."));
    } finally {
      setSubmitting(false);
    }
  }

  const invalidCount = validation ? validation.results.filter((r) => !r.valid).length : 0;
  const validCount = validation ? validation.results.length - invalidCount : 0;

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("calls.bulkCallModal.title", "Bulk Call from CSV")}
      subtitle={`${t("calls.bulkCallModal.step", "Step")} ${step === "setup" ? 1 : step === "validate" ? 2 : 3} ${t("calls.bulkCallModal.of3", "of 3")}`}
      footer={
        step === "results" ? (
          <ToolbarButton variant="primary" onClick={close}>
            {t("common.done", "Done")}
          </ToolbarButton>
        ) : step === "validate" ? (
          <>
            <ToolbarButton variant="secondary" onClick={() => setStep("setup")}>
              {t("common.back", "Back")}
            </ToolbarButton>
            <ToolbarButton
              variant="primary"
              disabled={!validation?.allValid || !agentId || submitting}
              onClick={handlePlaceCalls}
            >
              {submitting
                ? t("common.saving", "Placing calls...")
                : t("calls.bulkCallModal.placeCalls", `Place ${validation?.results.length ?? 0} Calls`)}
            </ToolbarButton>
          </>
        ) : (
          <>
            <ToolbarButton variant="secondary" onClick={close}>
              {t("common.cancel", "Cancel")}
            </ToolbarButton>
            <ToolbarButton variant="primary" disabled={!file || !agentId || validating} onClick={handleValidate}>
              {validating ? t("common.loading", "Validating...") : t("calls.bulkCallModal.continue", "Continue")}
            </ToolbarButton>
          </>
        )
      }
    >
      {step === "setup" && (
        <div className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
              {t("calls.bulkCallModal.selectAgent", "Select Agent")}
            </label>
            <select className={inputClass} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              <option value="">{t("calls.bulkCallModal.chooseAgent", "Choose an agent...")}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
              {t("calls.bulkCallModal.selectCountry", "Phone numbers are for")}
            </label>
            <select className={inputClass} value={country} onChange={(e) => setCountry(e.target.value)}>
              {countries.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.name} ({c.dialCode})
                </option>
              ))}
            </select>
          </div>

          <label className="flex h-48 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-ink/15 text-center transition-colors hover:border-accent-blue-400 dark:border-white/15">
            <input type="file" accept=".csv" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <UploadCloud size={28} className="text-ink-muted dark:text-ink-dark-muted" />
            {file ? (
              <p className="flex items-center gap-2 text-sm font-medium text-ink dark:text-ink-dark">
                <FileSpreadsheet size={16} /> {file.name}
              </p>
            ) : (
              <>
                <p className="text-sm font-medium text-ink dark:text-ink-dark">
                  {t("calls.bulkCallModal.dropCsvHere", "Drop a CSV file here, or click to browse")}
                </p>
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                  {t("calls.bulkCallModal.columnsHint", "Phone required · Name, Email, Tags optional — these rows are never saved as Contacts")}
                </p>
              </>
            )}
          </label>

          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE_BULK_CALL_CSV)}`}
            download="bulk-call-sample.csv"
            className="text-xs font-medium text-accent-blue-600 underline dark:text-accent-blue-300"
          >
            {t("calls.bulkCallModal.downloadSample", "Download a sample CSV")}
          </a>

          {error && <p role="alert" className="text-xs text-status-danger">{error}</p>}
        </div>
      )}

      {step === "validate" && validation && (
        <div className="flex flex-col gap-4">
          <div className="flex gap-3">
            <div className="flex items-center gap-2 rounded-xl bg-status-success-bg px-4 py-2.5 text-status-success-text dark:bg-status-success/15 dark:text-status-success">
              <CheckCircle2 size={16} />
              <span className="text-sm font-semibold">
                {t("calls.bulkCallModal.rowsValid", `${validCount} row${validCount === 1 ? "" : "s"} valid`)}
              </span>
            </div>
            {invalidCount > 0 && (
              <div className="flex items-center gap-2 rounded-xl bg-status-danger-bg px-4 py-2.5 text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger">
                <AlertCircle size={16} />
                <span className="text-sm font-semibold">
                  {t("calls.bulkCallModal.rowsWithErrors", `${invalidCount} row${invalidCount === 1 ? "" : "s"} with errors`)}
                </span>
              </div>
            )}
          </div>
          {invalidCount > 0 && (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t(
                "calls.bulkCallModal.fixAndReupload",
                "Fix the rows below and re-upload before any calls can be placed — no calls are placed until every row is valid."
              )}
            </p>
          )}
          <div className="scrollbar-thin max-h-56 overflow-y-auto rounded-xl border border-ink/10 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-base dark:bg-base-dark">
                <tr className="text-ink-muted dark:text-ink-dark-muted">
                  <th className="px-3 py-2 font-medium">{t("calls.bulkCallModal.row", "Row")}</th>
                  <th className="px-3 py-2 font-medium">{t("calls.bulkCallModal.phone", "Phone")}</th>
                  <th className="px-3 py-2 font-medium">{t("calls.bulkCallModal.issue", "Issue")}</th>
                </tr>
              </thead>
              <tbody>
                {validation.results
                  .filter((r) => !r.valid)
                  .map((r) => (
                    <tr key={r.rowIndex} className="border-t border-ink/10 dark:border-white/10">
                      {/* +2: row 1 of the spreadsheet is the header line, so the first data row is row 2 */}
                      <td className="px-3 py-2 text-ink dark:text-ink-dark">{r.rowIndex + 2}</td>
                      <td className="px-3 py-2 text-ink dark:text-ink-dark">{r.phone}</td>
                      <td className="px-3 py-2 text-status-danger-text dark:text-status-danger">{r.error}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {error && <p className="text-xs text-status-danger">{error}</p>}
        </div>
      )}

      {step === "results" && results && (
        <div className="flex flex-col gap-2">
          {results.length > 0 && results.every((r) => r.status === "queued") && (
            <p className="mb-1 rounded-lg bg-accent-blue-50 px-3 py-2 text-xs text-accent-blue-700 dark:bg-accent-blue-500/10 dark:text-accent-blue-300">
              {t(
                "calls.bulkCallModal.largeBatchQueued",
                "This is a large batch, so every row has been queued instead of dialed immediately — they'll go out automatically over the next few minutes, respecting the usual call-rate limits."
              )}
            </p>
          )}
          {results.map((r) => (
            <div key={r.rowIndex} className="flex items-center gap-2 rounded-lg bg-base px-3 py-2 text-sm dark:bg-white/5">
              {r.status === "failed" ? (
                <XCircle size={15} className="shrink-0 text-status-danger" />
              ) : (
                <CheckCircle2 size={15} className="shrink-0 text-status-success" />
              )}
              <span className="text-ink dark:text-ink-dark">
                {r.name ?? r.phone}:{" "}
                {r.status === "placed" && t("calls.bulkCallModal.callPlaced", "Call placed")}
                {r.status === "queued" && t("calls.bulkCallModal.callQueued", "Queued — will dial automatically shortly")}
                {r.status === "failed" && (r.error ?? t("calls.bulkCallModal.callFailed", "Failed"))}
              </span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
