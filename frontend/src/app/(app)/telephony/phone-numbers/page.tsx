"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Filter, Pencil, Phone, PhoneCall, Plus, Search, ShoppingCart, Tag, Trash2 } from "lucide-react";
import { TelephonyPageHeader } from "@/features/telephony/components/telephony-shell";
import {
  createPhoneNumber,
  deletePhoneNumber,
  getCarrierStatus,
  listPhoneNumbers,
  updatePhoneNumber,
  type CarrierNumberStatus,
  type PhoneNumberRecord,
} from "@/features/telephony/api/phone-numbers";
import { deleteAgentRoutingRule, listAgentRoutingRules, type AgentRoutingRuleRecord } from "@/features/telephony/api/agent-routing-rules";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { BuyNumbersDialog } from "@/features/telephony/components/buy-numbers-dialog";
import { MappingTable } from "@/features/telephony/components/mapping-table";
import { PhoneNumberRecycleBin } from "@/features/telephony/components/phone-number-recycle-bin";
import { RoutingRuleModal } from "@/features/telephony/components/routing-rule-modal";
import { RecycleBinNotice, usePreloadRecycleBinNotice } from "@/features/settings/components/recycle-bin/recycle-bin-notice";
import {
  DialogFooter,
  FlagTile,
  FormField,
  GlassDialog,
  IconField,
  Switch,
  dangerIconButtonCls,
  extractErrorDetail,
  fieldBase,
  glassButtonCls,
  primaryButtonCls,
} from "@/features/telephony/components/telephony-ui";
import { PageLoader } from "@/components/ui/loader";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { EditOnly, useAccess } from "@/lib/auth/use-access";

type StatusFilter = "all" | "enabled" | "disabled";

