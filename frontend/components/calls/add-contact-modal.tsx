"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ToolbarButton } from "@/components/calls/form-controls";
import { createContact } from "@/lib/api/contacts";
import { clients as knownClients, type Client } from "@/lib/calls-data";
import { useT } from "@/lib/i18n/language-provider";

const inputClass =
  "w-full rounded-lg bg-base px-3 py-2 text-sm text-ink outline-none dark:bg-white/5 dark:text-ink-dark";

export function AddContactModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const t = useT();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [client, setClient] = useState<Client | "">(knownClients[0] ?? "");
  const [tagsInput, setTagsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setName("");
    setPhone("");
    setClient(knownClients[0] ?? "");
    setTagsInput("");
    setError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = async () => {
    if (!name.trim() || !phone.trim() || !client) return;
    setSubmitting(true);
    setError(null);
    try {
      await createContact({
        name: name.trim(),
        phone: phone.trim(),
        client,
        tags: tagsInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      onCreated();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create contact");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("calls.addContactModal.title", "Add Contact")}
      subtitle={t("calls.addContactModal.subtitle", "Create a new contact")}
      width="max-w-md"
      footer={
        <>
          <ToolbarButton variant="secondary" onClick={close}>
            {t("common.cancel", "Cancel")}
          </ToolbarButton>
          <ToolbarButton variant="primary" disabled={!name.trim() || !phone.trim() || !client || submitting} onClick={submit}>
            {submitting ? t("common.saving", "Saving...") : t("calls.addContactModal.create", "Create Contact")}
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
            {t("calls.addContactModal.client", "Client")} *
          </label>
          <select className={inputClass} value={client} onChange={(e) => setClient(e.target.value as Client)}>
            {knownClients.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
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
