import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Languages,
  ShieldCheck,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

interface ComparisonRow {
  icon: LucideIcon;
  challenge: string;
  manual: string;
  voiceAi: string;
}

const ROWS: ComparisonRow[] = [
  {
    icon: ShieldCheck,
    challenge: "Quality & Compliance Consistency",
    manual:
      "Agents drift from script; mandatory disclosures/guidelines missed; breaches go untracked (82 breaches across 10 breach types found in HIT's legacy process)",
    voiceAi:
      "Every call follows the compiled agent prompt + evaluator guidelines; breaches are auto-detected per call with severity tagging (critical/major/minor)",
  },
  {
    icon: FlaskConical,
    challenge: "Change Management / Testing",
    manual:
      "Script or process changes pushed live with no testing; regressions discovered only after damage is done (outbound agent hit prompt v110 with zero regression testing)",
    voiceAi:
      "Regression suite blocks publishing a new agent version if success rate drops against baseline — no blind iteration",
  },
  {
    icon: TrendingUp,
    challenge: "Cost & Scalability",
    manual:
      "Cost scales linearly with headcount; hiring/training lag during seasonal spikes (admissions inbound surges 4–6×); per-minute BPO rates (₹18–30+/min for outcome/enterprise models)",
    voiceAi:
      "Elastic capacity, no hiring cycle; cost/min fixed and visible per agent (telephony + STT + LLM + TTS breakdown)",
  },
  {
    icon: Languages,
    challenge: "Language & Code-Mixing Coverage",
    manual:
      "Agents typically fluent in 1–2 languages; inconsistent handling of regional dialects or mid-call language switches",
    voiceAi:
      "Per-language voice/STT binding with auto-detect mid-conversation language switching, preserving context and voice match",
  },
];

export function ComparativeStudy() {
  return (
    <section className="relative flex h-[90vh] w-full flex-col justify-center overflow-hidden py-8">
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern-faint bg-grid-lg [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)] dark:bg-grid-pattern-faint-dark" />

      <div className="relative mx-auto flex h-full w-full max-w-6xl flex-col items-center gap-5 px-6">
        <div className="flex shrink-0 flex-col items-center gap-1.5 rounded-[2rem] px-8 py-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-sm dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Comparative Study
          </p>
          <h2 className="font-display text-2xl font-semibold text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-3xl dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Manual &amp; BPO Methods vs. Voice AI
          </h2>
        </div>

        <div className="w-full overflow-x-auto rounded-[2rem] border border-white/40 bg-white/55 shadow-glass backdrop-blur-md dark:border-white/10 dark:bg-base-dark/45 dark:shadow-glass-dark">
          <table className="w-full min-w-[880px] border-collapse text-left">
            <thead>
              <tr className="bg-gradient-settings">
                <th className="w-1/4 border border-black/10 px-6 py-3 text-xs font-semibold uppercase tracking-wide text-white sm:text-sm dark:border-white/10">
                  Challenge Area
                </th>
                <th className="w-[38%] border border-black/10 px-6 py-3 text-xs font-semibold uppercase tracking-wide text-white sm:text-sm dark:border-white/10">
                  Manual / BPO Methods
                </th>
                <th className="w-[38%] border border-black/10 px-6 py-3 text-xs font-semibold uppercase tracking-wide text-white sm:text-sm dark:border-white/10">
                  Voice AI (VoiceOps)
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.challenge} className="bg-white/20 backdrop-blur-sm transition-colors hover:bg-white/40 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]">
                  <td className="border border-black/10 px-6 py-3 align-top dark:border-white/10">
                    <div className="flex items-start gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-deepblue-500/10 dark:bg-accent-deepblue-400/15">
                        <row.icon className="h-3.5 w-3.5 text-accent-deepblue-700 dark:text-accent-deepblue-300" />
                      </span>
                      <span className="pt-0.5 text-xs font-semibold text-ink sm:text-sm dark:text-ink-dark">
                        {row.challenge}
                      </span>
                    </div>
                  </td>
                  <td className="border border-black/10 px-6 py-3 align-top dark:border-white/10">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-amber-600" />
                      <span className="text-xs leading-snug text-ink sm:text-sm dark:text-ink-dark">
                        {row.manual}
                      </span>
                    </div>
                  </td>
                  <td className="border border-black/10 px-6 py-3 align-top dark:border-white/10">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-teal-600" />
                      <span className="text-xs leading-snug text-ink sm:text-sm dark:text-ink-dark">
                        {row.voiceAi}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
