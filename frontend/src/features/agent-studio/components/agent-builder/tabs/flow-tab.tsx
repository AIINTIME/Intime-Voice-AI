"use client";

import { useRef, useState, type WheelEvent, type MouseEvent } from "react";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

type NodeKind = "start" | "llm" | "tool" | "transfer" | "end";

export interface FlowNode {
  id: string;
  kind: NodeKind;
  label: string;
  x: number;
  y: number;
}

export type FlowEdge = [string, string];

const defaultNodes: FlowNode[] = [
  { id: "n_start", kind: "start", label: "Call Start", x: 40, y: 160 },
  { id: "n_greet", kind: "llm", label: "Greet & Identify Caller", x: 260, y: 160 },
  { id: "n_intent", kind: "llm", label: "Classify Intent", x: 500, y: 160 },
  { id: "n_status", kind: "tool", label: "check_application_status", x: 740, y: 60 },
  { id: "n_kb", kind: "llm", label: "Answer from Knowledge Base", x: 740, y: 160 },
  { id: "n_transfer", kind: "transfer", label: "Transfer to Counselor", x: 740, y: 260 },
  { id: "n_end", kind: "end", label: "Call End", x: 980, y: 160 },
];

const defaultEdges: FlowEdge[] = [
  ["n_start", "n_greet"],
  ["n_greet", "n_intent"],
  ["n_intent", "n_status"],
  ["n_intent", "n_kb"],
  ["n_intent", "n_transfer"],
  ["n_status", "n_end"],
  ["n_kb", "n_end"],
  ["n_transfer", "n_end"],
];

const nodeStyles: Record<NodeKind, string> = {
  start: "bg-ink/10 text-ink border-ink/20 dark:bg-white/10 dark:text-ink-dark dark:border-white/20",
  llm: "bg-accent-violet-50 text-accent-violet-700 border-accent-violet-200 dark:bg-accent-violet-500/15 dark:text-accent-violet-300 dark:border-accent-violet-500/30",
  tool: "bg-ink/5 text-ink-muted border-ink/15 dark:bg-white/5 dark:text-ink-dark-muted dark:border-white/15",
  transfer: "bg-accent-blue-50 text-accent-blue-700 border-accent-blue-200 dark:bg-accent-blue-500/15 dark:text-accent-blue-300 dark:border-accent-blue-500/30",
  end: "bg-ink/10 text-ink border-ink/20 dark:bg-white/10 dark:text-ink-dark dark:border-white/20",
};

const NODE_W = 190;
const NODE_H = 56;

export function FlowTab({
  nodes = defaultNodes,
  edges = defaultEdges,
  mode = "agent",
}: {
  nodes?: FlowNode[];
  edges?: FlowEdge[];
  mode?: "agent" | "template";
}) {
  const t = useT();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    setZoom((z) => Math.min(1.8, Math.max(0.4, z + delta)));
  }

  function onMouseDown(e: MouseEvent) {
    dragRef.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y };
  }
  function onMouseMove(e: MouseEvent) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({ x: dragRef.current.panX + dx, y: dragRef.current.panY + dy });
  }
  function onMouseUp() {
    dragRef.current = null;
  }

  function centerOf(n: FlowNode) {
    return { x: n.x + NODE_W / 2, y: n.y + NODE_H / 2 };
  }

  return (
    <div
      className="relative h-full w-full cursor-grab overflow-hidden bg-[#0F1220] active:cursor-grabbing"
      onWheel={onWheel}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
    >
      <div
        className="absolute inset-0 bg-grid-pattern-dark bg-grid-sm"
        style={{ backgroundPosition: `${pan.x}px ${pan.y}px` }}
      />

      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
      >
        <svg className="pointer-events-none absolute left-0 top-0 overflow-visible">
          {edges.map(([fromId, toId]) => {
            const from = nodes.find((n) => n.id === fromId)!;
            const to = nodes.find((n) => n.id === toId)!;
            const f = centerOf(from);
            const toCenter = centerOf(to);
            return (
              <path
                key={`${fromId}-${toId}`}
                d={`M ${from.x + NODE_W} ${f.y} C ${from.x + NODE_W + 60} ${f.y}, ${to.x - 60} ${toCenter.y}, ${to.x} ${toCenter.y}`}
                stroke="rgba(167,139,250,0.55)"
                strokeWidth={1.5}
                fill="none"
              />
            );
          })}
        </svg>

        {nodes.map((n) => (
          <div
            key={n.id}
            className={cn(
              "absolute flex items-center justify-center rounded-xl border px-4 text-center text-xs font-medium shadow-lg",
              nodeStyles[n.kind]
            )}
            style={{ left: n.x, top: n.y, width: NODE_W, height: NODE_H }}
          >
            {n.label}
          </div>
        ))}
      </div>

      {/* Canvas controls — pinned to a corner, not part of document flow */}
      <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-xl border border-white/10 bg-[#141E19]/90 p-1 shadow-2xl backdrop-blur">
        <button
          onClick={() => setZoom((z) => Math.max(0.4, z - 0.15))}
          className="rounded-lg p-2 text-ink-dark-muted hover:bg-white/10 hover:text-ink-dark"
          aria-label={t("agentStudio.builder.tabs.flow.zoomOut", "Zoom out")}
        >
          <ZoomOut size={15} />
        </button>
        <span className="w-10 text-center text-xs text-ink-dark-muted">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => setZoom((z) => Math.min(1.8, z + 0.15))}
          className="rounded-lg p-2 text-ink-dark-muted hover:bg-white/10 hover:text-ink-dark"
          aria-label={t("agentStudio.builder.tabs.flow.zoomIn", "Zoom in")}
        >
          <ZoomIn size={15} />
        </button>
        <div className="mx-1 h-5 w-px bg-white/10" />
        <button
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="rounded-lg p-2 text-ink-dark-muted hover:bg-white/10 hover:text-ink-dark"
          aria-label={t("agentStudio.builder.tabs.flow.fitToScreen", "Fit to screen")}
        >
          <Maximize2 size={15} />
        </button>
      </div>

      <div className="absolute left-4 top-4 rounded-lg border border-white/10 bg-[#141E19]/90 px-3 py-1.5 text-[11px] text-ink-dark-muted backdrop-blur">
        {mode === "template"
          ? t("agentStudio.builder.tabs.flow.hintTemplate", "Editing a reusable flow skeleton — drag to pan · scroll to zoom")
          : t("agentStudio.builder.tabs.flow.hintAgent", "Drag to pan · scroll to zoom — bounded canvas, not a scrolling document")}
      </div>
    </div>
  );
}
