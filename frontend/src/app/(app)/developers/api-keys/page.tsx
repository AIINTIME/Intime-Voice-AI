"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, EllipsisVertical, KeyRound, Link2, Plus, Search, ShieldX, Tag } from "lucide-react";
import { DevelopersPageHeader, CodeBlock, ScopeChip } from "@/features/developers/components/developers-shell";
import { MenuItem, PopoverMenu, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { DialogFooter, FormField, GlassDialog, GlassSelect, IconField, extractErrorDetail, fieldBase } from "@/features/telephony/components/telephony-ui";
import { avatarTone } from "@/features/calls/lib/tones";
import { PageLoader } from "@/components/ui/loader";
import { useAuth } from "@/lib/auth/auth-context";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { createApiKey, listApiKeys, revokeApiKey, type ApiKey, type ApiScope } from "@/features/developers/api/developers";

function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

const COLS = "minmax(0,1.7fr) minmax(0,1.6fr) minmax(0,1.7fr) minmax(0,1.5fr) minmax(0,1.1fr) minmax(0,0.9fr) 64px";

export default function ApiKeysPage() {
  const { user } = useAuth();
  const t = useT();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [scopeCatalog, setScopeCatalog] = useState<ApiScope[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [generateOpen, setGenerateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Generate flow state
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listApiKeys()
      .then((res) => {
        if (cancelled) return;
        setKeys(res.keys);
        setScopeCatalog(res.scopes);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(extractErrorDetail(e) ?? "Couldn't load API keys.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return keys.filter((k) => {
      if (statusFilter !== "all" && k.status !== statusFilter) return false;
      if (q && !k.name.toLowerCase().includes(q) && !k.keyPrefix.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [keys, search, statusFilter]);

  const closeGenerate = () => {
    setGenerateOpen(false);
    setName("");
    setScopes([]);
    setRevealedKey(null);
    setActionError(null);
  };

  const handleGenerate = async () => {
    if (!name.trim() || scopes.length === 0) return;
    setBusy(true);
    setActionError(null);
    try {
      // The server makes the key, stores only its hash and hands the full key back this one time.
      const res = await createApiKey({ name: name.trim(), scopes, createdBy: user?.name ?? "" });
      setKeys((prev) => [res.key, ...prev]);
      setRevealedKey(res.fullKey);
    } catch (e) {
      setActionError(extractErrorDetail(e) ?? t("developers.apiKeys.modal.generateError", "Couldn't generate the key."));
    } finally {
      setBusy(false);
    }
  };

  const toggleScope = (s: string) => setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      const updated = await revokeApiKey(revokeTarget.id);
      setKeys((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
      setRevokeTarget(null);
    } catch (e) {
      setActionError(extractErrorDetail(e) ?? t("developers.apiKeys.modal.revokeError", "Couldn't revoke the key."));
    } finally {
      setBusy(false);
    }
  };

  const daysAgo = (iso: string) => {
    const days = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86400000));
    if (days === 0) return t("developers.apiKeys.today", "Today");
    return `${days} ${days === 1 ? t("developers.apiKeys.dayAgo", "day ago") : t("developers.apiKeys.daysAgo", "days ago")}`;
  };
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" });

  return (
    <>
      <DevelopersPageHeader
        icon={<Link2 size={24} />}
        title={t("developers.apiKeys.title", "API Keys")}
        subtitle={t("developers.apiKeys.pageSubtitle", "Manage your API keys to access the InTime platform.")}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        {/* ---- filters ---- */}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="glass-pill flex h-11 min-w-[260px] max-w-[560px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("developers.apiKeys.searchPlaceholder", "Search by name or key...")}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
            />
          </label>
          <div className="ml-auto flex items-center gap-3">
            <GlassSelect
              ariaLabel={t("developers.apiKeys.table.status", "Status")}
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-[170px]"
              options={[
                { value: "all", label: t("developers.apiKeys.allStatuses", "All Statuses") },
                { value: "active", label: t("developers.apiKeys.status.active", "Active") },
                { value: "revoked", label: t("developers.apiKeys.status.revoked", "Revoked") },
              ]}
            />
            <button type="button" onClick={() => setGenerateOpen(true)} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px]")}>
              <Plus size={16} /> {t("developers.apiKeys.generateNewKey", "Generate New Key")}
            </button>
          </div>
        </div>

        {/* ---- table ---- */}
        <section className="glass-card flex min-h-0 flex-1 flex-col overflow-hidden">
         {/* header + rows share one horizontal scroller so the columns stay aligned */}
         <div className="scrollbar-thin flex min-h-0 flex-1 overflow-x-auto">
          <div className="flex min-h-0 min-w-[1080px] flex-1 flex-col">
          <div
            className="grid shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-5 py-3.5 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted"
            style={{ gridTemplateColumns: COLS }}
          >
            <span>{t("developers.apiKeys.table.name", "Name")}</span>
            <span>{t("developers.apiKeys.table.key", "API Key")}</span>
            <span>{t("developers.apiKeys.table.scopes", "Scopes")}</span>
            <span>{t("developers.apiKeys.table.createdBy", "Created By")}</span>
            <span>{t("developers.apiKeys.table.lastUsed", "Last Used")}</span>
            <span>{t("developers.apiKeys.table.status", "Status")}</span>
            <span className="text-right">{t("developers.apiKeys.table.actions", "Actions")}</span>
          </div>

          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <PageLoader label={t("common.loading", "Loading…")} />
            ) : loadError ? (
              <p role="alert" className="px-6 py-14 text-center text-sm text-status-danger-text dark:text-status-danger">
                {loadError}
              </p>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
                <KeyRound className="text-ink-muted dark:text-ink-dark-muted" size={28} />
                <p className="max-w-md text-sm text-ink-muted dark:text-ink-dark-muted">
                  {keys.length === 0
                    ? t("developers.apiKeys.emptyState", "No API keys yet. Generate one to authenticate against the VoiceOps API.")
                    : t("developers.apiKeys.noMatches", "No API keys match these filters.")}
                </p>
              </div>
            ) : (
              filtered.map((k) => (
                <div
                  key={k.id}
                  className="grid items-center gap-3 border-b border-accent-violet-500/[0.07] px-5 py-4 transition-colors last:border-b-0 hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span className="truncate text-[14.5px] font-bold text-ink dark:text-ink-dark" title={k.name}>
                    {k.name}
                  </span>
                  <CodeBlock value={k.keyPrefix} masked={`${k.keyPrefix}········`} />
                  <div className="flex flex-wrap gap-1.5">
                    {k.scopes.map((s) => (
                      <ScopeChip key={s}>{s}</ScopeChip>
                    ))}
                  </div>
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold", avatarTone(k.createdBy))}>{initials(k.createdBy)}</span>
                    <span className="truncate text-[14px] text-ink dark:text-ink-dark">{k.createdBy}</span>
                  </div>
                  <div className="min-w-0">
                    {k.lastUsedAt ? (
                      <>
                        <p className="text-[14px] font-semibold text-ink dark:text-ink-dark">{daysAgo(k.lastUsedAt)}</p>
                        <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{fmtDay(k.lastUsedAt)}</p>
                      </>
                    ) : (
                      <>
                        <p className="text-[14px] font-semibold text-ink dark:text-ink-dark">—</p>
                        <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{t("developers.apiKeys.neverUsed", "Never used")}</p>
                      </>
                    )}
                  </div>
                  <div>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold",
                        k.status === "active"
                          ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
                          : "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]"
                      )}
                    >
                      <span className={cn("h-1.5 w-1.5 rounded-full", k.status === "active" ? "bg-status-success" : "bg-[#ef4444]")} />
                      {k.status === "active" ? t("developers.apiKeys.status.active", "Active") : t("developers.apiKeys.status.revoked", "Revoked")}
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <PopoverMenu
                      align="right"
                      panelClassName="w-48"
                      trigger={({ toggle }) => (
                        <button
                          type="button"
                          onClick={toggle}
                          aria-label={t("developers.apiKeys.rowActions", "Key actions")}
                          className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-white bg-white/70 text-[#34507c] shadow-[0_2px_8px_rgba(37,99,235,0.06)] transition-colors hover:bg-white dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:shadow-none dark:hover:bg-white/10"
                        >
                          <EllipsisVertical size={17} />
                        </button>
                      )}
                    >
                      {(close) => (
                        <>
                          <MenuItem
                            onClick={() => {
                              navigator.clipboard?.writeText(k.keyPrefix);
                              close();
                            }}
                          >
                            <span className="flex items-center gap-2">
                              <Copy size={14} /> {t("developers.apiKeys.copyPrefix", "Copy key prefix")}
                            </span>
                          </MenuItem>
                          {k.status === "active" && (
                            <MenuItem
                              onClick={() => {
                                close();
                                setRevokeTarget(k);
                              }}
                            >
                              <span className="flex items-center gap-2 text-[#dc2626] dark:text-[#fca5a5]">
                                <ShieldX size={14} /> {t("developers.apiKeys.revoke", "Revoke")}
                              </span>
                            </MenuItem>
                          )}
                        </>
                      )}
                    </PopoverMenu>
                  </div>
                </div>
              ))
            )}
          </div>
          </div>
         </div>
        </section>
      </div>

      {/* Generate Key dialog */}
      <GlassDialog
        open={generateOpen}
        onClose={closeGenerate}
        icon={KeyRound}
        title={revealedKey ? t("developers.apiKeys.modal.keyGenerated", "Key Generated") : t("developers.apiKeys.modal.generateNewKey", "Generate New Key")}
        subtitle={revealedKey ? undefined : t("developers.apiKeys.modal.breadcrumb", "Developers · API Keys")}
        footer={
          revealedKey ? (
            <DialogFooterDone onClick={closeGenerate} label={t("developers.apiKeys.modal.done", "Done")} />
          ) : (
            <DialogFooter onCancel={closeGenerate} onConfirm={handleGenerate} saving={busy} disabled={!name.trim() || scopes.length === 0} confirmLabel={t("developers.apiKeys.modal.generateKey", "Generate Key")} />
          )
        }
      >
        {revealedKey ? (
          <>
            <div className="flex items-start gap-3 rounded-[14px] border border-[#f59e0b]/30 bg-[#f59e0b]/[0.12] px-4 py-3">
              <AlertTriangle size={17} className="mt-0.5 shrink-0 text-[#d97706] dark:text-[#fcd34d]" />
              <p className="text-[13.5px] font-medium text-[#b45309] dark:text-[#fcd34d]">
                {t(
                  "developers.apiKeys.modal.oneTimeWarning",
                  "This is the only time you'll see this key — copy it now. It cannot be shown again after this screen closes."
                )}
              </p>
            </div>
            <FormField label={t("developers.apiKeys.modal.fullApiKey", "Full API key")}>
              <CodeBlock value={revealedKey} />
            </FormField>
          </>
        ) : (
          <>
            <FormField label={t("developers.apiKeys.modal.keyName", "Key name")} required>
              <IconField icon={Tag}>
                <input
                  name="api-key-name"
                  autoComplete="off"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("developers.apiKeys.modal.keyNamePlaceholder", "e.g. CRM Sync Service")}
                  className={fieldBase}
                />
              </IconField>
            </FormField>
            <FormField label={t("developers.apiKeys.modal.scopes", "Scopes")} required>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {scopeCatalog.map((s) => {
                  const on = scopes.includes(s.value);
                  return (
                    <button
                      key={s.value}
                      type="button"
                      disabled={!s.available}
                      title={s.description}
                      onClick={() => toggleScope(s.value)}
                      aria-pressed={on}
                      className={cn(
                        "flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left transition-colors",
                        !s.available && "cursor-not-allowed opacity-50",
                        on
                          ? "border-accent-violet-500/45 bg-accent-blue-500/10"
                          : "border-white bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                          on ? "border-transparent bg-gradient-accent text-white" : "border-accent-violet-500/30 bg-white/80 dark:bg-white/10"
                        )}
                      >
                        {on && <Check size={13} strokeWidth={3} />}
                      </span>
                      <span className="min-w-0">
                        <code className="block truncate font-mono text-[12.5px] text-ink dark:text-ink-dark">{s.value}</code>
                        <span className="block truncate text-[12px] text-ink-muted dark:text-ink-dark-muted">
                          {s.available ? s.label : t("developers.apiKeys.modal.comingSoon", "Coming soon")}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </FormField>
            {actionError && (
              <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] text-status-danger-text dark:text-status-danger">
                {actionError}
              </p>
            )}
          </>
        )}
      </GlassDialog>

      {/* Revoke confirm dialog */}
      <GlassDialog
        open={!!revokeTarget}
        onClose={() => setRevokeTarget(null)}
        icon={ShieldX}
        width="max-w-[480px]"
        title={t("developers.apiKeys.modal.revokeTitle", "Revoke API Key")}
        subtitle={revokeTarget?.name}
        footer={<DialogFooter danger onCancel={() => setRevokeTarget(null)} onConfirm={handleRevoke} saving={busy} confirmLabel={t("developers.apiKeys.modal.revokeKey", "Revoke Key")} />}
      >
        <p className="text-[14px] text-ink dark:text-ink-dark">
          {t(
            "developers.apiKeys.modal.revokeWarning",
            "Any system currently using this key will start failing immediately. This action is irreversible — a revoked key cannot be reactivated; a new key must be generated instead."
          )}
        </p>
        {actionError && revokeTarget && (
          <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] text-status-danger-text dark:text-status-danger">
            {actionError}
          </p>
        )}
      </GlassDialog>
    </>
  );
}

function DialogFooterDone({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className={headerPrimaryButtonCls + " h-11 px-6 text-[13.5px]"}>
      {label}
    </button>
  );
}
