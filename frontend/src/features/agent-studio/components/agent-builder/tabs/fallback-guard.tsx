"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";

type Slot = "primary" | "fallback";
export type FallbackConflict = { id: string; slot: Slot };

/**
 * Primary and fallback must never be the same provider — a fallback identical to the primary
 * would just retry whatever already failed. Shared by the LLM, STT and TTS tabs.
 *
 * `guard` wraps a setter so it refuses a duplicate pick instead of applying it; the controlled
 * <select> then snaps back to its previous value on the re-render triggered by setConflict.
 */
export function useFallbackGuard(options: { id: string; label: string }[]) {
  const [conflict, setConflict] = useState<FallbackConflict | null>(null);

  function guard(other: string | null, slot: Slot, apply: (value: string) => void) {
    return (value: string) => {
      if (value && value === other) {
        setConflict({ id: value, slot });
        return;
      }
      apply(value);
    };
  }

  return {
    conflict,
    guard,
    dismiss: () => setConflict(null),
    labelFor: (id: string) => options.find((o) => o.id === id)?.label ?? id,
    /** True when primary already equals fallback — only reachable for agents saved before this rule. */
    duplicated: (primary: string | null, fallback: string | null) => Boolean(primary) && primary === fallback,
  };
}

/** Inline warning for an agent that was already saved with a duplicated fallback. */
export function DuplicateFallbackWarning({ message }: { message: string }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-status-danger-text dark:text-status-danger">
      <AlertTriangle size={13} className="shrink-0" />
      {message}
    </p>
  );
}

/**
 * The "that's already taken" explainer. `title` and `body` are passed in already translated so
 * each tab keeps its own i18n keys and its own noun (model / provider / voice) — the t() helper
 * here has no interpolation.
 */
export function FallbackConflictDialog({
  conflict,
  onClose,
  label,
  title,
  body,
}: {
  conflict: FallbackConflict | null;
  onClose: () => void;
  label: string;
  title: string;
  body: string;
}) {
  const t = useT();

  return (
    <Modal
      open={conflict !== null}
      onClose={onClose}
      width="max-w-md"
      title={title}
      footer={<BlueButton onClick={onClose}>{t("agentStudio.builder.fallbackGuard.confirm", "Got it")}</BlueButton>}
    >
      <div className="flex gap-3">
        <AlertTriangle size={20} className="mt-0.5 shrink-0 text-status-warning" />
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
          <strong className="font-semibold text-ink dark:text-ink-dark">{label}</strong> {body}
        </p>
      </div>
    </Modal>
  );
}
