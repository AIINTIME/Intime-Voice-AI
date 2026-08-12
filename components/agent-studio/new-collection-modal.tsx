"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import type { KnowledgeCollection } from "@/lib/agent-studio-data";
import { clients, type Client } from "@/lib/calls-data";

export const KB_COLLECTIONS_STORAGE_KEY = "voiceops_kb_collections";

export function loadStoredCollections(): KnowledgeCollection[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KB_COLLECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as KnowledgeCollection[]) : [];
  } catch {
    return [];
  }
}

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
  onCreated: (collection: KnowledgeCollection) => void;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const [client, setClient] = useState<Client>(clients[0]);

  const reset = () => {
    setName("");
    setClient(clients[0]);
  };

  const close = () => {
    reset();
    onClose();
  };

  const canSave = name.trim().length > 0;

  const handleSave = () => {
    const now = new Date().toISOString();
    const collection: KnowledgeCollection = {
      id: `kb_${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      client,
      documentCount: 0,
      embeddingStatus: "synced",
      lastSyncedAt: now,
    };

    try {
      const existing = loadStoredCollections();
      window.localStorage.setItem(KB_COLLECTIONS_STORAGE_KEY, JSON.stringify([...existing, collection]));
    } catch {
      window.localStorage.setItem(KB_COLLECTIONS_STORAGE_KEY, JSON.stringify([collection]));
    }

    onCreated(collection);
    close();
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
          <PurpleButton disabled={!canSave} onClick={handleSave}>
            {t("agentStudio.newCollectionModal.create", "Create Collection")}
          </PurpleButton>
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
          <select className={cn(inputClass)} value={client} onChange={(e) => setClient(e.target.value as Client)}>
            {clients.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Modal>
  );
}
