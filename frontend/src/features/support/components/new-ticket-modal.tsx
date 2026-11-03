"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { SlateButton } from "@/features/support/components/support-shell";
import { AttachmentPicker } from "@/features/support/components/attachment-picker";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { createTicket, uploadAttachments, type TicketDetail } from "@/features/support/api/support";
import type { TicketCategory, TicketPriority } from "@/features/support/data/support";

export interface RelatedOption {
  label: string;
  value: string;
}

const fieldCls =
  "w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted";

/** The New Ticket form (Vobiz-style: subject, priority, description, attachments, plus our client/category/link
 *  fields). The parent mounts it only while open, so every opening starts with a clean form. */
export function NewTicketModal({
  clients,
  calls,
  agents,
  actor,
  onClose,
  onCreated,
}: {
  clients: string[];
  calls: RelatedOption[];
  agents: RelatedOption[];
  actor: string;
  onClose: () => void;
  /** `attachmentError` is set when the ticket exists but its files couldn't be stored. */
  onCreated: (ticket: TicketDetail, attachmentError: string | null) => void;
}) {
  const t = useT();
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [client, setClient] = useState(clients[0] ?? "");
  const [customClient, setCustomClient] = useState("");
  const [category, setCategory] = useState<TicketCategory>("general");
  const [priority, setPriority] = useState<TicketPriority>("medium");
  const [reportedBy, setReportedBy] = useState("");
  const [relatedType, setRelatedType] = useState<"none" | "call" | "agent">("none");
  const [relatedId, setRelatedId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const NEW_CLIENT = "__new__";
  const effectiveClient = client === NEW_CLIENT ? customClient.trim() : client;
  const canCreate = subject.trim() && description.trim() && !saving;

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      let ticket = await createTicket({
        subject: subject.trim(),
        description: description.trim(),
        client: effectiveClient || null,
        category,
        priority,
        reportedBy: reportedBy.trim(),
        relatedCallId: relatedType === "call" && relatedId ? relatedId : null,
        relatedAgentId: relatedType === "agent" && relatedId ? relatedId : null,
        createdBy: actor,
      });
      let attachmentError: string | null = null;
      if (files.length) {
        try {
          ticket = await uploadAttachments(ticket.id, files, { uploadedBy: actor });
        } catch (e) {
          attachmentError = extractErrorDetail(e) ?? t("campaigns.customerSupport.modal.attachFailed", "The files couldn't be uploaded.");
        }
      }
      onCreated(ticket, attachmentError);
    } catch (e) {
      setError(extractErrorDetail(e) ?? t("campaigns.customerSupport.modal.createFailed", "Couldn't create the ticket."));
      setSaving(false);
    }
  };

  const priorityOptions = [
    { value: "low", label: t("campaigns.customerSupport.priority.low", "Low") },
    { value: "medium", label: t("campaigns.customerSupport.priority.medium", "Medium") },
    { value: "high", label: t("campaigns.customerSupport.priority.high", "High") },
    { value: "urgent", label: t("campaigns.customerSupport.priority.urgent", "Urgent") },
  ];
  const categoryOptions = [
    { value: "bug", label: t("campaigns.customerSupport.category.bug", "Bug") },
    { value: "billing", label: t("campaigns.customerSupport.category.billing", "Billing") },
    { value: "feature-request", label: t("campaigns.customerSupport.category.featureRequest", "Feature Request") },
    { value: "agent-quality", label: t("campaigns.customerSupport.category.agentQuality", "Agent Quality") },
    { value: "general", label: t("campaigns.customerSupport.category.general", "General") },
  ];

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      title={t("campaigns.customerSupport.modal.newTicketTitle", "Create New Ticket")}
      subtitle={t("campaigns.customerSupport.modal.subtitle", "Tell us what's going on. The team will get back as soon as possible.")}
      width="max-h-[88vh] max-w-xl"
      footer={
        <>
          <button
            onClick={onClose}
            disabled={saving}
            className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm disabled:opacity-50 dark:bg-base-dark dark:text-ink-dark-muted"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <SlateButton onClick={submit} disabled={!canCreate}>
            {saving ? t("campaigns.customerSupport.modal.creating", "Creating…") : t("campaigns.customerSupport.modal.createTicket", "Create Ticket")}
          </SlateButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.subject", "Subject")}</label>
          <input
            value={subject}
            maxLength={200}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={t("campaigns.customerSupport.modal.subjectPlaceholder", "e.g. Outbound calls failing on my SIP trunk")}
            className={fieldCls}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.priority", "Priority")}</label>
            <ToolbarSelect value={priority} onChange={(v) => setPriority(v as TicketPriority)} options={priorityOptions} className="w-full" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.category", "Category")}</label>
            <ToolbarSelect value={category} onChange={(v) => setCategory(v as TicketCategory)} options={categoryOptions} className="w-full" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.client", "Client")}</label>
            <ToolbarSelect
              value={client}
              onChange={setClient}
              options={[...clients.map((c) => ({ label: c, value: c })), { label: t("campaigns.customerSupport.modal.newClient", "Other / new client…"), value: NEW_CLIENT }]}
              className="w-full"
            />
          </div>
        </div>
        {client === NEW_CLIENT && (
          <input value={customClient} maxLength={100} onChange={(e) => setCustomClient(e.target.value)} placeholder={t("campaigns.customerSupport.modal.clientName", "Client name")} className={fieldCls} />
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.description", "Describe your issue")}</label>
          <textarea
            value={description}
            maxLength={10000}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            placeholder={t("campaigns.customerSupport.modal.descriptionPlaceholder", "What happened and when it started. Include numbers, call IDs or error messages if you have them.")}
            className={`${fieldCls} resize-none`}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.modal.reportedBy", "Reported By")}</label>
          <input
            value={reportedBy}
            maxLength={200}
            onChange={(e) => setReportedBy(e.target.value)}
            placeholder={t("campaigns.customerSupport.modal.reportedByPlaceholder", "Client contact name / email")}
            className={fieldCls}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.modal.linkOptional", "Link to a Call or Agent (optional)")}</label>
          <div className="flex gap-2">
            <ToolbarSelect
              value={relatedType}
              onChange={(v) => {
                setRelatedType(v as "none" | "call" | "agent");
                setRelatedId("");
              }}
              options={[
                { label: t("campaigns.customerSupport.modal.relatedNone", "None"), value: "none" },
                { label: t("campaigns.customerSupport.modal.relatedCall", "Call"), value: "call" },
                { label: t("campaigns.customerSupport.modal.relatedAgent", "Agent"), value: "agent" },
              ]}
            />
            {relatedType === "call" && (
              <ToolbarSelect value={relatedId} onChange={setRelatedId} options={[{ label: t("campaigns.customerSupport.modal.selectCall", "Select a call…"), value: "" }, ...calls]} className="flex-1" />
            )}
            {relatedType === "agent" && (
              <ToolbarSelect value={relatedId} onChange={setRelatedId} options={[{ label: t("campaigns.customerSupport.modal.selectAgent", "Select an agent…"), value: "" }, ...agents]} className="flex-1" />
            )}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
            {t("campaigns.customerSupport.attach.label", "Attachments")} <span className="opacity-70">({t("campaigns.customerSupport.attach.optional", "optional, max 20MB total")})</span>
          </label>
          <AttachmentPicker files={files} onChange={setFiles} />
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-3 py-2 text-sm text-status-danger-text dark:text-status-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
