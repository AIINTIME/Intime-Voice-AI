"use client";

import { useState } from "react";
import { UploadCloud, FileSpreadsheet, CheckCircle2, AlertCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { useT } from "@/lib/i18n/language-provider";

type Step = "upload" | "mapping" | "validate";

const contactFields = ["name", "phone", "tags", "source", "consent_status"];

export function ImportCsvModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({
    name: "Full Name",
    phone: "Phone Number",
    tags: "Tags",
    source: "",
    consent_status: "",
  });

  const reset = () => {
    setStep("upload");
    setFileName(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const csvColumns = ["Full Name", "Phone Number", "Tags", "Email", "Notes"];

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("calls.importCsvModal.title", "Import Contacts")}
      subtitle={`${t("calls.importCsvModal.step", "Step")} ${step === "upload" ? 1 : step === "mapping" ? 2 : 3} ${t("calls.importCsvModal.of3", "of 3")}`}
      footer={
        <>
          <ToolbarButton variant="secondary" onClick={close}>
            {t("common.cancel", "Cancel")}
          </ToolbarButton>
          {step === "upload" && (
            <ToolbarButton variant="primary" disabled={!fileName} onClick={() => setStep("mapping")}>
              {t("calls.importCsvModal.continue", "Continue")}
            </ToolbarButton>
          )}
          {step === "mapping" && (
            <ToolbarButton variant="primary" onClick={() => setStep("validate")}>
              {t("calls.importCsvModal.validate", "Validate")}
            </ToolbarButton>
          )}
          {step === "validate" && (
            <ToolbarButton variant="primary" onClick={close}>
              {t("calls.importCsvModal.importNContacts", "Import 38 Contacts")}
            </ToolbarButton>
          )}
        </>
      }
    >
      {step === "upload" && (
        <label className="flex h-64 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-ink/15 text-center transition-colors hover:border-accent-blue-400 dark:border-white/15">
          <input
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "contacts.csv")}
          />
          <UploadCloud size={32} className="text-ink-muted dark:text-ink-dark-muted" />
          {fileName ? (
            <p className="flex items-center gap-2 text-sm font-medium text-ink dark:text-ink-dark">
              <FileSpreadsheet size={16} /> {fileName}
            </p>
          ) : (
            <>
              <p className="text-sm font-medium text-ink dark:text-ink-dark">{t("calls.importCsvModal.dropCsvHere", "Drop a CSV file here, or click to browse")}</p>
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{t("calls.importCsvModal.uploadLimits", "Up to 10,000 rows · .csv only")}</p>
            </>
          )}
        </label>
      )}

      {step === "mapping" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
            {t("calls.importCsvModal.mapColumnsFrom", "Map columns from")} <span className="font-medium text-ink dark:text-ink-dark">{fileName}</span> {t("calls.importCsvModal.toContactFields", "to contact fields.")}
          </p>
          {contactFields.map((field) => (
            <div key={field} className="flex items-center gap-3 rounded-xl bg-base px-4 py-2.5 dark:bg-base-dark">
              <span className="w-32 shrink-0 text-sm font-medium capitalize text-ink dark:text-ink-dark">
                {field.replace("_", " ")}
              </span>
              <select
                value={mapping[field]}
                onChange={(e) => setMapping((m) => ({ ...m, [field]: e.target.value }))}
                className="flex-1 rounded-lg bg-white px-3 py-1.5 text-sm text-ink outline-none dark:bg-white/5 dark:text-ink-dark"
              >
                <option value="">{t("calls.importCsvModal.notMapped", "— Not mapped —")}</option>
                {csvColumns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      {step === "validate" && (
        <div className="flex flex-col gap-4">
          <div className="flex gap-3">
            <div className="flex items-center gap-2 rounded-xl bg-status-success-bg px-4 py-2.5 text-status-success-text dark:bg-status-success/15 dark:text-status-success">
              <CheckCircle2 size={16} /> <span className="text-sm font-semibold">{t("calls.importCsvModal.rowsValid", "38 rows valid")}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-status-danger-bg px-4 py-2.5 text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger">
              <AlertCircle size={16} /> <span className="text-sm font-semibold">{t("calls.importCsvModal.rowsWithErrors", "2 rows with errors")}</span>
            </div>
          </div>
          <div className="scrollbar-thin max-h-56 overflow-y-auto rounded-xl border border-ink/10 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-base dark:bg-base-dark">
                <tr className="text-ink-muted dark:text-ink-dark-muted">
                  <th className="px-3 py-2 font-medium">{t("calls.importCsvModal.row", "Row")}</th>
                  <th className="px-3 py-2 font-medium">{t("calls.importCsvModal.issue", "Issue")}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-ink/10 dark:border-white/10">
                  <td className="px-3 py-2 text-ink dark:text-ink-dark">{t("calls.importCsvModal.row14", "Row 14")}</td>
                  <td className="px-3 py-2 text-status-danger-text dark:text-status-danger">{t("calls.importCsvModal.issueMissingCountryCode", "Phone number missing country code")}</td>
                </tr>
                <tr className="border-t border-ink/10 dark:border-white/10">
                  <td className="px-3 py-2 text-ink dark:text-ink-dark">{t("calls.importCsvModal.row29", "Row 29")}</td>
                  <td className="px-3 py-2 text-status-danger-text dark:text-status-danger">{t("calls.importCsvModal.issueDuplicatePhone", "Duplicate phone number (matches ct_7)")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
