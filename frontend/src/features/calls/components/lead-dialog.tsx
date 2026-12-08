"use client";

import { useCallback, useEffect, useState } from "react";
import { PhoneForwarded, Send, UserRound } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { GlassDialog, GlassSelect, extractErrorDetail, glassButtonCls, primaryButtonCls } from "@/features/telephony/components/telephony-ui";
import { listMembers, type TeamMember } from "@/features/settings/api/users";
import {
  LEAD_STAGES,
  addLeadNote,
  describeActivity,
  getLead,
  leadStageLabel,
  leadStageTone,
  requestFollowUpCall,
  temperatureLabel,
  temperatureTone,
  updateLead,
  type LeadDetail,
  type LeadPatch,
  type LeadTemperature,
} from "@/features/calls/api/leads";
import { fmtDateTime } from "@mock/calls/calls";
import { useAuth } from "@/lib/auth/auth-context";
import { isAdmin } from "@/lib/auth/roles";
import { useT } from "@/lib/i18n/language-provider";

/** An ISO time as the value of a <input type="datetime-local"> (the person's own time zone). */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function LeadDialog({ leadId, onClose, onChanged }: { leadId: string | null; onClose: () => void; onChanged: () => void }) {
  // Keyed by the lead, so opening another lead starts with clean state.
  if (!leadId) return null;
  return <LeadDialogBody key={leadId} leadId={leadId} onClose={onClose} onChanged={onChanged} />;
}

