"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
<<<<<<< HEAD:components/agent-studio/new-collection-modal.tsx
import { BlueButton } from "@/components/agent-studio/agent-studio-shell";
import { cn } from "@/lib/utils";
=======
import { PurpleButton } from "@/components/agent-studio/agent-studio-shell";
>>>>>>> 4a3f44d2a73afcd5aea6536f8223c156dca01735:frontend/Intime-Voice-AI/components/agent-studio/new-collection-modal.tsx
import { useT } from "@/lib/i18n/language-provider";
import { createCollection, type KnowledgeCollectionRecord } from "@/lib/api/knowledge";
import { clients } from "@/lib/calls-data";

const inputClass =
  "w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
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
  const [client, setClient] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setName("");
    setClient("");
    setError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const canSave = name.trim().length > 0 && client.trim().length > 0 && !saving;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const collection = await createCollection({ name: name.trim(), client: client.trim() });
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
      title={t("agentStudio.newCollectionModal.title", "New Collection")}
      subtitle={t("agentStudio.newCollectionModal.subtitle", "Create an empty knowledge collection — upload documents once it's created.")}
      footer={
        <>
          <button
            onClick={close}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
<<<<<<< HEAD:components/agent-studio/new-collection-modal.tsx
          <BlueButton disabled={!canSave} onClick={handleSave}>
            {t("agentStudio.newCollectionModal.create", "Create Collection")}
          </BlueButton>
=======
          <PurpleButton disabled={!canSave} onClick={handleSave}>
            {saving ? t("common.saving", "Saving…") : t("agentStudio.newCollectionModal.create", "Create Collection")}
          </PurpleButton>
>>>>>>> 4a3f44d2a73afcd5aea6536f8223c156dca01735:frontend/Intime-Voice-AI/components/agent-studio/new-collection-modal.tsx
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
        <div>
          <FieldLabel>{t("agentStudio.newCollectionModal.client", "Client")}</FieldLabel>
          <input
            className={inputClass}
            list="new-collection-client-suggestions"
            value={client}
            onChange={(e) => setClient(e.target.value)}
            placeholder="e.g. Horizon Institute of Technology"
          />
          <datalist id="new-collection-client-suggestions">
            {clients.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        {error && <p className="text-xs text-status-danger-text dark:text-status-danger">{error}</p>}
      </div>
    </Modal>
  );
}
