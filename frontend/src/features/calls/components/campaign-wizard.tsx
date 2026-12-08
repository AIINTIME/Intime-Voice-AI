"use client";

import { useEffect, useState } from "react";
import { Check, ChevronRight, AlertTriangle, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { listCountries, type CountryOption } from "@/features/calls/api/bulk-calls";
import {
  DAY_KEYS,
  createCampaign,
  getCampaignOptions,
  previewAudience,
  previewCsv,
  startCampaign,
  type AudiencePreview,
  type Campaign,
  type CampaignOptions,
  type CsvPreview,
} from "@/features/calls/api/campaigns";

const steps = ["Audience", "Agent & Pacing", "Compliance & Schedule", "Review"] as const;
type Step = (typeof steps)[number];

const stepKeys: Record<Step, string> = {
  "Audience": "calls.campaignWizard.steps.audience",
  "Agent & Pacing": "calls.campaignWizard.steps.agentPacing",
  "Compliance & Schedule": "calls.campaignWizard.steps.complianceSchedule",
  "Review": "calls.campaignWizard.steps.review",
};

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "America/Los_Angeles", "Australia/Sydney"];
const DAY_LABELS: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

const inputCls =
  "min-w-0 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted max-sm:min-h-11";

export function CampaignWizard({ onDone, onCancel }: { onDone: (campaign: Campaign, note: string | null) => void; onCancel: () => void }) {
  const t = useT();
  const [stepIdx, setStepIdx] = useState(0);
  const step: Step = steps[stepIdx];

  const [options, setOptions] = useState<CampaignOptions | null>(null);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [source, setSource] = useState<"contacts" | "csv">("contacts");
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [csvCountry, setCsvCountry] = useState("IN");
  const [csvFileName, setCsvFileName] = useState("");
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [client, setClient] = useState("");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [skipDnd, setSkipDnd] = useState(true);
  const [requireConsent, setRequireConsent] = useState(false);
  const [agentId, setAgentId] = useState("");
  const [maxConcurrency, setMaxConcurrency] = useState(1);
  const [windowDays, setWindowDays] = useState<string[]>(["mon", "tue", "wed", "thu", "fri", "sat"]);
  const [windowStart, setWindowStart] = useState("09:00");
  const [windowEnd, setWindowEnd] = useState("21:00");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [maxAttempts, setMaxAttempts] = useState(2);
  const [retryDelay, setRetryDelay] = useState(60);
  const [autoFollowUp, setAutoFollowUp] = useState(false);
  const [followUpDelayHours, setFollowUpDelayHours] = useState(24);
  const [maxFollowUps, setMaxFollowUps] = useState(2);
  const [startMode, setStartMode] = useState<"now" | "later">("now");
  const [startAtLocal, setStartAtLocal] = useState("");

  const [preview, setPreview] = useState<AudiencePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCampaignOptions(), listAgents({ pageSize: 100 }), listCountries()])
      .then(([opts, res, ctry]) => {
        if (cancelled) return;
        setOptions(opts);
        setAgents(res.agents);
        setCountries(ctry.countries);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(extractErrorDetail(e) ?? "Couldn't load campaign options.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Live "who would be dialed" count, re-asked (after a short pause) whenever the audience rules change.
  useEffect(() => {
    if (source !== "contacts") return;
    let cancelled = false;
    const id = window.setTimeout(() => {
      previewAudience({ client: client || null, audienceTags: tagFilter, skipDnd, requireConsent })
        .then((p) => {
          if (!cancelled) setPreview(p);
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [source, client, tagFilter, skipDnd, requireConsent]);

  const onCsvFile = async (file: File) => {
    setCsvBusy(true);
    setCsvError(null);
    setCsvPreview(null);
    setTagFilter([]);
    setCsvFileName(file.name);
    try {
      setCsvPreview(await previewCsv(file, csvCountry));
    } catch (e) {
      setCsvError(extractErrorDetail(e) ?? t("calls.campaignWizard.csvFailed", "Couldn't read that file."));
    } finally {
      setCsvBusy(false);
    }
  };

  const chooseSource = (next: "contacts" | "csv") => {
    setSource(next);
    setTagFilter([]);
    if (next === "csv") setRequireConsent(false); // CSV people have no consent record
  };

  // For a CSV campaign the "who will be called" number is worked out here, from the checked rows.
  const csvRowsInScope = (csvPreview?.rows ?? []).filter((r) => tagFilter.length === 0 || r.tags.some((tg) => tagFilter.includes(tg)));
  const csvDialable = csvRowsInScope.filter((r) => !(skipDnd && r.dnd)).length;
  const csvDndSkipped = csvRowsInScope.length - csvDialable;

  const earliest = options ? `${String(options.earliestHour).padStart(2, "0")}:00` : "09:00";
  const latest = options ? `${String(options.latestHour).padStart(2, "0")}:00` : "21:00";
  const maxCap = options?.maxConcurrency ?? 1;
  const hoursOk = windowStart >= earliest && windowEnd <= latest && windowStart < windowEnd;
  const dialable = source === "csv" ? csvDialable : (preview?.dialable ?? 0);
  const startAtValid = startMode === "now" || startAtLocal !== "";
  const gatePassed = hoursOk && dialable > 0 && windowDays.length > 0 && !!agentId && !!name.trim() && startAtValid;

  const gateReasons: string[] = [];
  if (!name.trim()) gateReasons.push(t("calls.campaignWizard.gateReasonName", "Give the campaign a name"));
  if (!agentId) gateReasons.push(t("calls.campaignWizard.gateReasonAgent", "Pick an agent"));
  if (!hoursOk) gateReasons.push(`${t("calls.campaignWizard.gateReasonHours", "Calling hours must be inside")} ${earliest}–${latest} (${t("calls.campaignWizard.contactLocalTime", "contacts' local time")})`);
  if (windowDays.length === 0) gateReasons.push(t("calls.campaignWizard.gateReasonDays", "Pick at least one calling day"));
  if (source === "csv" && !csvPreview) gateReasons.push(t("calls.campaignWizard.gateReasonNoCsv", "Upload a CSV file with the people to call"));
  else if (dialable === 0) gateReasons.push(t("calls.campaignWizard.gateReasonEmptyAudience", "No dialable contacts in this audience"));
  if (!startAtValid) gateReasons.push(t("calls.campaignWizard.gateReasonStart", "Choose when to start"));

  const agentName = agents.find((a) => a.id === agentId)?.name ?? "";

  const submit = async (launch: boolean) => {
    if (launch && startMode === "later" && new Date(startAtLocal).getTime() <= Date.now()) {
      setError(t("calls.campaignWizard.startInPast", "That start time has already passed — pick a time in the future, or choose 'Start right away'."));
      return;
    }
    setBusy(true);
    setError(null);
    let created: Campaign | null = null;
    try {
      created = await createCampaign({
        name: name.trim(),
        agentId,
        client: source === "csv" ? null : client || null,
        audienceSource: source,
        csvRows: source === "csv" ? (csvPreview?.rows ?? []) : undefined,
        csvCountry: source === "csv" ? csvCountry : undefined,
        audienceTags: tagFilter,
        skipDnd,
        requireConsent,
        windowDays,
        windowStart,
        windowEnd,
        timezone,
        maxConcurrency,
        maxAttempts,
        retryDelayMinutes: retryDelay,
        autoFollowUp,
        followUpDelayHours,
        maxFollowUps,
      });
      if (!launch) {
        onDone(created, null);
        return;
      }
      const started = await startCampaign(created.id, startMode === "later" ? new Date(startAtLocal).toISOString() : null);
      onDone(started, null);
    } catch (e) {
      const msg = extractErrorDetail(e) ?? t("calls.campaignWizard.launchFailed", "Couldn't launch the campaign.");
      if (created) {
        // It exists as a draft: don't make the person fill the wizard again.
        onDone(created, `${t("calls.campaignWizard.savedAsDraft", "Saved as a draft, but it couldn't start")}: ${msg}`);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="flex h-full flex-col">
      {/* Step indicator */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink/10 px-4 py-3 max-sm:flex-nowrap sm:px-6 sm:py-4">
        {steps.map((s, i) => (
          <div key={s} className="flex min-w-0 items-center gap-2">
            <div
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                i < stepIdx ? "bg-status-success text-white" : i === stepIdx ? "bg-gradient-accent text-white" : "bg-ink/10 text-ink-muted"
              )}
            >
              {i < stepIdx ? <Check size={13} /> : i + 1}
            </div>
            <span className={cn("text-sm font-medium max-sm:truncate", i === stepIdx ? "text-ink" : "text-ink-muted max-sm:hidden")}>{t(stepKeys[s], s)}</span>
            {i < steps.length - 1 && <ChevronRight size={14} className="text-ink-muted max-sm:hidden" />}
          </div>
        ))}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-6">
        {loadError && (
          <p role="alert" className="mb-4 w-full rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-sm text-status-danger-text">
            {loadError}
          </p>
        )}

        {step === "Audience" && (
          <div className="grid w-full grid-cols-1 items-start gap-x-8 gap-y-5 lg:grid-cols-2">
            <Field label={t("calls.campaignWizard.campaignName", "Campaign Name")}>
              <input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} placeholder={t("calls.campaignWizard.campaignNamePlaceholder", "e.g. Fall Admissions Push")} className={inputCls} />
            </Field>
            <Field label={t("calls.campaignWizard.audienceSource", "Who should be called?")}>
              <div className="flex flex-wrap gap-2">
                {([
                  ["contacts", t("calls.campaignWizard.sourceContacts", "People saved in Contacts")],
                  ["csv", t("calls.campaignWizard.sourceCsv", "Upload a CSV file")],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => chooseSource(key)}
                    className={cn("rounded-xl px-4 py-2 text-sm font-semibold transition-colors max-sm:min-h-10", source === key ? "bg-accent-blue-500 text-white" : "bg-ink/5 text-ink-muted hover:bg-ink/10")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Field>

            {source === "csv" && (
              <div className="flex flex-col gap-3 rounded-xl bg-base p-4 shadow-neu-pressed lg:col-span-2">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={csvCountry}
                    onChange={(e) => {
                      setCsvCountry(e.target.value);
                      setCsvPreview(null);
                      setCsvFileName("");
                    }}
                    className={cn(inputCls, "max-sm:w-full")}
                    aria-label={t("calls.campaignWizard.csvCountry", "Country of the phone numbers")}
                  >
                    {countries.map((ctry) => (
                      <option key={ctry.iso} value={ctry.iso}>
                        {ctry.name} ({ctry.dialCode})
                      </option>
                    ))}
                  </select>
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 max-sm:min-h-11">
                    <FileSpreadsheet size={15} /> {csvBusy ? t("calls.campaignWizard.csvReading", "Reading…") : csvFileName ? t("calls.campaignWizard.csvChange", "Choose another file") : t("calls.campaignWizard.csvChoose", "Choose CSV file")}
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      disabled={csvBusy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) onCsvFile(f);
                      }}
                    />
                  </label>
                  {csvFileName && <span className="max-w-full truncate text-sm text-ink-muted">{csvFileName}</span>}
                </div>
                <p className="text-xs text-ink-muted">
                  {t("calls.campaignWizard.csvColumns", "Columns: phone (required), name, email, tags (separate several tags with , or ;).")}{" "}
                  <strong>{t("calls.campaignWizard.csvNotSaved", "These people are kept only inside this campaign — they are NOT added to your Contacts page.")}</strong>
                </p>
                {csvError && (
                  <p role="alert" className="rounded-lg border border-[#ef4444]/25 bg-[#ef4444]/10 px-3 py-2 text-sm text-status-danger-text">
                    {csvError}
                  </p>
                )}
                {csvPreview && (
                  <div className="flex flex-col gap-2 text-sm text-ink">
                    <p>
                      {csvPreview.totalRows} {t("calls.campaignWizard.csvRowsRead", "rows read")} · <strong>{csvPreview.rows.length}</strong> {t("calls.campaignWizard.csvValid", "valid")}
                      {csvPreview.duplicates > 0 && ` · ${csvPreview.duplicates} ${t("calls.campaignWizard.csvDuplicates", "duplicate numbers dropped")}`}
                      {csvPreview.invalid.length > 0 && ` · ${csvPreview.invalid.length} ${t("calls.campaignWizard.csvInvalid", "invalid")}`}
                    </p>
                    {csvPreview.dndMatches > 0 && (
                      <p className="text-xs text-[#b45309]">
                        {csvPreview.dndMatches} {t("calls.campaignWizard.csvDndMatches", "number(s) match a contact marked Do-Not-Disturb and will not be called.")}
                      </p>
                    )}
                    {csvPreview.invalid.length > 0 && (
                      <details className="text-xs text-ink-muted">
                        <summary className="cursor-pointer font-semibold">{t("calls.campaignWizard.csvShowInvalid", "Show the invalid rows (they are skipped)")}</summary>
                        <ul className="mt-1 list-inside list-disc">
                          {csvPreview.invalid.slice(0, 20).map((r) => (
                            <li key={r.row}>
                              {t("calls.campaignWizard.csvRow", "Row")} {r.row}: {r.phone ?? "—"} — {r.error}
                            </li>
                          ))}
                          {csvPreview.invalid.length > 20 && <li>…{csvPreview.invalid.length - 20} {t("calls.campaignWizard.csvMore", "more")}</li>}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
              </div>
            )}

            {source === "contacts" && (options?.clients.length ?? 0) > 0 && (
              <Field label={t("calls.campaignWizard.client", "Client")}>
                <select value={client} onChange={(e) => setClient(e.target.value)} className={inputCls}>
                  <option value="">{t("calls.campaignWizard.allClients", "All clients")}</option>
                  {options?.clients.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field className="lg:col-span-2" label={t("calls.campaignWizard.filterAudienceByTag", "Filter Audience by Tag")}>
              <div className="flex flex-wrap gap-1.5">
                {(source === "csv" ? (csvPreview?.tags ?? []) : (options?.tags ?? [])).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter((p) => toggle(p, tag))}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors max-sm:min-h-10 max-sm:px-3.5",
                      tagFilter.includes(tag) ? "bg-accent-blue-500 text-white" : "bg-ink/5 text-ink-muted hover:bg-ink/10"
                    )}
                  >
                    {tag}
                  </button>
                ))}
                {source === "contacts" && options && options.tags.length === 0 && (
                  <span className="text-xs text-ink-muted">{t("calls.campaignWizard.noTags", "No tags on your contacts yet — all contacts will be included.")}</span>
                )}
              </div>
              <p className="text-xs text-ink-muted">{t("calls.campaignWizard.tagHint", "Contacts with ANY selected tag are included. None selected = everyone.")}</p>
            </Field>
            <Check2 checked={skipDnd} onChange={setSkipDnd} title={t("calls.campaignWizard.skipDnd", "Skip contacts marked Do-Not-Disturb")} hint={t("calls.campaignWizard.skipDndHint", "Uses the DND flag on each contact in Contacts. This is not a government NDNC registry check.")} />
            {source === "contacts" && <Check2
              checked={requireConsent}
              onChange={setRequireConsent}
              title={t("calls.campaignWizard.requireConsent", "Only call contacts with captured consent")}
              hint={t("calls.campaignWizard.requireConsentHint", "Contacts whose consent is still 'pending' are skipped.")}
            />}
            <div className="rounded-xl bg-accent-blue-50 px-4 py-3 text-sm font-medium lg:col-span-2 text-accent-blue-700">
              {source === "csv" ? (
                csvPreview ? (
                  <>
                    <strong>{csvDialable}</strong> {t("calls.campaignWizard.willBeCalled", "contacts will be called")} · {csvRowsInScope.length} {t("calls.campaignWizard.fromFile", "in the file")}
                    {csvDndSkipped > 0 && <span className="ml-1 font-normal text-ink-muted">({csvDndSkipped} DND {t("calls.campaignWizard.excluded", "excluded")})</span>}
                  </>
                ) : (
                  t("calls.campaignWizard.csvWaiting", "Upload a file to see how many people will be called.")
                )
              ) : preview ? (
                <>
                  <strong>{preview.dialable}</strong> {t("calls.campaignWizard.willBeCalled", "contacts will be called")} · {preview.matching} {t("calls.campaignWizard.match", "match")}
                  {preview.skipped.dnd + preview.skipped.noConsent + preview.skipped.noPhone + preview.duplicates > 0 && (
                    <span className="ml-1 font-normal text-ink-muted">
                      ({preview.skipped.dnd} DND, {preview.skipped.noConsent} {t("calls.campaignWizard.noConsent", "no consent")}, {preview.duplicates} {t("calls.campaignWizard.duplicates", "duplicates")}
                      {preview.skipped.noPhone > 0 ? `, ${preview.skipped.noPhone} ${t("calls.campaignWizard.noPhone", "no phone")}` : ""} {t("calls.campaignWizard.excluded", "excluded")})
                    </span>
                  )}
                </>
              ) : (
                t("calls.campaignWizard.countingAudience", "Counting contacts…")
              )}
            </div>
          </div>
        )}

        {step === "Agent & Pacing" && (
          <div className="grid w-full grid-cols-1 items-start gap-x-8 gap-y-5 lg:grid-cols-2">
            <Field label={t("calls.campaignWizard.agent", "Agent")}>
              <select value={agentId} onChange={(e) => setAgentId(e.target.value)} className={inputCls}>
                <option value="">{t("calls.campaignWizard.selectAgent", "Select an agent…")}</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-ink-muted">{t("calls.campaignWizard.agentHint", "The agent must have an outbound number under Telephony → Agent Mapping. Calls use the agent's currently published prompt.")}</p>
            </Field>
            <Field label={t("calls.campaignWizard.concurrency", "Calls at the same time")}>
              <input type="number" value={maxConcurrency} onChange={(e) => setMaxConcurrency(Math.max(1, Math.min(maxCap, Number(e.target.value) || 1)))} min={1} max={maxCap} className={cn(inputCls, "w-32")} />
              <p className="text-xs text-ink-muted">{`${t("calls.campaignWizard.concurrencyHint", "Up to")} ${maxCap} ${t("calls.campaignWizard.concurrencyHint2", "(your account's call limit, shared by all campaigns and other outbound calls).")}`}</p>
            </Field>
            <>
              <Field label={t("calls.campaignWizard.maxAttempts", "Attempts per contact")}>
                <input type="number" value={maxAttempts} onChange={(e) => setMaxAttempts(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} min={1} max={5} className={cn(inputCls, "w-28")} />
              </Field>
              <Field label={t("calls.campaignWizard.retryDelay", "Retry after (minutes)")}>
                <input type="number" value={retryDelay} onChange={(e) => setRetryDelay(Math.max(1, Math.min(1440, Number(e.target.value) || 1)))} min={1} max={1440} className={cn(inputCls, "w-28")} />
              </Field>
            </>
            <p className="text-xs text-ink-muted lg:col-span-2">{t("calls.campaignWizard.retryHint", "A contact is retried when the call isn't answered or fails to connect, until the attempts are used up.")}</p>
            <div className="lg:col-span-2">
              <Check2
                checked={autoFollowUp}
                onChange={setAutoFollowUp}
                title={t("calls.campaignWizard.autoFollowUp", "Call hot and warm leads again automatically")}
                hint={t("calls.campaignWizard.autoFollowUpHint", "Turning this on approves the follow-up calls. They use the same calling hours, do-not-disturb and consent checks as the campaign. Off by default.")}
              />
            </div>
            {autoFollowUp && (
              <>
                <Field label={t("calls.campaignWizard.followUpDelay", "Call again after (hours)")}>
                  <input type="number" value={followUpDelayHours} onChange={(e) => setFollowUpDelayHours(Math.max(1, Math.min(168, Number(e.target.value) || 1)))} min={1} max={168} className={cn(inputCls, "w-28")} />
                </Field>
                <Field label={t("calls.campaignWizard.maxFollowUps", "Follow-up calls per lead")}>
                  <input type="number" value={maxFollowUps} onChange={(e) => setMaxFollowUps(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} min={1} max={5} className={cn(inputCls, "w-28")} />
                </Field>
              </>
            )}
          </div>
        )}

        {step === "Compliance & Schedule" && (
          <div className="grid w-full grid-cols-1 items-start gap-x-8 gap-y-5 lg:grid-cols-2">
            <Field label={t("calls.campaignWizard.callingDays", "Calling days")}>
              <div className="flex flex-wrap gap-1.5">
                {DAY_KEYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setWindowDays((p) => toggle(p, d))}
                    className={cn("rounded-full px-3 py-1 text-xs font-semibold transition-colors max-sm:min-h-10 max-sm:px-4", windowDays.includes(d) ? "bg-accent-blue-500 text-white" : "bg-ink/5 text-ink-muted hover:bg-ink/10")}
                  >
                    {DAY_LABELS[d]}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={t("calls.campaignWizard.callingHours", "Calling Hours")}>
              <div className="flex items-center gap-2 max-sm:flex-wrap">
                <input type="time" value={windowStart} onChange={(e) => setWindowStart(e.target.value)} className={cn(inputCls, "max-sm:flex-1")} />
                <span className="text-ink-muted">{t("calls.campaignWizard.to", "to")}</span>
                <input type="time" value={windowEnd} onChange={(e) => setWindowEnd(e.target.value)} className={cn(inputCls, "max-sm:flex-1")} />
                <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={cn(inputCls, "max-sm:w-full")}>
                  {TIMEZONES.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
              {!hoursOk ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-status-danger-text">
                  <AlertTriangle size={12} /> {`${t("calls.campaignWizard.outsideWindow", "Calls are only allowed between")} ${earliest} ${t("calls.campaignWizard.and", "and")} ${latest}`}
                </p>
              ) : (
                <p className="mt-1 text-xs text-ink-muted">{`${t("calls.campaignWizard.enforcedHint", "Enforced by the server: nothing is dialed outside")} ${earliest}–${latest}.`}</p>
              )}
            </Field>
            <Field label={t("calls.campaignWizard.startLabel", "Start")}>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-ink max-sm:min-h-10">
                  <input type="radio" checked={startMode === "now"} onChange={() => setStartMode("now")} className="accent-accent-blue-500" /> {t("calls.campaignWizard.startNow", "Start right away")}
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-ink max-sm:min-h-10">
                  <input type="radio" checked={startMode === "later"} onChange={() => setStartMode("later")} className="accent-accent-blue-500" /> {t("calls.campaignWizard.startLater", "Schedule for later")}
                </label>
                {startMode === "later" && <input type="datetime-local" value={startAtLocal} onChange={(e) => setStartAtLocal(e.target.value)} className={cn(inputCls, "max-sm:w-full")} />}
              </div>
            </Field>

            <div
              className={cn(
                "flex items-start gap-2 rounded-xl px-4 py-3 text-sm lg:col-span-2",
                gatePassed ? "bg-status-success-bg text-status-success-text" : "bg-status-warning-bg text-status-warning-text"
              )}
            >
              {gatePassed ? <ShieldCheck size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
              <div>
                <p className="font-semibold">{gatePassed ? t("calls.campaignWizard.complianceGatePassed", "Ready to launch") : t("calls.campaignWizard.complianceGateNotSatisfied", "Not ready yet")}</p>
                {!gatePassed && (
                  <ul className="mt-1 list-inside list-disc">
                    {gateReasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {step === "Review" && (
          <div className="grid w-full grid-cols-1 gap-x-10 gap-y-1 lg:grid-cols-2">
            <ReviewRow label={t("calls.campaignWizard.campaignName", "Campaign Name")} value={name || t("calls.campaignWizard.untitled", "(untitled)")} />
            <ReviewRow label={t("calls.campaignWizard.audience", "Audience")} value={`${dialable} ${t("calls.campaignWizard.contactsSuffix", "contacts")}${source === "csv" ? ` · CSV: ${csvFileName}` : ""}${tagFilter.length ? ` · ${tagFilter.join(", ")}` : ""}${client ? ` · ${client}` : ""}`} />
            <ReviewRow label={t("calls.campaignWizard.agentReview", "Agent")} value={agentName || "—"} />
            <ReviewRow label={t("calls.campaignWizard.callingHoursReview", "Calling Hours")} value={`${windowStart} – ${windowEnd} (${timezone}) · ${windowDays.map((d) => DAY_LABELS[d]).join(" ")}`} />
            <ReviewRow label={t("calls.campaignWizard.concurrency", "Calls at the same time")} value={String(maxConcurrency)} />
            <ReviewRow label={t("calls.campaignWizard.retries", "Retries")} value={`${maxAttempts} ${t("calls.campaignWizard.attemptsWord", "attempts")}, ${retryDelay} min ${t("calls.campaignWizard.apart", "apart")}`} />
            <ReviewRow
              label={t("calls.campaignWizard.followUpReview", "Lead follow-up")}
              value={autoFollowUp ? `${t("calls.campaignWizard.followUpOn", "Automatic")}: ${followUpDelayHours} h, ${maxFollowUps}x` : t("calls.campaignWizard.followUpOff", "Off (a person decides)")}
            />
            <ReviewRow label={t("calls.campaignWizard.startLabel", "Start")} value={startMode === "now" ? t("calls.campaignWizard.startNow", "Start right away") : startAtLocal ? new Date(startAtLocal).toLocaleString() : "—"} />
            <ReviewRow label={t("calls.campaignWizard.complianceGate", "Compliance Gate")} value={gatePassed ? t("calls.campaignWizard.passed", "Passed") : t("calls.campaignWizard.notPassed", "Not passed")} />
            {error && (
              <p role="alert" className="rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-sm text-status-danger-text lg:col-span-2">
                {error}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Footer nav */}
      <div className="flex shrink-0 items-center justify-between border-t border-ink/10 px-4 py-3 max-sm:flex-wrap max-sm:gap-2 sm:px-6 sm:py-4">
        <ToolbarButton variant="secondary" onClick={stepIdx === 0 ? onCancel : () => setStepIdx((i) => i - 1)} disabled={busy}>
          {stepIdx === 0 ? t("common.cancel", "Cancel") : t("calls.campaignWizard.back", "Back")}
        </ToolbarButton>
        {stepIdx < steps.length - 1 ? (
          <ToolbarButton variant="primary" onClick={() => setStepIdx((i) => i + 1)}>
            {t("calls.campaignWizard.next", "Next")}
          </ToolbarButton>
        ) : (
          <div className="flex items-center gap-2 max-sm:flex-wrap max-sm:justify-end">
            <ToolbarButton variant="secondary" disabled={busy || !name.trim() || !agentId || !hoursOk || windowDays.length === 0} onClick={() => submit(false)}>
              {t("calls.campaignWizard.saveDraft", "Save as draft")}
            </ToolbarButton>
            <ToolbarButton variant="primary" disabled={!gatePassed || busy} title={!gatePassed ? gateReasons.join("; ") : undefined} onClick={() => submit(true)}>
              {busy ? t("calls.campaignWizard.launching", "Launching…") : startMode === "later" ? t("calls.campaignWizard.scheduleCampaign", "Schedule Campaign") : t("calls.campaignWizard.launchCampaign", "Launch Campaign")}
            </ToolbarButton>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</label>
      {children}
    </div>
  );
}

function Check2({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-base p-4 shadow-neu-pressed">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 rounded accent-accent-blue-500" />
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-xs text-ink-muted">{hint}</p>
      </div>
    </label>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-ink/10 py-2 text-sm">
      <span className="shrink-0 text-ink-muted">{label}</span>
      <span className="min-w-0 break-words text-right font-medium text-ink">{value}</span>
    </div>
  );
}
