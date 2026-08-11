"use client";

import { useState } from "react";
import { ShieldCheck, ShieldX, Trash2, PhoneIncoming, PhoneOutgoing } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { StatusPill } from "@/components/ui/status-pill";
import { ToolbarButton } from "@/components/calls/form-controls";
import { calls, dispositionStatus, fmtDuration, fmtDate, type contacts } from "@/lib/calls-data";

type Contact = (typeof contacts)[number];

export function ContactDetailDrawer({
  contact,
  onClose,
}: {
  contact: Contact | null;
  onClose: () => void;
}) {
  const [confirmingErasure, setConfirmingErasure] = useState(false);

  if (!contact) return null;

  const history = calls.filter((c) => c.contactId === contact.id).slice(0, 8);

  return (
    <Drawer open={!!contact} onClose={onClose} title={contact.name} subtitle={contact.phone}>
      <div className="flex flex-col gap-6 p-6">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">Source</p>
            <p className="font-medium text-ink dark:text-ink-dark">{contact.source}</p>
          </div>
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">Client</p>
            <p className="font-medium text-ink dark:text-ink-dark">{contact.client}</p>
          </div>
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">DND Status</p>
            <StatusPill status={contact.dndStatus === "clear" ? "success" : "danger"}>
              {contact.dndStatus === "clear" ? "Clear" : "Flagged"}
            </StatusPill>
          </div>
          <div>
            <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">Tags</p>
            <div className="flex flex-wrap gap-1">
              {contact.tags.map((t) => (
                <span key={t} className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* DPDP consent record */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            DPDP Consent Record
          </h3>
          <div className="flex items-center justify-between rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
            <div className="flex items-center gap-2">
              {contact.consentStatus === "captured" ? (
                <ShieldCheck size={18} className="text-status-success" />
              ) : (
                <ShieldX size={18} className="text-status-warning" />
              )}
              <div>
                <p className="text-sm font-medium text-ink dark:text-ink-dark">
                  {contact.consentStatus === "captured" ? "Consent Captured" : "Consent Pending"}
                </p>
                {contact.consentCapturedAt && (
                  <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                    {fmtDate(contact.consentCapturedAt)}
                  </p>
                )}
              </div>
            </div>
            <ToolbarButton variant="danger" onClick={() => setConfirmingErasure(true)}>
              <Trash2 size={13} /> Request Erasure
            </ToolbarButton>
          </div>

          {confirmingErasure && (
            <div className="mt-2 flex flex-col gap-2 rounded-xl bg-status-danger-bg p-4 text-sm dark:bg-status-danger/10">
              <p className="text-status-danger-text dark:text-status-danger">
                This submits a DPDP erasure request. All recordings, transcripts, and call history for {contact.name} will be permanently deleted per retention policy. This cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <ToolbarButton variant="secondary" onClick={() => setConfirmingErasure(false)}>
                  Cancel
                </ToolbarButton>
                <ToolbarButton variant="danger" onClick={() => setConfirmingErasure(false)}>
                  Confirm Erasure
                </ToolbarButton>
              </div>
            </div>
          )}
        </div>

        {/* Call history timeline */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            Call History
          </h3>
          {history.length === 0 ? (
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">No calls on record.</p>
          ) : (
            <div className="flex flex-col divide-y divide-ink/5 rounded-xl bg-base shadow-neu-pressed dark:divide-white/5 dark:bg-base-dark dark:shadow-neu-pressed-dark">
              {history.map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  {c.direction === "inbound" ? (
                    <PhoneIncoming size={13} className="shrink-0 text-status-success" />
                  ) : (
                    <PhoneOutgoing size={13} className="shrink-0 text-accent-blue-500" />
                  )}
                  <span className="flex-1 text-ink-muted dark:text-ink-dark-muted">
                    {fmtDate(c.timestamp)} · {fmtDuration(c.durationSec)}
                  </span>
                  <StatusPill status={dispositionStatus[c.disposition]}>{c.disposition}</StatusPill>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
}