export default function PhoneNumbersPage() {
  usePreloadRecycleBinNotice();
  const t = useT();
  const { canView, canEdit } = useAccess();
  const canViewMapping = canView("telephony.agent_mapping");
  const canEditMapping = canEdit("telephony.agent_mapping");
  const canEditNumbers = canEdit("telephony.phone_numbers");
  const [numbers, setNumbers] = useState<PhoneNumberRecord[]>([]);
  const [rules, setRules] = useState<AgentRoutingRuleRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Phones show the list or the detail, one at a time.
  const [showDetail, setShowDetail] = useState(false);
  const [showBin, setShowBin] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyWarning, setBuyWarning] = useState<string | null>(null);
  // Numbers their carrier says cannot make calls yet (identity / KYC pending, blocked, inactive), by number. Others are absent.
  const [notReady, setNotReady] = useState<Record<string, CarrierNumberStatus>>({});
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AgentRoutingRuleRecord | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);

  function reload() {
    return Promise.all([
      listPhoneNumbers(),
      canViewMapping ? listAgentRoutingRules() : Promise.resolve([] as AgentRoutingRuleRecord[]),
      canEditMapping ? listAgents({ pageSize: 100 }).then((res) => res.agents) : Promise.resolve([] as AgentRecord[]),
    ])
      .then(([nums, rls, agentList]) => {
        setNumbers(nums);
        setRules(rls);
        setAgents(agentList);
        setLoadError(null);
        // Best effort and separate from the list: if the carrier cannot be reached nothing is shown, never an error.
        getCarrierStatus()
          .then((list) => setNotReady(Object.fromEntries(list.map((s) => [s.number, s]))))
          .catch(() => undefined);
      })
      .catch(() => {
        // Keep what is already on screen: wiping it would make real mappings look deleted.
        setLoadError("Couldn't load the latest phone numbers and mappings. What you see may be out of date — refresh the page.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    void reload();
    // reload only needs to run again when what this person may see changes (the mapping fetches depend on it)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewMapping, canEditMapping]);

  /** The agent a number is "assigned to": its enabled inbound handler, else any mapped agent. */
  const assignedAgent = (numberId: string) => {
    const mine = rules.filter((r) => r.phoneNumberId === numberId);
    return (mine.find((r) => r.direction === "inbound" && r.enabled) ?? mine.find((r) => r.enabled) ?? mine[0])?.agentName ?? null;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return numbers.filter((n) => {
      if (statusFilter === "enabled" && !n.enabled) return false;
      if (statusFilter === "disabled" && n.enabled) return false;
      if (!q) return true;
      const agent = rules
        .filter((r) => r.phoneNumberId === n.id)
        .map((r) => r.agentName ?? "")
        .join(" ");
      return `${n.number} ${n.label ?? ""} ${agent}`.toLowerCase().includes(q);
    });
  }, [numbers, rules, search, statusFilter]);

  const selected = numbers.find((n) => n.id === selectedId) ?? filtered[0] ?? null;
  const selectedRules = selected ? rules.filter((r) => r.phoneNumberId === selected.id) : [];

  async function handleToggle(n: PhoneNumberRecord, enabled: boolean) {
    setTogglingId(n.id);
    setNumbers((prev) => prev.map((x) => (x.id === n.id ? { ...x, enabled } : x)));
    try {
      const updated = await updatePhoneNumber(n.id, { enabled });
      setNumbers((prev) => prev.map((x) => (x.id === n.id ? updated : x)));
    } catch {
      setNumbers((prev) => prev.map((x) => (x.id === n.id ? { ...x, enabled: n.enabled } : x)));
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDeleteRule(rule: AgentRoutingRuleRecord) {
    try {
      await deleteAgentRoutingRule(rule.id);
      setLoadError(null);
    } catch {
      setLoadError("Couldn't delete that mapping — it is still saved. Please try again.");
    }
    await reload(); // always show what the server really holds
  }

  return (
    <>
      <TelephonyPageHeader
        title={t("telephony.phoneNumbers.pageTitle", "Phone Numbers & Agent Mapping")}
        subtitle={t("telephony.phoneNumbers.pageSubtitle", "Manage inbound phone numbers and map them to the right agents with routing rules.")}
      />

      {loadError && (
        <div role="alert" className="mx-4 mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className="glass-card m-4 flex min-h-0 flex-1 items-center justify-center">
          <PageLoader label={t("common.loading", "Loading…")} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-4 p-4 max-sm:p-3">
          {/* ---- numbers list ---- */}
          <aside className={cn("glass-card flex w-[400px] shrink-0 flex-col gap-3.5 p-4 max-2xl:w-[360px] max-xl:w-[320px] max-md:w-full max-md:min-w-0 max-md:shrink", showDetail && "max-md:hidden")}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[20px] font-bold tracking-[-0.02em] text-ink">{t("telephony.phoneNumbers.title", "Phone Numbers")}</h2>
                <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">
                  {t("telephony.phoneNumbers.listHint", "Numbers that can receive inbound calls. Assign each one to an agent.")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowBin((v) => !v);
                  setShowDetail(false);
                }}
                aria-pressed={showBin}
                aria-label={t("telephony.phoneNumbers.bin.title", "Recycle bin")}
                title={t("telephony.phoneNumbers.bin.title", "Recycle bin")}
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border transition-colors max-md:h-11 max-md:w-11",
                  showBin ? "border-accent-deepblue-500 bg-accent-deepblue-500/10 text-accent-deepblue-600" : "border-accent-violet-500/25 bg-white/60 text-[#345746] hover:border-accent-violet-500"
                )}
              >
                <Trash2 size={16} />
              </button>
            </div>

            {showBin ? (
              <PhoneNumberRecycleBin
                onClose={() => {
                  setShowBin(false);
                  void reload(); // a restore in the bin may have changed the active list behind it
                }}
              />
            ) : (
            <>
            <div className="flex items-center gap-2.5">
              <label className="glass-pill flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
                <Search size={16} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("telephony.phoneNumbers.searchPlaceholder", "Search phone numbers...")}
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
                />
              </label>
              <div className="relative">
                <button
                  type="button"
                  aria-label={t("telephony.phoneNumbers.filter", "Filter by status")}
                  aria-expanded={filterOpen}
                  onClick={() => setFilterOpen((o) => !o)}
                  className={cn(
                    "glass-pill relative flex h-11 w-11 items-center justify-center rounded-[14px] text-accent-violet-600",
                    statusFilter !== "all" && "border-accent-violet-500"
                  )}
                >
                  <Filter size={16} />
                  {statusFilter !== "all" && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent-blue-500" />}
                </button>
                {filterOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setFilterOpen(false)} />
                    <ul className="absolute right-0 top-full z-20 mt-1.5 min-w-[150px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl">
                      {(
                        [
                          ["all", t("telephony.phoneNumbers.filterAll", "All numbers")],
                          ["enabled", t("telephony.phoneNumbers.enabled", "Enabled")],
                          ["disabled", t("telephony.phoneNumbers.disabled", "Disabled")],
                        ] as [StatusFilter, string][]
                      ).map(([value, label]) => (
                        <li key={value}>
                          <button
                            type="button"
                            onClick={() => {
                              setStatusFilter(value);
                              setFilterOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center rounded-[9px] px-2.5 py-2 text-left text-[13px] transition-colors",
                              statusFilter === value
                                ? "bg-accent-violet-500/10 font-semibold text-accent-violet-600"
                                : "text-ink hover:bg-accent-violet-500/10"
                            )}
                          >
                            {label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>

            <EditOnly sub="telephony.phone_numbers">
              <button type="button" onClick={() => setAddOpen(true)} className={cn(primaryButtonCls, "h-12 w-full")}>
                <Plus size={16} /> {t("telephony.phoneNumbers.addNumber", "Add Phone Number")}
              </button>
              <button type="button" onClick={() => setBuyOpen(true)} className={cn(glassButtonCls, "h-12 w-full")}>
                <ShoppingCart size={16} /> {t("telephony.phoneNumbers.buyNumbers", "Buy Phone Numbers")}
              </button>
            </EditOnly>
            {buyWarning && (
              <p role="status" className="rounded-[12px] border border-status-warning/30 bg-status-warning/10 px-3 py-2 text-[12.5px] text-status-warning-text">
                {buyWarning}
              </p>
            )}

            <ul className="scrollbar-thin -mx-1 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto px-1 py-1">
              {numbers.length === 0 && (
                <li className="flex flex-col items-center gap-2 px-3 py-10 text-center text-sm text-ink-muted">
                  <PhoneCall size={26} />
                  {t(
                    "telephony.phoneNumbers.emptyState",
                    "No phone numbers yet — add the number your telephony provider gave you to start receiving inbound calls."
                  )}
                </li>
              )}
              {numbers.length > 0 && filtered.length === 0 && (
                <li className="px-3 py-10 text-center text-sm text-ink-muted">
                  {t("telephony.phoneNumbers.noResults", "No phone numbers match this search.")}
                </li>
              )}
              {filtered.map((n) => {
                const isSelected = selected?.id === n.id;
                const agent = assignedAgent(n.id);
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => {
                        setSelectedId(n.id);
                        setShowDetail(true);
                      }}
                      className={cn(
                        "flex w-full items-center gap-3.5 rounded-2xl border p-3 text-left transition-all duration-200",
                        isSelected
                          ? "border-accent-violet-500/45 bg-[linear-gradient(90deg,rgba(41,123,85,0.14),rgba(45,180,110,0.06))] shadow-[0_6px_18px_rgba(41,123,85,0.12)]"
                          : "border-white/80 bg-white/55 hover:-translate-y-px hover:bg-white/80"
                      )}
                    >
                      <FlagTile number={n.number} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="truncate text-[14.5px] font-bold text-ink">{n.number}</span>
                          <EnabledPill enabled={n.enabled} />
                          <NotReadyPill status={notReady[n.number]} />
                        </div>
                        <p className="mt-0.5 truncate text-[12.5px] text-ink-muted">
                          {agent ?? n.label ?? t("telephony.phoneNumbers.unassigned", "No agent assigned")}
                        </p>
                      </div>
                      <ChevronRight size={18} className="shrink-0 text-accent-violet-600" />
                    </button>
                  </li>
                );
              })}
            </ul>
            </>
            )}
          </aside>

          {/* ---- number detail ---- */}
          <section className={cn("glass-card flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden p-5 max-md:overflow-y-auto max-sm:p-4", !showDetail && "max-md:hidden")}>
            {selected ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowDetail(false)}
                  className="-mb-1 flex h-10 w-fit shrink-0 items-center gap-1 rounded-xl text-[13.5px] font-semibold text-accent-violet-600 md:hidden"
                >
                  <ChevronLeft size={18} /> {t("telephony.phoneNumbers.title", "Phone Numbers")}
                </button>
                <header className="flex shrink-0 flex-wrap items-center gap-4 max-md:gap-3">
                  <FlagTile number={selected.number} size={64} />
                  <div className="min-w-0 flex-1 basis-[240px] max-sm:basis-[160px]">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="truncate font-display text-[24px] font-bold tracking-[-0.02em] text-ink">{selected.number}</h2>
                      <EnabledPill enabled={selected.enabled} />
                      <NotReadyPill status={notReady[selected.number]} />
                    </div>
                    <p className="mt-1 text-[13.5px] text-ink-muted">
                      {assignedAgent(selected.id) ? (
                        <>
                          {t("telephony.phoneNumbers.assignedTo", "Assigned to:")}{" "}
                          <span className="font-semibold text-ink">{assignedAgent(selected.id)}</span>
                        </>
                      ) : (
                        selected.label ?? t("telephony.phoneNumbers.unassigned", "No agent assigned")
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 max-md:w-full max-md:flex-wrap">
                    <EditOnly sub="telephony.phone_numbers">
                      <button type="button" onClick={() => setEditOpen(true)} className={glassButtonCls}>
                        <Pencil size={15} /> {t("common.edit", "Edit")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteOpen(true)}
                        aria-label={t("common.delete", "Delete")}
                        title={t("common.delete", "Delete")}
                        className={dangerIconButtonCls}
                      >
                        <Trash2 size={17} />
                      </button>
                    </EditOnly>
                    <div className="flex items-center gap-2.5">
                      <Switch
                        checked={selected.enabled}
                        disabled={togglingId === selected.id || !canEditNumbers}
                        onChange={(v) => handleToggle(selected, v)}
                        label={t("telephony.phoneNumbers.active", "Active")}
                      />
                      <span className="text-[14px] font-semibold text-ink">
                        {selected.enabled ? t("telephony.phoneNumbers.active", "Active") : t("telephony.phoneNumbers.inactive", "Inactive")}
                      </span>
                    </div>
                  </div>
                </header>

                {canViewMapping && (
                  <>
                  {/* Only people who may see Agent Mapping get this notice. It appears only for a number its carrier says cannot make calls yet. */}
                  {notReady[selected.number] && (
                    <p role="status" className="shrink-0 rounded-[12px] border border-status-warning/30 bg-status-warning/10 px-3.5 py-2.5 text-[13px] text-status-warning-text">
                      {`${notReady[selected.number].message ?? t("telephony.phoneNumbers.notReadyFallback", "The carrier says this number cannot make calls yet.")} ${t("telephony.phoneNumbers.notReadyHint", "Do not use it for outbound calls or campaigns until this is fixed.")}`}
                    </p>
                  )}
                  <nav className="flex shrink-0 flex-wrap items-center gap-2" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected="true"
                      className="flex h-10 items-center rounded-xl border border-white/35 bg-gradient-accent px-4 text-[13.5px] font-semibold text-white shadow-[0_10px_22px_rgba(41,123,85,0.32)]"
                    >
                      {t("telephony.phoneNumbers.tabMapping", "Agent Mapping")}
                    </button>
                  </nav>

                  <div className="flex min-h-0 flex-1 flex-col gap-4 rounded-[18px] border border-white bg-white/35 p-4 max-md:flex-none max-sm:p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-[20px] font-bold tracking-[-0.02em] text-ink">
                            {t("telephony.phoneNumbers.mappedAgents", "Mapped Agents")}
                          </h3>
                          <p className="mt-0.5 text-[13px] text-ink-muted">
                            {t("telephony.phoneNumbers.mappedHint", "Assign this phone number to agents for inbound or outbound calls.")}
                          </p>
                        </div>
                        <EditOnly sub="telephony.agent_mapping">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRule(null);
                              setRuleModalOpen(true);
                            }}
                            className={primaryButtonCls}
                          >
                            <Plus size={16} /> {t("telephony.phoneNumbers.addMapping", "Add Mapping")}
                          </button>
                        </EditOnly>
                      </div>
                      <MappingTable
                        rules={selectedRules}
                        emptyHint={t("telephony.phoneNumbers.noMappings", "No agents are mapped to this number yet — add a mapping to let an agent handle its calls.")}
                        onEdit={(rule) => {
                          setEditingRule(rule);
                          setRuleModalOpen(true);
                        }}
                        onDelete={handleDeleteRule}
                      />
                  </div>
                  </>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                <Phone size={30} className="text-ink-muted" />
                <p className="max-w-sm text-sm text-ink-muted">
                  {t("telephony.phoneNumbers.selectPrompt", "Select a phone number to see its details and agent mapping.")}
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      <NumberDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSaved={(n) => {
          setSelectedId(n.id);
          setShowDetail(true);
          reload();
        }}
      />
      <BuyNumbersDialog
        open={buyOpen}
        onClose={() => setBuyOpen(false)}
        onPurchased={({ number, warning }) => {
          // A bought number lands in the same list as a manually added one, ready for Add Mapping.
          setBuyWarning(warning);
          // The list stays in view on phones so the warning is read.
          setSelectedId(number.id);
          reload();
        }}
      />
      {selected && (
        <>
          <NumberDialog open={editOpen} number={selected} onClose={() => setEditOpen(false)} onSaved={reload} />
          <DeleteNumberDialog
            open={deleteOpen}
            number={selected}
            mappedCount={selectedRules.length}
            onClose={() => setDeleteOpen(false)}
            onDeleted={() => {
              setSelectedId(null);
              setShowDetail(false);
              reload();
            }}
          />
        </>
      )}
      <RoutingRuleModal
        open={ruleModalOpen}
        editingRule={editingRule}
        presetNumberId={selected?.id}
        agents={agents}
        numbers={numbers}
        notReady={notReady}
        onClose={() => setRuleModalOpen(false)}
        onSaved={reload}
      />
    </>
  );
}

/** Shown only for a number its carrier says cannot make calls yet. Nothing at all for a number that is fine. */
function NotReadyPill({ status }: { status: CarrierNumberStatus | undefined }) {
  const t = useT();
  if (!status) return null;
  const label =
    status.state === "verification_required"
      ? t("telephony.phoneNumbers.verificationRequired", "Verification required")
      : status.state === "blocked"
        ? t("telephony.phoneNumbers.blocked", "Blocked")
        : t("telephony.phoneNumbers.notActive", "Not active");
  return (
    <span
      title={status.message ?? undefined}
      className="inline-flex items-center gap-1.5 rounded-full bg-status-warning-bg px-2.5 py-0.5 text-[12px] font-semibold text-status-warning-text"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-status-warning" />
      {label}
    </span>
  );
}

function EnabledPill({ enabled }: { enabled: boolean }) {
  const t = useT();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
        enabled
          ? "bg-status-success-bg text-status-success-text"
          : "bg-ink/5 text-ink-muted"
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", enabled ? "bg-status-success" : "bg-ink-muted")} />
      {enabled ? t("telephony.phoneNumbers.enabled", "Enabled") : t("telephony.phoneNumbers.disabled", "Disabled")}
    </span>
  );
}

/** Add (no `number` prop) or edit a phone number. The number itself is fixed once created — only
 *  its label and enabled flag can change (see PhoneNumberUpdateInput). */
function NumberDialog(props: NumberDialogProps) {
  if (!props.open) return null;
  return <NumberForm {...props} />;
}

interface NumberDialogProps {
  open: boolean;
  number?: PhoneNumberRecord;
  onClose: () => void;
  onSaved: (n: PhoneNumberRecord) => void;
}

function NumberForm({ open, number, onClose, onSaved }: NumberDialogProps) {
  const t = useT();
  const [value, setValue] = useState(number?.number ?? "");
  const [label, setLabel] = useState(number?.label ?? "");
  const [enabled, setEnabled] = useState(number?.enabled ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = !!number;

  async function handleSave() {
    if (!editing && !value.trim()) {
      setError(t("telephony.phoneNumbers.numberRequired", "Enter the real phone number, in E.164 format (e.g. +15551234567)."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = editing
        ? await updatePhoneNumber(number.id, { label: label.trim() || null, enabled })
        : await createPhoneNumber({ number: value.trim(), label: label.trim() || null });
      onSaved(saved);
      onClose();
    } catch (e) {
      setError(
        extractErrorDetail(e) ?? t("telephony.phoneNumbers.saveError", "Couldn't add this number — it may already be in use.")
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassDialog
      open={open}
      onClose={onClose}
      icon={Phone}
      title={editing ? t("telephony.phoneNumbers.editNumber", "Edit Phone Number") : t("telephony.phoneNumbers.addNumber", "Add Phone Number")}
      subtitle={
        editing
          ? t("telephony.phoneNumbers.editSubtitle", "Update the label or turn this number on or off.")
          : t("telephony.phoneNumbers.addSubtitle", "Register a number from your telephony provider.")
      }
      footer={
        <DialogFooter
          onCancel={onClose}
          onConfirm={handleSave}
          saving={saving}
          confirmLabel={editing ? t("common.save", "Save") : t("telephony.phoneNumbers.addNumber", "Add Phone Number")}
        />
      }
    >
      <FormField
        label={t("telephony.phoneNumbers.number", "Phone Number")}
        required={!editing}
        hint={
          editing
            ? t("telephony.phoneNumbers.numberLocked", "The number can't be changed. Delete it and add a new one instead.")
            : t("telephony.phoneNumbers.numberHint", "The real number from your telephony provider, already pointed at this account's SIP trunk.")
        }
      >
        <IconField icon={Phone}>
          <input
            name="phone-number"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={editing}
            placeholder="+15551234567"
            className={cn(fieldBase, "font-mono disabled:opacity-60")}
          />
        </IconField>
      </FormField>

      <FormField label={t("telephony.phoneNumbers.label", "Label (optional)")}>
        <IconField icon={Tag}>
          <input
            name="phone-label"
            autoComplete="off"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("telephony.phoneNumbers.labelPlaceholder", "e.g. HIT Admissions Line")}
            className={fieldBase}
          />
        </IconField>
      </FormField>

      {editing && (
        <div className="flex items-center justify-between gap-4 rounded-[14px] border border-white bg-white/50 px-4 py-3">
          <span className="text-[14px] font-semibold text-ink">{t("telephony.phoneNumbers.enabled", "Enabled")}</span>
          <Switch checked={enabled} onChange={setEnabled} label={t("telephony.phoneNumbers.enabled", "Enabled")} />
        </div>
      )}

      {!editing && (
        <p className="text-[12.5px] text-ink-muted">
          {t("telephony.phoneNumbers.assignLaterHint", "This number won't receive calls until you map it to an agent.")}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
    </GlassDialog>
  );
}

function DeleteNumberDialog(props: DeleteNumberDialogProps) {
  if (!props.open) return null;
  return <DeleteNumberForm {...props} />;
}

interface DeleteNumberDialogProps {
  open: boolean;
  number: PhoneNumberRecord;
  mappedCount: number;
  onClose: () => void;
  onDeleted: () => void;
}

function DeleteNumberForm({ open, number, mappedCount, onClose, onDeleted }: DeleteNumberDialogProps) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setBusy(true);
    setError(null);
    try {
      await deletePhoneNumber(number.id);
      onDeleted();
      onClose();
    } catch (e) {
      setError(extractErrorDetail(e) ?? t("telephony.phoneNumbers.deleteError", "Couldn't delete this number."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassDialog
      open={open}
      onClose={onClose}
      icon={Trash2}
      width="max-w-[460px]"
      title={t("telephony.phoneNumbers.deleteTitle", "Delete phone number?")}
      subtitle={number.number}
      footer={<DialogFooter danger onCancel={onClose} onConfirm={handleDelete} saving={busy} confirmLabel={t("common.delete", "Delete")} />}
    >
      <p className="text-[14px] text-ink">
        {mappedCount > 0
          ? `${t("telephony.phoneNumbers.deleteWarnMapped", "This number is mapped to")} ${mappedCount} ${
              mappedCount === 1 ? t("telephony.mapping.rule", "routing rule") : t("telephony.mapping.rules", "routing rules")
            }. ${t("telephony.phoneNumbers.deleteWarnTail", "Calls to it will stop being routed to those agents.")}`
          : t("telephony.phoneNumbers.deleteWarn", "This removes the number from your account.")}
      </p>
      <RecycleBinNotice kind="telephony" />
      {error && (
        <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
    </GlassDialog>
  );
}
