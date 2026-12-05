"use client";

import { useState, type ReactNode } from "react";
import { Drawer } from "@/components/ui/drawer";
import { FilterSelect } from "@/components/ui/filter-select";
import { AttachmentPicker } from "@/features/support/components/attachment-picker";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { createTicket, uploadAttachments, type TicketDetail } from "@/features/support/api/support";
import type { TicketCategory, TicketPriority } from "@mock/support/support";

export interface RelatedOption {
  label: string;
  value: string;
}

/** Most pictures one ticket can be raised with. */
const MAX_IMAGES = 8;

/** Same field look as the ticket panel: white, a soft border, a green ring on focus. */
const FIELD =
  "w-full rounded-xl border border-ink/10 bg-white px-3.5 text-[14px] text-ink outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-[#1E9E5A] focus-visible:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]";
const SELECT_TONE = "border-ink/10 bg-white text-ink";

function Field({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="mb-1.5 block truncate text-[12.5px] font-medium text-ink-muted">{label}</label>
      {children}
    </div>
  );
}

/** The New Ticket form, in a side panel from the right like the ticket view. The parent mounts it only while open,
 *  so every opening starts with a clean form. */
export function NewTicketDrawer({
  open,
  calls,
  agents,
  actor,
  onClose,
  onCreated,
}: {
  /** The page keeps this mounted so the panel can slide out; give it a new `key` for each opening to start a clean form. */
  open: boolean;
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
  const [category, setCategory] = useState<TicketCategory>("general");
  const [priority, setPriority] = useState<TicketPriority>("medium");
  const [relatedType, setRelatedType] = useState<"none" | "call" | "agent">("none");
  const [relatedId, setRelatedId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canCreate = !!subject.trim() && !!description.trim() && !saving;

  const submit = async () => {
    if (!canCreate) return;
    setSaving(true);
    setError(null);
    try {
      let ticket = await createTicket({
        subject: subject.trim(),
        description: description.trim(),
        client: null,
        category,
        priority,
        // Who is raising it comes from the signed-in person, not from a form field.
        reportedBy: actor,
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
    <Drawer
      open={open}
      // A save in flight cannot be cancelled, so the panel stays until it answers.
      onClose={saving ? () => {} : onClose}
      title={t("campaigns.customerSupport.modal.newTicketTitle", "Create New Ticket")}
      subtitle={t("campaigns.customerSupport.modal.subtitle", "Tell us what's going on. The team will get back as soon as possible.")}
      width="w-full sm:w-[620px]"
      roundClose
    >
      <div className="flex min-h-full flex-col">
        <div className="flex flex-1 flex-col gap-4 px-5 py-4">
          <Field label={t("campaigns.customerSupport.table.subject", "Subject")}>
            <input
              value={subject}
              maxLength={200}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t("campaigns.customerSupport.modal.subjectPlaceholder", "e.g. Outbound calls failing on my SIP trunk")}
              className={cn(FIELD, "h-11")}
            />
          </Field>

          <Field label={t("campaigns.customerSupport.drawer.description", "Describe your issue")}>
            <textarea
              value={description}
              maxLength={10000}
              onChange={(e) => setDescription(e.target.value)}
              rows={6}
              placeholder={t("campaigns.customerSupport.modal.descriptionPlaceholder", "What happened and when it started. Include numbers, call IDs or error messages if you have them.")}
              className={cn(FIELD, "resize-none py-3 leading-relaxed")}
            />
          </Field>

          {/* Priority, Category and the link to a call or agent share one row. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t("campaigns.customerSupport.table.priority", "Priority")} className="min-w-0">
              <FilterSelect label={t("campaigns.customerSupport.table.priority", "Priority")} value={priority} onChange={(v) => setPriority(v as TicketPriority)} options={priorityOptions} toneClass={SELECT_TONE} fixedWidth="w-full" rootClassName="w-full" />
            </Field>
            <Field label={t("campaigns.customerSupport.table.category", "Category")} className="min-w-0">
              <FilterSelect label={t("campaigns.customerSupport.table.category", "Category")} value={category} onChange={(v) => setCategory(v as TicketCategory)} options={categoryOptions} toneClass={SELECT_TONE} fixedWidth="w-full" rootClassName="w-full" />
            </Field>
            <Field label={t("support.tickets.linkShort", "Link Call / Agent")} className="min-w-0">
              <FilterSelect
                label={t("campaigns.customerSupport.modal.linkOptional", "Link to a Call or Agent (optional)")}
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
                toneClass={SELECT_TONE}
                fixedWidth="w-full"
                rootClassName="w-full"
              />
            </Field>
          </div>
          {/* Once Call or Agent is chosen, the picker for it opens on its own line so long names fit. */}
          {relatedType === "call" && (
            <FilterSelect
              label={t("campaigns.customerSupport.modal.selectCall", "Select a call…")}
              value={relatedId}
              onChange={setRelatedId}
              options={[{ label: t("campaigns.customerSupport.modal.selectCall", "Select a call…"), value: "" }, ...calls]}
              toneClass={SELECT_TONE}
              fixedWidth="w-full"
              rootClassName="w-full"
            />
          )}
          {relatedType === "agent" && (
            <FilterSelect
              label={t("campaigns.customerSupport.modal.selectAgent", "Select an agent…")}
              value={relatedId}
              onChange={setRelatedId}
              options={[{ label: t("campaigns.customerSupport.modal.selectAgent", "Select an agent…"), value: "" }, ...agents]}
              toneClass={SELECT_TONE}
              fixedWidth="w-full"
              rootClassName="w-full"
            />
          )}

          <Field
            label={
              <>
                {t("campaigns.customerSupport.attach.label", "Attachments")} <span className="opacity-70">({`${t("support.tickets.attach.optionalImages", "optional, up to")} ${MAX_IMAGES} ${t("support.tickets.attach.images", "images")}, ${t("support.tickets.attach.maxTotal", "max 20MB total")}`})</span>
              </>
            }
          >
            <AttachmentPicker files={files} onChange={setFiles} imagesOnly maxFiles={MAX_IMAGES} />
          </Field>

          {error && (
            <p role="alert" className="rounded-xl border border-[#F3C6C2] bg-[#FDECEA] px-3.5 py-2 text-[13px] font-semibold text-[#B42318]">
              {error}
            </p>
          )}
        </div>

        {/* Stays at the bottom of the panel while the form scrolls. */}
        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-ink/10 bg-[#f7faff]/95 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-11 rounded-xl border border-ink/10 bg-white px-5 text-[13.5px] font-semibold text-ink-muted transition-colors hover:text-ink disabled:opacity-50"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canCreate}
            className="h-11 rounded-xl bg-[#1E9E5A] px-5 text-[13.5px] font-semibold text-white transition-opacity hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? t("campaigns.customerSupport.modal.creating", "Creating…") : t("campaigns.customerSupport.modal.createTicket", "Create Ticket")}
          </button>
        </div>
      </div>
    </Drawer>
  );
}
