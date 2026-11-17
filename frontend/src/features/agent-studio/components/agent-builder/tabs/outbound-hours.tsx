"use client";

import { Clock, Globe } from "lucide-react";
import { Expandable, Field, LabeledSelect, SectionHeading, Toggle } from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, OutboundHoursEntry } from "@/features/agent-studio/api/agents";

const DAYS: { key: OutboundHoursEntry["day"]; label: string }[] = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

const TIMEZONES = [
  { value: "Asia/Kolkata", label: "India (IST)" },
  { value: "Asia/Dubai", label: "UAE (GST)" },
  { value: "Europe/London", label: "United Kingdom (GMT/BST)" },
  { value: "America/New_York", label: "US Eastern (ET)" },
  { value: "America/Chicago", label: "US Central (CT)" },
  { value: "America/Los_Angeles", label: "US Pacific (PT)" },
  { value: "Asia/Singapore", label: "Singapore (SGT)" },
  { value: "Australia/Sydney", label: "Australia Eastern (AET)" },
  { value: "UTC", label: "UTC" },
];

/** Weekdays 9–8, weekends 9–6 — the shape the reference ships with, and a sane starting point
 *  for an outbound desk. Only used the first time the toggle is switched on. */
function defaultHours(): OutboundHoursEntry[] {
  return DAYS.map(({ key }) => ({
    day: key,
    enabled: true,
    start: "09:00",
    end: key === "sat" || key === "sun" ? "18:00" : "20:00",
  }));
}

export function OutboundHoursSection({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const hours = agent.outboundHours?.length ? agent.outboundHours : defaultHours();

  function updateDay(day: OutboundHoursEntry["day"], patch: Partial<OutboundHoursEntry>) {
    onChange({ outboundHours: hours.map((h) => (h.day === day ? { ...h, ...patch } : h)) });
  }

  function toggleRestriction(enabled: boolean) {
    // Seed the seven rows on first enable so the user isn't handed an empty schedule that
    // silently means "no restriction" on the backend.
    onChange({
      restrictOutboundWindow: enabled,
      outboundHours: enabled && !agent.outboundHours?.length ? defaultHours() : agent.outboundHours,
    });
  }

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-5">
        <SectionHeading icon={Clock}>
          {t("agentStudio.builder.tabs.outboundHours.sectionTitle", "Outbound Working Hours")}
        </SectionHeading>
        <Toggle
          label={t("agentStudio.builder.tabs.outboundHours.restrict", "Restrict Outbound Window")}
          checked={agent.restrictOutboundWindow}
          onChange={toggleRestriction}
          description={t(
            "agentStudio.builder.tabs.outboundHours.restrictHint",
            "When enabled, the scheduler will only place outbound calls from this agent during the configured hours. Default is always on (24/7)."
          )}
        />
      </div>

      {/* The schedule glides open when the restriction is switched on. Its spacing sits inside, so a closed schedule takes no room. */}
      <Expandable open={agent.restrictOutboundWindow}>
        <div className="pt-5">
          <div className="cols-2 gap-x-8 gap-y-5 rounded-2xl border border-white bg-white/60 p-4 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
            <div className="flex min-w-0 flex-col gap-4">
              <Field
                label={
                  <span className="flex items-center gap-1.5">
                    <Globe size={12} /> {t("agentStudio.builder.tabs.outboundHours.timezone", "Timezone")}
                  </span>
                }
                hint={t("agentStudio.builder.tabs.outboundHours.timezoneHint", "Times below are interpreted in this timezone.")}
              >
                <LabeledSelect
                  value={agent.outboundTimezone}
                  onChange={(v) => onChange({ outboundTimezone: v })}
                  options={TIMEZONES}
                />
              </Field>
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                {t(
                  "agentStudio.builder.tabs.outboundHours.crossMidnight",
                  "Cross-midnight windows (e.g. 22:00 – 02:00) are not supported — split into two entries across consecutive days if needed."
                )}
              </p>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
                {t("agentStudio.builder.tabs.outboundHours.openHours", "Open Hours Per Day")}
              </p>
              {DAYS.map(({ key, label }) => {
                const entry = hours.find((h) => h.day === key) ?? { day: key, enabled: false, start: "09:00", end: "18:00" };
                return (
                  <div key={key} className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2">
                    <label className="flex w-32 cursor-pointer items-center gap-2 text-sm text-ink dark:text-ink-dark">
                      <input
                        type="checkbox"
                        checked={entry.enabled}
                        onChange={(e) => updateDay(key, { enabled: e.target.checked })}
                        className="h-4 w-4 rounded accent-accent-violet-500"
                      />
                      {label}
                    </label>
                    <input
                      type="time"
                      value={entry.start}
                      disabled={!entry.enabled}
                      onChange={(e) => updateDay(key, { start: e.target.value })}
                      className="px-3 py-1.5 font-mono text-xs text-ink outline-none disabled:opacity-40 dark:text-ink-dark rounded-[10px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                    />
                    <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
                      {t("agentStudio.builder.tabs.outboundHours.to", "to")}
                    </span>
                    <input
                      type="time"
                      value={entry.end}
                      disabled={!entry.enabled}
                      onChange={(e) => updateDay(key, { end: e.target.value })}
                      className="px-3 py-1.5 font-mono text-xs text-ink outline-none disabled:opacity-40 dark:text-ink-dark rounded-[10px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Expandable>
    </div>
  );
}
