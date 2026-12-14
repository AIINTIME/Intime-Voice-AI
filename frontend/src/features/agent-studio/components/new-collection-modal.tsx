"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";
import { createCollection, type KnowledgeCollectionRecord } from "@/features/agent-studio/api/knowledge";

const inputClass =
  "w-full px-3.5 py-2.5 text-sm text-ink outline-none placeholder:text-ink-muted rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
      {children}
    </label>
  );
}

export function NewCollectionModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (collection: KnowledgeCollectionRecord) => void;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setName("");
    setError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const canSave = name.trim().length > 0 && !saving;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const collection = await createCollection({ name: name.trim() });
      onCreated(collection);
      close();
    } catch {
      setError(t("agentStudio.newCollectionModal.saveError", "Failed to create collection. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      width="max-w-lg"
      roundClose
      popup
      title={t("agentStudio.newCollectionModal.title", "New Collection")}
      subtitle={t("agentStudio.newCollectionModal.subtitle", "Create an empty knowledge collection — upload documents once it's created.")}
      footer={
        <>
          <BlueButton variant="outline" onClick={close} className="max-sm:h-11 max-sm:flex-1 max-sm:justify-center">
            {t("common.cancel", "Cancel")}
          </BlueButton>
          <BlueButton disabled={!canSave} onClick={handleSave} className="max-sm:h-11 max-sm:flex-1 max-sm:justify-center">
            {saving ? t("common.saving", "Saving…") : t("agentStudio.newCollectionModal.create", "Create Collection")}
          </BlueButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <FieldLabel>{t("agentStudio.newCollectionModal.name", "Collection Name")}</FieldLabel>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. HIT Scholarship Policies"
            autoFocus
          />
        </div>
        {error && <p className="break-words text-xs text-status-danger-text">{error}</p>}
      </div>
    </Modal>
  );
}
