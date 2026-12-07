"use client";

import { useEffect, useState } from "react";
import { ClipboardCheck, Plus, Trash2 } from "lucide-react";
import { EvaluationsPageHeader, ToolbarRow, ContentRegion } from "@/features/evaluations/components/evaluations-shell";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { Field, RepeatableList, TextAreaField } from "@/features/agent-studio/components/agent-builder/tabs/shared";
import { GlassCard } from "@/components/ui/glass-card";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/lib/i18n/language-provider";
import {
  listEvaluators,
  createEvaluator,
  updateEvaluator,
  deleteEvaluator,
  type EvaluatorRecord,
  type EvaluationCriterion,
} from "@/features/evaluations/api/evaluators";
import { PageLoader } from "@/components/ui/loader";
import { EditOnly, ReadOnlyScope } from "@/lib/auth/use-access";

function newCriterion(): EvaluationCriterion {
  return { id: "", name: "", description: "" };
}

export default function EvaluatorsPage() {
  const t = useT();
  const [evaluators, setEvaluators] = useState<EvaluatorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EvaluatorRecord | "new" | null>(null);
  const [name, setName] = useState("");
  const [criteria, setCriteria] = useState<EvaluationCriterion[]>([]);
  const [saving, setSaving] = useState(false);

  function refresh() {
    setLoading(true);
    listEvaluators().then((res) => setEvaluators(res.evaluators)).catch(() => setEvaluators([])).finally(() => setLoading(false));
  }

  useEffect(refresh, []);

  function openNew() {
    setName("");
    setCriteria([]);
    setEditing("new");
  }

  function openEdit(evaluator: EvaluatorRecord) {
    setName(evaluator.name);
    setCriteria(evaluator.criteria);
    setEditing(evaluator);
  }

  async function handleSave() {
    setSaving(true);
    try {
      if (editing === "new") {
        await createEvaluator({ name: name.trim(), criteria });
      } else if (editing) {
        await updateEvaluator(editing.id, { name: name.trim(), criteria });
      }
      setEditing(null);
      refresh();
    } catch {
      // Keep the drawer open with the user's edits intact so they can retry.
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(id: string) {
    setEvaluators((prev) => prev.filter((e) => e.id !== id));
    deleteEvaluator(id).catch(() => refresh());
  }

  const canSave = name.trim().length > 0 && criteria.every((c) => c.name.trim().length > 0);

  return (
    <>
      <EvaluationsPageHeader
        title={t("evaluations.evaluators.title", "Evaluators")}
        subtitle={t("evaluations.evaluators.subtitle", "Quality rubrics graded automatically against real calls")}
      />

      <ToolbarRow>
        <EditOnly sub="evaluations.evaluators">
          <div className="ml-auto">
            <BlueButton onClick={openNew}>
              <Plus size={15} /> {t("evaluations.evaluators.new", "New Evaluator")}
            </BlueButton>
          </div>
        </EditOnly>
      </ToolbarRow>

      <ContentRegion className="p-4 sm:p-6">
        {loading ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : evaluators.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <ClipboardCheck className="text-ink-muted" size={28} />
            <p className="text-sm text-ink-muted">
              {t("evaluations.evaluators.emptyState", "No evaluators yet — create one and attach it to an agent's Advanced Analytics tab.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {evaluators.map((e) => (
              <GlassCard key={e.id} className="flex cursor-pointer flex-col gap-3 p-5" onClick={() => openEdit(e)}>
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate font-display text-base font-bold text-ink">{e.name}</p>
                  <EditOnly sub="evaluations.evaluators">
                    <button
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleDelete(e.id);
                      }}
                      className="flex shrink-0 items-center justify-center rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text max-sm:-m-2 max-sm:h-11 max-sm:w-11"
                    >
                      <Trash2 size={13} />
                    </button>
                  </EditOnly>
                </div>
                <p className="text-sm text-ink-muted">
                  {e.criteria.length} {t("evaluations.evaluators.criteria", "criteria")}
                </p>
                <ul className="flex flex-col gap-1 text-xs text-ink-muted">
                  {e.criteria.slice(0, 3).map((c) => (
                    <li key={c.id} className="truncate">• {c.name}</li>
                  ))}
                </ul>
              </GlassCard>
            ))}
          </div>
        )}
      </ContentRegion>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === "new" ? t("evaluations.evaluators.new", "New Evaluator") : (editing?.name ?? "")}
        subtitle={t("evaluations.evaluators.drawerSubtitle", "Each criterion is graded pass/fail against the real call transcript.")}
        width="max-w-2xl"
        footer={
          <>
            <button
              onClick={() => setEditing(null)}
              className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink max-sm:py-2.5"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <EditOnly sub="evaluations.evaluators">
              <BlueButton disabled={!canSave || saving} onClick={handleSave}>
                {saving ? t("common.saving", "Saving...") : t("common.save", "Save")}
              </BlueButton>
            </EditOnly>
          </>
        }
      >
        <ReadOnlyScope sub="evaluations.evaluators">
        <div className="flex flex-col gap-5">
          <Field label={t("evaluations.evaluators.name", "Evaluator Name")}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Admissions Call Quality"
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none"
              autoFocus
            />
          </Field>

          <RepeatableList<EvaluationCriterion>
            items={criteria}
            onChange={setCriteria}
            makeNew={newCriterion}
            addLabel={t("evaluations.evaluators.addCriterion", "Add Criterion")}
            emptyIcon={ClipboardCheck}
            emptyTitle={t("evaluations.evaluators.noCriteria", "No criteria yet")}
            emptyBody={t("evaluations.evaluators.noCriteriaBody", "Add a question the AI judge should check on every graded call.")}
            itemTitle={(c, i) => c.name || `${t("evaluations.evaluators.criterion", "Criterion")} ${i + 1}`}
            renderItem={(c, update) => (
              <>
                <Field label={t("evaluations.evaluators.criterionName", "Name")}>
                  <input
                    value={c.name}
                    onChange={(e) => update({ name: e.target.value })}
                    placeholder="Confirmed caller's name"
                    className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none"
                  />
                </Field>
                <TextAreaField
                  label={t("evaluations.evaluators.criterionDescription", "What should the judge check?")}
                  value={c.description}
                  onChange={(v) => update({ description: v })}
                  rows={2}
                  placeholder="Did the agent ask for and confirm the caller's name at the start of the call?"
                />
              </>
            )}
          />
        </div>
        </ReadOnlyScope>
      </Modal>
    </>
  );
}
