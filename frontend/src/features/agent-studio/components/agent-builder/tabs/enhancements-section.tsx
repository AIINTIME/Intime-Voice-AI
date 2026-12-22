"use client";

import { Sparkles } from "lucide-react";
import { NumberField, SectionHeading, Toggle } from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/features/agent-studio/api/agents";

/** Enhancements: the human-like call behaviours and the Knowledge Base guard. It sits at the bottom of the Advanced Settings tab and uses the
 *  same SectionHeading, Toggle and NumberField as the sections above it. Every option is saved on the agent and read at the start of each call. */
export function EnhancementsSection({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();

  return (
    <section className="flex min-w-0 flex-col gap-5">
      <SectionHeading
        icon={Sparkles}
        hint={t(
          "agentStudio.builder.tabs.enhancements.description",
          "Human-like call behaviour and Knowledge Base guard. Each option applies to this agent only."
        )}
      >
        {t("agentStudio.builder.tabs.enhancements.title", "Enhancements")}
      </SectionHeading>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Toggle
          label={t("agentStudio.builder.tabs.enhancements.pauseResume", "Pause and resume")}
          checked={agent.pauseResumeEnabled}
          onChange={(v) => onChange({ pauseResumeEnabled: v })}
          description={t(
            "agentStudio.builder.tabs.enhancements.pauseResumeHint",
            "When the caller says \"wait\" or \"one minute\", the agent answers with one short line and goes quiet. \"Go ahead\" makes it continue. To stop the agent on a one-word \"wait\", set Min Words to 1 above."
          )}
        />
        <Toggle
          label={t("agentStudio.builder.tabs.enhancements.acks", "Acknowledgements while the caller talks")}
          checked={agent.acksEnabled}
          onChange={(v) => onChange({ acksEnabled: v })}
          description={t(
            "agentStudio.builder.tabs.enhancements.acksHint",
            "Plays a short \"hmm\" or \"okay\" after a long caller turn, before the answer. Needs the audio cache to be on for the platform."
          )}
        />
        <Toggle
          label={t("agentStudio.builder.tabs.enhancements.recovery", "Recover after interruption")}
          checked={agent.interruptionRecoveryEnabled}
          onChange={(v) => onChange({ interruptionRecoveryEnabled: v })}
          description={t(
            "agentStudio.builder.tabs.enhancements.recoveryHint",
            "After the caller talks over the agent, the agent answers the caller first and then offers to continue where it stopped."
          )}
        />
        <Toggle
          label={t("agentStudio.builder.tabs.enhancements.echoCancellation", "Echo Cancellation")}
          checked={agent.echoCancellation}
          onChange={(v) => onChange({ echoCancellation: v })}
          description={t(
            "agentStudio.builder.tabs.enhancements.echoCancellationHint",
            "Applies to browser test calls only. Phone calls are not affected."
          )}
        />
      </div>

      <div className="flex flex-col gap-3">
        <NumberField
          label={t("agentStudio.builder.tabs.enhancements.kbMinScore", "Minimum knowledge base match score")}
          value={agent.kbMinScore}
          onChange={(v) => onChange({ kbMinScore: v })}
          min={0}
          max={10}
          step={0.05}
          hint={t(
            "agentStudio.builder.tabs.enhancements.kbMinScoreHint",
            "0 = off. Knowledge base passages that score below this are ignored. Applies only when the agent has a knowledge base attached. Check the scores in the call log before choosing a value."
          )}
        />
        <Toggle
          label={t("agentStudio.builder.tabs.enhancements.kbNoMatch", "If nothing matches, do not guess")}
          checked={agent.kbNoMatchRuleEnabled}
          onChange={(v) => onChange({ kbNoMatchRuleEnabled: v })}
          description={t(
            "agentStudio.builder.tabs.enhancements.kbNoMatchHint",
            "When the knowledge base returns nothing usable, the agent says it does not have that detail and offers a person or a message. Applies only when the agent has a knowledge base attached."
          )}
        />
      </div>
    </section>
  );
}
