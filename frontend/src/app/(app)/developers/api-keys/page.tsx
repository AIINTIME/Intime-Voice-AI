"use client";

import { useState } from "react";
import { AlertTriangle, KeyRound, Plus } from "lucide-react";
import {
  DevelopersPageHeader,
  ToolbarRow,
  ContentRegion,
  CyanButton,
  CodeBlock,
  ScopeChip,
} from "@/features/developers/components/developers-shell";
import { StatusPill } from "@/components/ui/status-pill";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/lib/i18n/language-provider";
import {
  apiKeys as initialApiKeys,
  apiKeyScopes,
  fmtRelative,
  type ApiKey,
  type ApiKeyScope,
} from "@/features/developers/data/developers";

function genFullKey() {
  const rand = Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
  return `vops_live_${rand}`;
}

export default function ApiKeysPage() {
  const t = useT();
  const [keys, setKeys] = useState<ApiKey[]>(initialApiKeys);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiKey | null>(null);

  // Generate flow state
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>([]);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const closeGenerate = () => {
    setGenerateOpen(false);
    setName("");
    setScopes([]);
    setRevealedKey(null);
  };

  const handleGenerate = () => {
    if (!name.trim() || scopes.length === 0) return;
    const fullKey = genFullKey();
    const newKey: ApiKey = {
      id: `key_${Date.now()}`,
      name: name.trim(),
      keyPrefix: fullKey.replace("vops_live_", "vops_live_").slice(0, 14),
      scopes,
      createdBy: "Mainak Chaudhuri",
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      status: "active",
    };
    setKeys((prev) => [newKey, ...prev]);
    setRevealedKey(fullKey);
  };

  const toggleScope = (s: ApiKeyScope) => {
    setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const handleRevoke = () => {
    if (!revokeTarget) return;
    setKeys((prev) => prev.map((k) => (k.id === revokeTarget.id ? { ...k, status: "revoked" } : k)));
    setRevokeTarget(null);
  };

  return (
    <>
      <DevelopersPageHeader title={t("developers.apiKeys.title", "API Keys")} subtitle={t("developers.apiKeys.subtitle", "Developers")} />

      <ToolbarRow>
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {keys.filter((k) => k.status === "active").length}{" "}
          {keys.filter((k) => k.status === "active").length === 1
            ? t("developers.apiKeys.activeKeySingular", "active key")
            : t("developers.apiKeys.activeKeyPlural", "active keys")}
        </p>
        <div className="ml-auto">
          <CyanButton onClick={() => setGenerateOpen(true)}>
            <Plus size={14} /> {t("developers.apiKeys.generateNewKey", "Generate New Key")}
          </CyanButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[18%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
            <col className="w-[14%]" />
            <col className="w-[12%]" />
            <col className="w-[9%]" />
            <col className="w-[7%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("developers.apiKeys.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.apiKeys.table.key", "Key")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.apiKeys.table.scopes", "Scopes")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.apiKeys.table.createdBy", "Created By")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.apiKeys.table.lastUsed", "Last Used")}</th>
              <th className="px-3 py-3 font-medium">{t("developers.apiKeys.table.status", "Status")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr
                key={k.id}
                className="border-b border-ink/10 transition-colors duration-150 dark:border-white/10"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={k.name}>
                  {k.name}
                </td>
                <td className="px-3 py-2.5">
                  <CodeBlock value={k.keyPrefix} masked={`${k.keyPrefix}····`} />
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {k.scopes.map((s) => (
                      <ScopeChip key={s}>{s}</ScopeChip>
                    ))}
                  </div>
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted" title={k.createdBy}>
                  {k.createdBy}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                  {fmtRelative(k.lastUsedAt)}
                </td>
                <td className="px-3 py-2.5">
                  <StatusPill status={k.status === "active" ? "success" : "neutral"}>
                    {k.status === "active" ? t("developers.apiKeys.status.active", "Active") : t("developers.apiKeys.status.revoked", "Revoked")}
                  </StatusPill>
                </td>
                <td className="px-3 py-2.5 text-right">
                  {k.status === "active" && (
                    <button
                      onClick={() => setRevokeTarget(k)}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-status-danger-text transition-colors hover:bg-status-danger-bg dark:text-status-danger dark:hover:bg-status-danger/10"
                    >
                      {t("developers.apiKeys.revoke", "Revoke")}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {keys.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  {t("developers.apiKeys.emptyState", "No API keys yet. Generate one to authenticate against the VoiceOps API.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>

      {/* Generate Key modal */}
      <Modal
        open={generateOpen}
        onClose={closeGenerate}
        title={revealedKey ? t("developers.apiKeys.modal.keyGenerated", "Key Generated") : t("developers.apiKeys.modal.generateNewKey", "Generate New Key")}
        subtitle={revealedKey ? undefined : t("developers.apiKeys.modal.breadcrumb", "Developers · API Keys")}
        footer={
          revealedKey ? (
            <button
              onClick={closeGenerate}
              className="rounded-xl bg-accent-cyan-500 px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110"
            >
              {t("developers.apiKeys.modal.done", "Done")}
            </button>
          ) : (
            <>
              <button
                onClick={closeGenerate}
                className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
              >
                {t("common.cancel", "Cancel")}
              </button>
              <CyanButton onClick={handleGenerate} disabled={!name.trim() || scopes.length === 0}>
                {t("developers.apiKeys.modal.generateKey", "Generate Key")}
              </CyanButton>
            </>
          )
        }
      >
        {revealedKey ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-xl bg-status-warning-bg px-4 py-3 dark:bg-status-warning/10">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-status-warning-text dark:text-status-warning" />
              <p className="text-sm font-medium text-status-warning-text dark:text-status-warning">
                {t(
                  "developers.apiKeys.modal.oneTimeWarning",
                  "This is the only time you'll see this key — copy it now. It cannot be shown again after this screen closes."
                )}
              </p>
            </div>
            <div>
              <p className="mb-1.5 text-xs text-ink-muted dark:text-ink-dark-muted">{t("developers.apiKeys.modal.fullApiKey", "Full API key")}</p>
              <CodeBlock value={revealedKey} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
                {t("developers.apiKeys.modal.keyName", "Key name")}
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("developers.apiKeys.modal.keyNamePlaceholder", "e.g. CRM Sync Service")}
                className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
                {t("developers.apiKeys.modal.scopes", "Scopes")}
              </label>
              <div className="flex flex-col gap-1.5">
                {apiKeyScopes.map((s) => (
                  <label
                    key={s.value}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                  >
                    <input
                      type="checkbox"
                      checked={scopes.includes(s.value)}
                      onChange={() => toggleScope(s.value)}
                      className="h-3.5 w-3.5 rounded accent-accent-cyan-500"
                    />
                    <code className="font-mono text-xs text-graphite dark:text-ink-dark-muted">{s.value}</code>
                    <span className="text-ink-muted dark:text-ink-dark-muted">— {s.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Revoke confirm modal */}
      <Modal
        open={!!revokeTarget}
        onClose={() => setRevokeTarget(null)}
        title={t("developers.apiKeys.modal.revokeTitle", "Revoke API Key")}
        subtitle={revokeTarget?.name}
        width="max-w-md"
        footer={
          <>
            <button
              onClick={() => setRevokeTarget(null)}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              onClick={handleRevoke}
              className="rounded-xl bg-status-danger px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-95"
            >
              {t("developers.apiKeys.modal.revokeKey", "Revoke Key")}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-status-danger-bg dark:bg-status-danger/15">
            <KeyRound size={15} className="text-status-danger-text dark:text-status-danger" />
          </div>
          <p className="text-sm text-ink dark:text-ink-dark">
            {t(
              "developers.apiKeys.modal.revokeWarning",
              "Any system currently using this key will start failing immediately. This action is irreversible — a revoked key cannot be reactivated; a new key must be generated instead."
            )}
          </p>
        </div>
      </Modal>
    </>
  );
}
