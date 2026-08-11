"use client";

import { useState } from "react";
import { PhoneCall, ShieldCheck, AlertTriangle } from "lucide-react";
import { Field, Select, TabPanel } from "./shared";
import { trunks } from "@/lib/calls-data";
import { cn } from "@/lib/utils";

export function CallTab() {
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("19:00");
  const [dndScrub, setDndScrub] = useState(true);
  const [trunk, setTrunk] = useState(trunks[0].label);

  const withinTraiHours = start >= "08:00" && end <= "21:00";

  return (
    <TabPanel>
      <div className="flex items-center gap-2 border-b border-accent-blue-200/50 pb-2 text-accent-blue-700 dark:border-accent-blue-500/20 dark:text-accent-blue-300">
        <PhoneCall size={15} />
        <h3 className="text-sm font-bold">Telephony & Compliance</h3>
      </div>

      <Field label="Calling Hours Window">
        <div className="flex items-center gap-2">
          <input
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <span className="text-ink-muted dark:text-ink-dark-muted">to</span>
          <input
            type="time"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </div>
        {!withinTraiHours && (
          <p className="mt-1 flex items-center gap-1 text-xs text-status-danger-text dark:text-status-danger">
            <AlertTriangle size={12} /> Outside TRAI-permitted window (8:00 AM–9:00 PM)
          </p>
        )}
      </Field>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
        <input
          type="checkbox"
          checked={dndScrub}
          onChange={(e) => setDndScrub(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded accent-accent-blue-500"
        />
        <div>
          <p className="text-sm font-medium text-ink dark:text-ink-dark">Require DND scrub before dialing</p>
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
            Same hard compliance gate used at the Campaign level — outbound calls to DND-flagged contacts are suppressed.
          </p>
        </div>
      </label>

      <Field label="SIP Trunk">
        <Select value={trunk} onChange={setTrunk} options={trunks.map((t) => t.label)} />
      </Field>

      <div
        className={cn(
          "flex items-start gap-2 rounded-xl px-4 py-3 text-sm",
          dndScrub && withinTraiHours
            ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
            : "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning"
        )}
      >
        {dndScrub && withinTraiHours ? (
          <ShieldCheck size={16} className="mt-0.5 shrink-0" />
        ) : (
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        )}
        <div>
          <p className="font-semibold">
            {dndScrub && withinTraiHours ? "Agent-level compliance gate passed" : "Compliance gate not yet satisfied"}
          </p>
        </div>
      </div>
    </TabPanel>
  );
}
