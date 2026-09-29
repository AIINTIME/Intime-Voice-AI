"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, PhoneCall, Loader2 } from "lucide-react";
import { TelephonyPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/telephony/components/telephony-shell";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusPill } from "@/components/ui/status-pill";
import {
  createPhoneNumber,
  deletePhoneNumber,
  listPhoneNumbers,
  type PhoneNumberRecord,
} from "@/features/telephony/api/phone-numbers";
import { useT } from "@/lib/i18n/language-provider";

export default function PhoneNumbersPage() {
  const t = useT();
  const [numbers, setNumbers] = useState<PhoneNumberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  function reload() {
    listPhoneNumbers()
      .then(setNumbers)
      .catch(() => setNumbers([]))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  async function handleDelete(id: string) {
    setNumbers((prev) => prev.filter((n) => n.id !== id));
    try {
      await deletePhoneNumber(id);
    } catch {
      reload();
    }
  }

  return (
    <>
      <TelephonyPageHeader title={t("telephony.phoneNumbers.title", "Phone Numbers")} />

      <ToolbarRow>
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {t(
            "telephony.phoneNumbers.hint",
            "Numbers that can receive inbound calls. Assign each one to an agent on the Agent Mapping tab."
          )}
        </p>
        <div className="ml-auto">
          <BlueButton onClick={() => setModalOpen(true)}>
            <Plus size={15} /> {t("telephony.phoneNumbers.addNumber", "Add Phone Number")}
          </BlueButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {!loading && numbers.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <PhoneCall className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t(
                "telephony.phoneNumbers.emptyState",
                "No phone numbers yet — add the number your telephony provider gave you to start receiving inbound calls."
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {numbers.map((number) => (
              <NumberCard key={number.id} number={number} onDelete={() => handleDelete(number.id)} />
            ))}
          </div>
        )}
      </ContentRegion>

      <AddPhoneNumberModal open={modalOpen} onClose={() => setModalOpen(false)} onCreated={reload} />
    </>
  );
}

function NumberCard({ number, onDelete }: { number: PhoneNumberRecord; onDelete: () => void }) {
  const t = useT();
  return (
    <GlassCard className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate font-display text-base font-bold text-ink dark:text-ink-dark">{number.number}</p>
        <button
          onClick={onDelete}
          className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
        >
          <Trash2 size={13} />
        </button>
      </div>

      {number.label && <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{number.label}</p>}

      <div className="flex items-center gap-2">
        {number.agentName ? (
          <span className="rounded-full bg-ink/5 px-2.5 py-1 text-xs text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
            → {number.agentName}
          </span>
        ) : (
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {t("telephony.phoneNumbers.noAgent", "No agent assigned")}
          </span>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3 dark:border-white/10">
        {!number.enabled ? (
          <StatusPill status="neutral">{t("telephony.phoneNumbers.disabled", "Disabled")}</StatusPill>
        ) : number.callType === "outbound" ? (
          <StatusPill status={number.agentName ? "success" : "warning"}>
            {number.agentName
              ? t("telephony.phoneNumbers.outboundOnly", "Outbound Caller ID")
              : t("telephony.phoneNumbers.outboundNoAgent", "No agent — inactive")}
          </StatusPill>
        ) : number.provisioned ? (
          <StatusPill status="success">{t("telephony.phoneNumbers.live", "Live")}</StatusPill>
        ) : (
          <StatusPill status="warning">{t("telephony.phoneNumbers.unassigned", "Not receiving calls")}</StatusPill>
        )}
        {number.callType === "both" && (
          <StatusPill status="neutral">{t("telephony.phoneNumbers.alsoOutbound", "+ Outbound Caller ID")}</StatusPill>
        )}
      </div>
    </GlassCard>
  );
}

function AddPhoneNumberModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const t = useT();
  const [number, setNumber] = useState("");
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNumber("");
      setLabel("");
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  async function handleSave() {
    if (!number.trim()) {
      setError(t("telephony.phoneNumbers.numberRequired", "Enter the real phone number, in E.164 format (e.g. +15551234567)."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createPhoneNumber({ number: number.trim(), label: label.trim() || null });
      onCreated();
      onClose();
    } catch {
      setError(t("telephony.phoneNumbers.saveError", "Couldn't add this number — it may already be in use."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px] dark:bg-black/60" onClick={onClose} />
      <div className="relative z-10 flex w-[440px] flex-col gap-4 rounded-2xl bg-white p-6 shadow-2xl dark:bg-[#161B2E]">
        <h3 className="font-display text-lg font-bold text-ink dark:text-ink-dark">
          {t("telephony.phoneNumbers.addNumber", "Add Phone Number")}
        </h3>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("telephony.phoneNumbers.number", "Phone Number")}
          </label>
          <input
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="+15551234567"
            className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "telephony.phoneNumbers.numberHint",
              "The real number from your telephony provider, already pointed at this account's SIP trunk."
            )}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("telephony.phoneNumbers.label", "Label (optional)")}
          </label>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("telephony.phoneNumbers.labelPlaceholder", "e.g. HIT Admissions Line")}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </div>

        {error && <p className="text-xs text-status-danger-text dark:text-status-danger">{error}</p>}

        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {t(
            "telephony.phoneNumbers.assignLaterHint",
            "This number won't receive calls until you assign it to an agent on the Agent Mapping tab."
          )}
        </p>

        <div className="mt-2 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 dark:text-ink-dark-muted dark:hover:bg-white/10"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-medium text-white hover:brightness-95 disabled:opacity-50"
          >
            {saving && <Loader2 size={13} className="animate-spin" />}
            {t("common.save", "Save")}
          </button>
        </div>
      </div>
    </div>
  );
}
