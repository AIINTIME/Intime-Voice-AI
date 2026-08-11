"use client";

import { useState } from "react";
import { Calendar, User } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import {
  campaignTargetStages,
  campaignTargets,
  type CampaignTarget,
  type CampaignTargetStage,
} from "@/lib/mock-data";

const priorityStyles: Record<CampaignTarget["priority"], string> = {
  High: "bg-status-danger-bg text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger",
  Medium:
    "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning",
  Low: "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success",
};

export function CampaignKanban() {
  const [targets, setTargets] = useState<CampaignTarget[]>(campaignTargets);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<CampaignTargetStage | null>(null);

  const moveTarget = (id: string, stage: CampaignTargetStage) => {
    setTargets((prev) =>
      prev.map((t) => (t.id === id ? { ...t, stage } : t))
    );
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {campaignTargetStages.map((stage) => {
        const stageTargets = targets.filter((t) => t.stage === stage);
        const isDragOver = dragOverStage === stage;

        return (
          <div
            key={stage}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverStage(stage);
            }}
            onDragLeave={() => setDragOverStage((s) => (s === stage ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              if (draggingId) moveTarget(draggingId, stage);
              setDraggingId(null);
              setDragOverStage(null);
            }}
            className={cn(
              "flex min-h-0 flex-col gap-3 rounded-2xl border-2 border-dashed p-3 transition-colors duration-150",
              isDragOver
                ? "border-accent-violet-400 bg-accent-violet-50/60 dark:bg-accent-violet-500/10"
                : "border-transparent"
            )}
          >
            <div className="flex shrink-0 items-center justify-between px-1">
              <h4 className="font-display text-sm font-bold text-ink dark:text-ink-dark">
                {stage}
              </h4>
              <span className="rounded-full bg-base px-2 py-0.5 text-[11px] font-semibold text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark">
                {stageTargets.length}
              </span>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              {stageTargets.map((target) => (
                <GlassCard
                  key={target.id}
                  draggable
                  onDragStart={() => setDraggingId(target.id)}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDragOverStage(null);
                  }}
                  className={cn(
                    "cursor-grab flex-col gap-2 p-4 active:cursor-grabbing",
                    draggingId === target.id && "opacity-40"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold leading-snug text-ink dark:text-ink-dark">
                      {target.title}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        priorityStyles[target.priority]
                      )}
                    >
                      {target.priority}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                    {target.campaign}
                  </p>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-ink-muted dark:text-ink-dark-muted">
                    <span className="flex items-center gap-1">
                      <User size={12} />
                      {target.owner}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar size={12} />
                      {target.dueDate}
                    </span>
                  </div>
                </GlassCard>
              ))}

              {stageTargets.length === 0 && (
                <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-ink/10 py-6 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                  Drop here
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
