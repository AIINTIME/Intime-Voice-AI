"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { createContact, updateContact, type Contact } from "@/features/calls/api/contacts";
import { useT } from "@/lib/i18n/language-provider";

const inputClass =
  "w-full rounded-lg bg-base px-3 py-2 text-sm text-ink outline-none dark:bg-white/5 dark:text-ink-dark";

export function AddContactModal({
  open,
  onClose,
  onSaved,
  contact,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** When set, the modal edits this contact instead of creating a new one. */
  contact?: Contact | null;
}) {
  const t = useT();
  const isEdit = !!contact;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(contact?.name ?? "");
    setPhone(contact?.phone ?? "");
    setEmail(contact?.email ?? "");
    setTagsInput(contact?.tags.join(", ") ?? "");
    setError(null);
  }, [open, contact]);

  const close = () => {
    onClose();
  };

  const submit = async () => {
    if (!name.trim() || !phone.trim()) return;
    setSubmitting(true);
    setError(null);
    const input = {
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      tags: tagsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      if (isEdit && contact) {
        await updateContact(contact.id, input);
      } else {
        await createContact(input);
      }
      onSaved();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${isEdit ? "update" : "create"} contact`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={isEdit ? t("calls.addContactModal.editTitle", "Edit Contact") : t("calls.addContactModal.title", "Add Contact")}
      subtitle={isEdit ? t("calls.addContactModal.editSubtitle", "Update contact details") : t("calls.addContactModal.subtitle", "Create a new contact")}
      width="max-w-md"
      footer={
        <>
          <ToolbarButton variant="secondary" onClick={close}>
            {t("common.cancel", "Cancel")}
          </ToolbarButton>
          <ToolbarButton variant="primary" disabled={!name.trim() || !phone.trim() || submitting} onClick={submit}>
            {submitting
              ? t("common.saving", "Saving...")
              : isEdit
              ? t("calls.addContactModal.save", "Save Changes")
              : t("calls.addContactModal.create", "Create Contact")}
          </ToolbarButton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
            {t("calls.addContactModal.name", "Name")} *
          </label>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("calls.addContactModal.namePlaceholder", "Full name")} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
            {t("calls.addContactModal.phone", "Phone Number")} *
          </label>
          <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1234567890" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
            {t("calls.addContactModal.email", "Email (Optional)")}
          </label>
          <input className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="contact@example.com" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
            {t("calls.addContactModal.tags", "Tags (comma-separated, optional)")}
          </label>
          <input className={inputClass} value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="vip, follow-up" />
        </div>
        {error && <p className="text-xs text-status-danger">{error}</p>}
      </div>
    </Modal>
  );
}