function LeadDialogBody({ leadId, onClose, onChanged }: { leadId: string; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const admin = isAdmin(user);
  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [note, setNote] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async (id: string) => {
    const d = await getLead(id);
    setDetail(d);
    setFollowUp(toLocalInput(d.lead.nextFollowUpAt));
    setLostReason(d.lead.lostReason ?? "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    getLead(leadId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setFollowUp(toLocalInput(d.lead.nextFollowUpAt));
        setLostReason(d.lead.lostReason ?? "");
      })
      .catch((e) => !cancelled && setMessage(extractErrorDetail(e) ?? "Couldn't load this lead."));
    if (admin) listMembers().then((m) => !cancelled && setMembers(m.filter((x) => x.isActive))).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [leadId, admin]);

  const lead = detail?.lead;

  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      await reload(leadId);
      onChanged();
      if (done) setMessage(done);
    } catch (e) {
      setMessage(extractErrorDetail(e) ?? t("calls.leads.actionFailed", "That didn't work."));
    } finally {
      setBusy(false);
    }
  };

  const patch = (p: LeadPatch, done?: string) => run(() => updateLead(leadId, p), done);

  return (
    <GlassDialog
      open
      onClose={onClose}
      icon={UserRound}
      width="max-w-[760px]"
      title={lead ? lead.name || lead.phone : t("common.loading", "Loading…")}
      subtitle={lead ? `${lead.phone}${lead.email ? ` · ${lead.email}` : ""}` : undefined}
    >
      {message && (
        <p role="alert" className="rounded-[12px] border border-accent-violet-500/25 bg-accent-violet-500/10 px-4 py-3 text-[13px] text-ink">
          {message}
        </p>
      )}
      {lead && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {lead.temperature && <StatusPill status={temperatureTone[lead.temperature]}>{temperatureLabel[lead.temperature]}</StatusPill>}
            <StatusPill status={leadStageTone[lead.stage]}>{leadStageLabel[lead.stage]}</StatusPill>
            {lead.temperatureSource === "manual" && <span className="text-[12px] text-ink-muted">{t("calls.leads.setByPerson", "Rating set by a person. The AI will not change it.")}</span>}
          </div>
          {lead.temperatureReason && <p className="text-[13px] text-ink-muted">{lead.temperatureReason}</p>}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t("calls.leads.stage", "Stage")}
              <GlassSelect
                ariaLabel={t("calls.leads.stage", "Stage")}
                value={lead.stage}
                onChange={(v) => v === "lost" ? setMessage(t("calls.leads.lostFirst", "Type a reason below, then press Mark as lost.")) : patch({ stage: v as LeadPatch["stage"] })}
                options={LEAD_STAGES.filter((s) => s !== "lost" || lead.stage === "lost").map((s) => ({ value: s, label: leadStageLabel[s] }))}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t("calls.leads.temperature", "Temperature")}
              <GlassSelect
                ariaLabel={t("calls.leads.temperature", "Temperature")}
                value={lead.temperature ?? "warm"}
                onChange={(v) => patch({ temperature: v as LeadTemperature })}
                options={(["hot", "warm", "cold"] as const).map((v) => ({ value: v, label: temperatureLabel[v] }))}
              />
            </label>
            <div className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t("calls.leads.owner", "Owner")}
              {admin ? (
                <GlassSelect
                  ariaLabel={t("calls.leads.owner", "Owner")}
                  value={lead.ownerUserId ?? ""}
                  onChange={(v) => patch({ ownerUserId: v || null })}
                  options={[{ value: "", label: t("calls.leads.unassigned", "No owner") }, ...members.map((m) => ({ value: m.id, label: m.name }))]}
                />
              ) : (
                <div className="flex items-center gap-2 normal-case tracking-normal">
                  <span className="text-[13.5px] font-medium text-ink">{lead.ownerName ?? t("calls.leads.unassigned", "No owner")}</span>
                  {lead.ownerUserId !== user?.id ? (
                    <button type="button" disabled={busy} className={glassButtonCls} onClick={() => patch({ ownerUserId: user?.id ?? null })}>
                      {t("calls.leads.takeIt", "Take this lead")}
                    </button>
                  ) : (
                    <button type="button" disabled={busy} className={glassButtonCls} onClick={() => patch({ ownerUserId: null })}>
                      {t("calls.leads.release", "Release")}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t("calls.leads.nextFollowUp", "Next follow-up")}
              <div className="flex items-center gap-2">
                <input
                  type="datetime-local"
                  value={followUp}
                  onChange={(e) => setFollowUp(e.target.value)}
                  disabled={lead.stage === "won" || lead.stage === "lost"}
                  className="h-11 flex-1 rounded-[14px] border border-white bg-white/80 px-3 text-[13.5px] normal-case tracking-normal text-ink outline-none focus:border-accent-violet-500"
                />
                <button type="button" disabled={busy || !followUp} className={glassButtonCls} onClick={() => patch({ nextFollowUpAt: new Date(followUp).toISOString() })}>
                  {t("common.save", "Save")}
                </button>
              </div>
              {lead.nextFollowUpAt && (
                <button type="button" className="self-start text-[12px] font-medium normal-case tracking-normal text-accent-violet-600 underline" onClick={() => patch({ nextFollowUpAt: null })}>
                  {t("calls.leads.clearDate", "Clear the date")}
                </button>
              )}
            </div>
          </div>

          {lead.stage !== "won" && lead.stage !== "lost" && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy} className={primaryButtonCls} onClick={() => patch({ stage: "won" })}>
                {t("calls.leads.markWon", "Mark as won")}
              </button>
              <input
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                placeholder={t("calls.leads.lostReason", "Why was it lost?")}
                maxLength={240}
                className="h-11 min-w-[200px] flex-1 rounded-[14px] border border-white bg-white/80 px-3.5 text-[13.5px] text-ink outline-none focus:border-accent-violet-500"
              />
              <button type="button" disabled={busy || !lostReason.trim()} className={glassButtonCls} onClick={() => patch({ stage: "lost", lostReason: lostReason.trim() })}>
                {t("calls.leads.markLost", "Mark as lost")}
              </button>
              <button
                type="button"
                disabled={busy}
                className={glassButtonCls}
                title={t("calls.leads.callAgainHint", "Adds this person to the campaign's queue. It calls inside the calling hours and skips numbers on the do-not-call list.")}
                onClick={() => run(async () => { const r = await requestFollowUpCall(leadId); setMessage(r.message); }, undefined)}
              >
                <PhoneForwarded size={15} /> {t("calls.leads.callAgain", "Call again")}
              </button>
            </div>
          )}
          {lead.followUpAttempts > 0 && (
            <p className="text-[12px] text-ink-muted">{`${lead.followUpAttempts} ${t("calls.leads.followUpsSoFar", "follow-up call round(s) so far")}`}</p>
          )}

          <section>
            <h3 className="mb-2 text-[14px] font-semibold text-ink">{t("calls.leads.notes", "Notes")}</h3>
            <div className="flex gap-2">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={2000}
                placeholder={t("calls.leads.notePlaceholder", "Write a note, for example what the person asked for")}
                className="h-11 flex-1 rounded-[14px] border border-white bg-white/80 px-3.5 text-[13.5px] text-ink outline-none focus:border-accent-violet-500"
              />
              <button type="button" disabled={busy || !note.trim()} className={primaryButtonCls} onClick={() => run(async () => { await addLeadNote(leadId, note.trim()); setNote(""); })}>
                <Send size={15} /> {t("calls.leads.addNote", "Add")}
              </button>
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-[14px] font-semibold text-ink">{t("calls.leads.timeline", "Timeline")}</h3>
            <ul className="space-y-2">
              {detail.activities.map((a) => (
                <li key={a.id} className="rounded-[12px] border border-ink/10 bg-white/60 px-3 py-2 text-[13px] text-ink">
                  <span className="block whitespace-pre-wrap">{describeActivity(a)}</span>
                  <span className="text-[11.5px] text-ink-muted">{`${a.kind === "note" ? `${a.actorName ?? "System"} · ` : ""}${fmtDateTime(a.createdAt)}`}</span>
                </li>
              ))}
              {!detail.activities.length && <li className="text-[13px] text-ink-muted">{t("calls.leads.noActivity", "Nothing yet.")}</li>}
            </ul>
          </section>

          {detail.calls.length > 0 && (
            <section>
              <h3 className="mb-2 text-[14px] font-semibold text-ink">{t("calls.leads.calls", "Rated calls")}</h3>
              <ul className="space-y-1 text-[13px]">
                {detail.calls.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 py-1.5">
                    <span>{fmtDateTime(c.startedAt)}</span>
                    <span className="text-ink-muted">{c.leadTemperature ? `${temperatureLabel[c.leadTemperature as LeadTemperature] ?? c.leadTemperature}${c.leadReason ? `: ${c.leadReason}` : ""}` : c.disposition}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </GlassDialog>
  );
}
