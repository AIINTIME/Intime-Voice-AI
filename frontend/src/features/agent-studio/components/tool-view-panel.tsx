"use client";

import { RecycleBinIcon } from "@/components/ui/recycle-bin-icon";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Check, Clock, Copy, Link2, Loader2, Pencil, RotateCcw, Save, Wrench } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import { ItemGate, VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { ACTION_CAP, TOOLS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { testTool, updateTool, type ToolInput, type ToolParameter, type ToolRecord } from "@/features/agent-studio/api/tools";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { ToolFormFields, sampleArgument } from "@/features/agent-studio/components/tool-form-fields";

const OPEN_MS = 520;
const CLOSE_MS = 380;
const RADIUS = 22; // px: matches the card and the panel, so the corners stay round while the shape grows

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** clip-path that shows only the clicked card's box, measured inside the panel. */
function cardClip(from: DOMRect, panel: DOMRect) {
  const top = Math.max(0, from.top - panel.top);
  const right = Math.max(0, panel.right - from.right);
  const bottom = Math.max(0, panel.bottom - from.bottom);
  const left = Math.max(0, from.left - panel.left);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${RADIUS}px)`;
}
const FULL_CLIP = `inset(0px 0px 0px 0px round ${RADIUS}px)`;

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The header and body fade up one after the other while the shape grows (or fade out together while it shrinks). */
function revealContent(panel: HTMLElement, dir: "in" | "out"): Animation[] {
  return Array.from(panel.querySelectorAll<HTMLElement>("[data-reveal]")).map((el, i) =>
    dir === "in"
      ? el.animate(
          [
            { opacity: 0, transform: "translateY(14px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 380, delay: 140 + i * 70, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }
        )
      : el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-in", fill: "forwards" })
  );
}

/**
 * Read-only view of one tool, shown inside the page's content area (it covers the toolbar and the card grid, not the
 * whole screen). It grows out of the clicked card (the card's box widens to fill the area) and shrinks back into it when closed.
 * Put it inside a `relative overflow-hidden` wrapper. `getOrigin` gives the card's current box (the page may have
 * scrolled); `fallbackRect` is used if the card is gone. `onClose` runs once the closing animation ends.
 * Edit opens the tool's fields inside this same panel (no drawer): the view slides out and the form slides in.
 */
export function ToolViewPanel({
  tool,
  deleted,
  startInEdit = false,
  getOrigin,
  fallbackRect,
  onSaved,
  onDelete,
  onCloseStart,
  onClose,
}: {
  tool: ToolRecord;
  deleted: boolean;
  /** Open with the edit form showing (used when Edit is chosen from the card's menu). */
  startInEdit?: boolean;
  getOrigin: () => DOMRect | null;
  fallbackRect: DOMRect;
  /** A save went through: the page puts the saved tool in its list and passes it back in as `tool`. */
  onSaved: (tool: ToolRecord) => void;
  /** Delete was chosen: runs once the panel has folded back into its card. */
  onDelete: () => void;
  /** Called the moment the closing animation starts, so the page can bring the cards back as the panel folds into one. */
  onCloseStart?: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const panelRef = useRef<HTMLDivElement>(null);
  const backBtnRef = useRef<HTMLButtonElement>(null);
  const openAnim = useRef<Animation | null>(null);
  const closing = useRef(false);
  const [copied, setCopied] = useState(false);

  // ---- inline edit
  const { canEdit: canEditSub, canEditItem } = useAccess();
  const canEdit = canEditSub(TOOLS_SUB);
  const canSave = canEditItem(TOOLS_SUB, ACTION_CAP.editTool);
  const canTest = canEditItem(TOOLS_SUB, ACTION_CAP.testTool);
  // Opened straight into the edit form (from the card's menu): there is no view screen to go back to, so leaving the form
  // (back arrow, Cancel, Esc, or a save) folds the card back to the grid instead.
  const openedInEdit = startInEdit && !deleted;
  const [mode, setMode] = useState<"view" | "edit">(openedInEdit ? "edit" : "view");
  // Direction of the slide between view and edit; empty until the first switch so opening the panel doesn't add one.
  const [slideClass, setSlideClass] = useState("");
  const [form, setForm] = useState<ToolInput>(() => toInput(tool));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  function update(patch: Partial<ToolInput>) {
    setForm((p) => ({ ...p, ...patch }));
  }
  const setHeader = (i: number, patch: Partial<ToolInput["headers"][number]>) =>
    update({ headers: form.headers.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  const setParam = (i: number, patch: Partial<ToolParameter>) =>
    update({ parameters: form.parameters.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  // Save is only for real changes: true once any field differs from what the tool has now.
  const dirty = !sameInput(form, toInput(tool));

  // Put every field back to the saved values and drop any error.
  function restoreForm() {
    setForm(toInput(tool));
    setError(null);
    setTestResult(null);
  }

  function startEdit() {
    setForm(toInput(tool));
    setError(null);
    setTestResult(null);
    setSlideClass("view-slide-fwd");
    setMode("edit");
  }

  async function handleSave() {
    if (!canSave || !dirty) return;
    if (!form.name.trim() || !form.url.trim()) {
      setError(t("agentStudio.tools.editor.requiredError", "Name and URL are required."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await updateTool(tool.id, form);
      onSaved(saved);
      if (openedInEdit) {
        close();
      } else {
        setSlideClass("view-slide-back");
        setMode("view");
      }
    } catch {
      setError(t("agentStudio.tools.editor.saveError", "Couldn't save this tool. Check the URL and try again."));
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const sampleArgs = Object.fromEntries(form.parameters.filter((p) => p.name).map((p) => [p.name, sampleArgument(p)]));
      const result = await testTool(tool.id, sampleArgs);
      setTestResult(JSON.stringify(result, null, 2));
    } catch {
      setTestResult(t("agentStudio.tools.editor.testFailed", "Test request failed to send."));
    } finally {
      setTesting(false);
    }
  }

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const from = getOrigin() ?? fallbackRect;
    if (prefersReducedMotion()) {
      openAnim.current = panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
    } else {
      openAnim.current = panel.animate([{ clipPath: cardClip(from, panel.getBoundingClientRect()) }, { clipPath: FULL_CLIP }], {
        duration: OPEN_MS,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
      revealContent(panel, "in");
    }
    backBtnRef.current?.focus({ preventScroll: true });
    return () => openAnim.current?.cancel();
    // runs once, on mount: the origin box and the panel box are measured at that moment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = useCallback(
    (after?: () => void) => {
      if (closing.current) return;
      closing.current = true;
      onCloseStart?.();
      const panel = panelRef.current;
      if (!panel) {
        onClose();
        after?.();
        return;
      }
      openAnim.current?.cancel(); // measure the panel at rest, not mid-open
      const from = getOrigin() ?? fallbackRect;
      let anim: Animation;
      if (prefersReducedMotion()) {
        anim = panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
      } else {
        revealContent(panel, "out");
        anim = panel.animate([{ clipPath: FULL_CLIP }, { clipPath: cardClip(from, panel.getBoundingClientRect()) }], {
          duration: CLOSE_MS,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
          fill: "forwards",
        });
      }
      anim.onfinish = () => {
        onClose();
        after?.();
      };
    },
    [getOrigin, fallbackRect, onCloseStart, onClose]
  );

  const cancelEdit = useCallback(() => {
    if (openedInEdit) {
      close();
      return;
    }
    setSlideClass("view-slide-back");
    setMode("view");
  }, [openedInEdit, close]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (mode === "edit") cancelEdit();
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, mode, cancelEdit]);

  function copyUrl() {
    navigator.clipboard
      ?.writeText(tool.url)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  }

  return (
    <div
      ref={panelRef}
      role="region"
      aria-label={tool.name}
      className="absolute inset-3 z-10 flex flex-col overflow-hidden rounded-[22px] border border-white bg-[#f6fcf9] shadow-glass-lg sm:inset-[22px]"
    >
      {/* header */}
      <div data-reveal className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-ink/10 px-5 py-4 sm:px-7 sm:py-5">
        <div className="flex min-w-0 items-center gap-4">
          <button
            ref={backBtnRef}
            type="button"
            onClick={() => (mode === "edit" ? cancelEdit() : close())}
            aria-label={mode === "edit" ? t("common.cancel", "Cancel") : t("agentStudio.tools.view.back", "Back to tools")}
            title={mode === "edit" ? t("common.cancel", "Cancel") : t("agentStudio.tools.view.back", "Back to tools")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white bg-[linear-gradient(145deg,#e3efff,#bcd6fb)] text-[#1d4ed8] shadow-[0_6px_16px_rgba(59,130,246,0.22),inset_0_1px_0_#fff] transition-all hover:-translate-y-px hover:brightness-[0.97] active:translate-y-0"
          >
            <ArrowLeft size={19} />
          </button>
          <span className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
            <Wrench size={22} strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-display text-[20px] font-bold tracking-tight text-ink sm:text-[22px]">{tool.name}</h2>
            {mode === "edit" ? (
              <p className="mt-1 text-[13.5px] text-ink-muted">
                {t("agentStudio.tools.editor.editSubtitle", "Update how your agents call this external API or service.")}
              </p>
            ) : (
            <div className="mt-1.5 flex items-center gap-3">
              <span className="rounded-full border border-accent-violet-500/45 bg-white/70 px-3 py-0.5 text-[12px] font-bold tracking-wide text-accent-violet-600">
                {tool.httpMethod}
              </span>
              <span className="text-[13px] text-ink-muted">
                {tool.parameters.length} {t("agentStudio.tools.view.params", "params")}
              </span>
              {deleted && (
                <span className="rounded-full bg-status-danger-bg px-2.5 py-0.5 text-[11.5px] font-semibold text-status-danger-text">
                  {t("agentStudio.tools.recycleBin", "Recycle Bin")}
                </span>
              )}
            </div>
            )}
          </div>
        </div>
        {mode === "edit" ? (
          <div className="flex items-center gap-3">
            <BlueButton variant="danger" onClick={cancelEdit} disabled={saving} className="h-11 !rounded-2xl !bg-[#fff1f1] !px-5">
              {t("common.cancel", "Cancel")}
            </BlueButton>
            <BlueButton
              variant="outline"
              onClick={restoreForm}
              disabled={saving || !dirty}
              title={t("agentStudio.tools.editor.restoreHint", "Put every field back to its saved value")}
              className="h-11 !rounded-2xl !px-5"
            >
              <RotateCcw size={15} /> {t("agentStudio.tools.restore", "Restore")}
            </BlueButton>
            {canEdit && (
              <BlueButton
                onClick={handleSave}
                disabled={saving || !canSave || !dirty}
                title={!canSave ? VIEW_ONLY_TIP : !dirty ? t("agentStudio.tools.editor.noChanges", "No changes to save") : undefined}
                className="h-11 !rounded-2xl !px-5"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {saving ? t("common.saving", "Saving…") : t("agentStudio.tools.editor.saveChanges", "Save Changes")}
              </BlueButton>
            )}
          </div>
        ) : (
          !deleted && (
            <div className="flex items-center gap-3">
              <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.editTool}>
                <BlueButton onClick={startEdit} className="h-11 !rounded-2xl !px-5">
                  <Pencil size={15} /> {t("common.edit", "Edit")}
                </BlueButton>
              </ItemGate>
              <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.deleteTool}>
                <BlueButton variant="danger" onClick={() => close(onDelete)} className="group/bin h-11 !rounded-2xl !px-5">
                  <RecycleBinIcon variant="outline" size={17} /> {t("agentStudio.tools.recycleBin", "Recycle Bin")}
                </BlueButton>
              </ItemGate>
            </div>
          )
        )}
      </div>

      {/* body */}
      <div data-reveal className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7">
        <div key={mode} className={slideClass}>
        {mode === "edit" ? (
          <>
            {error && (
              <p role="alert" className="mb-4 rounded-[12px] border border-[#ef4444]/30 bg-[#fff1f1] px-4 py-2.5 text-[13px] text-status-danger-text">
                {error}
              </p>
            )}
            <ToolFormFields
              form={form}
              update={update}
              setHeader={setHeader}
              setParam={setParam}
              isEdit
              canEdit={canEdit}
              canTest={canTest}
              testing={testing}
              testResult={testResult}
              onTest={handleTest}
              gridClassName="grid grid-cols-1 content-start gap-3.5 lg:grid-cols-2 lg:items-stretch"
            />
          </>
        ) : (
        <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            <Section title={t("agentStudio.tools.editor.description", "Description")}>
              <p className="text-[14.5px] leading-relaxed text-ink">{tool.description || "—"}</p>
            </Section>

            <Section title={t("agentStudio.tools.editor.apiConfig", "API Configuration")}>
              <div className="flex items-center gap-3 rounded-xl border border-white bg-white/70 px-3.5 py-3">
                <Link2 size={18} className="shrink-0 text-accent-violet-500" />
                <span className="min-w-0 flex-1 break-all text-[13.5px] font-medium text-accent-violet-600">{tool.url}</span>
                <button
                  type="button"
                  onClick={copyUrl}
                  aria-label={t("agentStudio.tools.copyUrl", "Copy URL")}
                  title={copied ? t("agentStudio.tools.copied", "Copied") : t("agentStudio.tools.copyUrl", "Copy URL")}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-white hover:text-accent-violet-600"
                >
                  {copied ? <Check size={17} className="text-accent-violet-600" /> : <Copy size={17} />}
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] text-ink-muted">
                <span className="flex items-center gap-2">
                  <Clock size={16} /> {t("agentStudio.tools.editor.timeout", "Timeout (ms)")}: <b className="font-semibold text-ink">{tool.timeoutMs}</b>
                </span>
                <span className="flex items-center gap-2">
                  <CalendarDays size={16} />
                  {deleted && tool.deletedAt
                    ? `${t("agentStudio.tools.recycledOn", "In Recycle Bin since")} ${fmtDate(tool.deletedAt)}`
                    : `${t("agentStudio.tools.catalogTools.added", "Added")} ${fmtDate(tool.createdAt)}`}
                </span>
              </div>
            </Section>

            <Section title={t("agentStudio.tools.editor.headersTitle", "HTTP Headers (Optional)")}>
              {tool.headers.length === 0 ? (
                <p className="text-[13.5px] text-ink-muted">{t("agentStudio.tools.editor.noHeaders", "No headers configured")}</p>
              ) : (
                <>
                  <ul className="flex flex-col gap-2">
                    {tool.headers.map((h, i) => (
                      <li key={`${h.key}-${i}`} className="flex items-center gap-3 rounded-xl border border-white bg-white/70 px-3.5 py-2.5 text-[13px]">
                        <span className="min-w-0 flex-1 truncate font-mono font-semibold text-ink">{h.key}</span>
                        <span className="font-mono tracking-widest text-ink-muted" aria-label={t("agentStudio.tools.view.hidden", "Value hidden")}>
                          ••••••••
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[12px] text-ink-muted">
                    {t("agentStudio.tools.view.headersHidden", "Header values are hidden here. Open the editor to change them.")}
                  </p>
                </>
              )}
            </Section>
          </div>

          <Section title={t("agentStudio.tools.editor.parametersTitle", "Parameters (Optional)")}>
            {tool.parameters.length === 0 ? (
              <p className="text-[13.5px] text-ink-muted">
                {t("agentStudio.tools.editor.noParameters", "No parameters — the agent will call this tool with no arguments.")}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {tool.parameters.map((p, i) => (
                  <li key={`${p.name}-${i}`} className="rounded-xl border border-white bg-white/70 px-3.5 py-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-[13.5px] font-semibold text-ink">{p.name}</span>
                      <span className="rounded-md bg-ink/5 px-2 py-0.5 font-mono text-[11.5px] text-ink-muted">{p.type}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                          p.required ? "bg-accent-violet-500/10 text-accent-violet-600" : "bg-ink/5 text-ink-muted"
                        }`}
                      >
                        {p.required ? t("agentStudio.tools.editor.required", "Required") : t("agentStudio.tools.view.optional", "Optional")}
                      </span>
                    </div>
                    {p.description && <p className="mt-1.5 text-[13px] text-ink-muted">{p.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
        )}
        </div>
      </div>
    </div>
  );
}

/** True when two tool forms hold the same values. */
function sameInput(a: ToolInput, b: ToolInput): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    a.httpMethod === b.httpMethod &&
    a.url === b.url &&
    a.timeoutMs === b.timeoutMs &&
    a.headers.length === b.headers.length &&
    a.headers.every((h, i) => h.key === b.headers[i].key && h.value === b.headers[i].value) &&
    a.parameters.length === b.parameters.length &&
    a.parameters.every((p, i) => {
      const q = b.parameters[i];
      return p.name === q.name && p.type === q.type && p.description === q.description && p.required === q.required;
    })
  );
}

/** The editable fields of a saved tool (the form works on the tool without its id and dates). */
function toInput(tool: ToolRecord): ToolInput {
  return {
    name: tool.name,
    description: tool.description,
    httpMethod: tool.httpMethod,
    url: tool.url,
    headers: tool.headers.map((h) => ({ ...h })),
    parameters: tool.parameters.map((p) => ({ ...p })),
    timeoutMs: tool.timeoutMs,
  };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}
