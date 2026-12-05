"use client";

import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Activity, Bot, Clock, Pause, Play, User as UserIcon, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiBlobUrl } from "@/lib/api/client";
import type { CallSessionEvent } from "@/features/calls/api/calls";
import { useT } from "@/lib/i18n/language-provider";

/** Multi-lane call-session timeline — Audio/Agent/Delay/User/Events, matching LiveKit Cloud's
 *  own session-observability page — built from the real per-call event data
 *  (Call.sessionEvents, see backend app/models/call.py's own comment for the authoritative
 *  shape). Replaces the simpler single-waveform RecordingPlayer in the Conversation tab now that
 *  this richer data is actually captured server-side (2026-10-01). */

const EVENT_COLORS: Record<string, string> = {
  stt_metrics: "#33b877",
  eou_metrics: "#f59e0b",
  llm_metrics: "#a78bfa",
  tts_metrics: "#34d399",
  overlapping_speech: "#f87171",
  agent_false_interruption: "#ef4444",
  conversation_item: "#3ec87f",
};

function fmtTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function Lane({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Volume2;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-stretch gap-3">
      <div className="flex w-[68px] shrink-0 items-center gap-1.5 text-[11px] font-medium text-ink-muted max-sm:w-14">
        <Icon size={12} className="shrink-0" />
        <span className="truncate">{label}</span>
      </div>
      <div className="relative h-8 min-w-0 flex-1 overflow-hidden rounded-md bg-ink/[0.03]">{children}</div>
    </div>
  );
}

export function CallTimeline({
  url,
  durationSec,
  events,
}: {
  url: string;
  durationSec: number;
  events: CallSessionEvent[];
}) {
  const t = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const waveContainerRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<WaveSurfer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSec || 0);
  const [selected, setSelected] = useState<CallSessionEvent | null>(null);

  // `url` is this app's own backend path (/api/calls/{id}/recording), not a bare S3 link
  // (2026-11-24) — fetched here with the usual Authorization header via apiBlobUrl, since a plain
  // `url:` option on WaveSurfer.create would issue a request with no auth header and 401.
  useEffect(() => {
    if (!waveContainerRef.current) return;
    let cancelled = false;
    let blobUrl: string | null = null;

    apiBlobUrl(url).then((resolvedUrl) => {
      if (cancelled || !waveContainerRef.current) {
        URL.revokeObjectURL(resolvedUrl);
        return;
      }
      blobUrl = resolvedUrl;
      const wave = WaveSurfer.create({
        container: waveContainerRef.current,
        url: resolvedUrl,
        height: 32,
        barWidth: 2,
        barGap: 2,
        barRadius: 2,
        cursorWidth: 0,
        waveColor: "rgba(98, 120, 109, 0.35)",
        progressColor: "#2c9764",
        normalize: true,
      });
      waveRef.current = wave;
      wave.on("ready", (d) => setDuration(d));
      wave.on("play", () => setPlaying(true));
      wave.on("pause", () => setPlaying(false));
      wave.on("finish", () => setPlaying(false));
      wave.on("timeupdate", (time) => setCurrentTime(time));
    });

    return () => {
      cancelled = true;
      waveRef.current?.destroy();
      waveRef.current = null;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  // Everything is positioned in % of the lane track (not px of the whole row), so the lanes, the
  // waveform and the playhead always line up and never spill past the drawer edge.
  const pct = (sec: number) => (duration > 0 ? Math.min(100, Math.max(0, (sec / duration) * 100)) : 0);
  const segStyle = (e: CallSessionEvent) => {
    const left = pct(e.start);
    const w = Math.max(0.4, pct(e.end ?? e.start) - left);
    return { left: `${left}%`, width: `${Math.min(w, 100 - left)}%` };
  };

  function seekTo(sec: number) {
    if (!waveRef.current || duration <= 0) return;
    waveRef.current.seekTo(Math.min(1, Math.max(0, sec / duration)));
  }

  const agentSegments = events.filter((e) => e.lane === "agent");
  const userSegments = events.filter((e) => e.lane === "user");
  const delayTicks = events.filter((e) => e.lane === "delay");
  const eventTicks = events.filter((e) => e.lane === "events");

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-base p-3 shadow-neu-pressed sm:p-4">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          {t("calls.detailDrawer.timeline", "Timeline")}
        </h4>
        <div className="flex items-center gap-2">
          <button
            onClick={() => waveRef.current?.playPause()}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-accent text-white max-sm:h-10 max-sm:w-10"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause size={12} /> : <Play size={12} className="ml-0.5" />}
          </button>
          <span className="font-mono text-[11px] text-ink-muted">
            {fmtTime(currentTime)} / {fmtTime(duration)}
          </span>
        </div>
      </div>

      <div ref={containerRef} className="relative flex flex-col gap-2">
        {/* Synced playhead across every lane (overlay covers only the track area, right of the labels) */}
        {duration > 0 && (
          <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-20 z-10 overflow-hidden max-sm:left-[68px]">
            <div className="absolute top-0 bottom-0 w-px bg-accent-blue-500" style={{ left: `${pct(currentTime)}%` }} />
          </div>
        )}

        <Lane icon={Volume2} label={t("calls.detailDrawer.laneAudio", "Audio")}>
          <div ref={waveContainerRef} className="h-full w-full" />
        </Lane>

        <Lane icon={Bot} label={t("calls.detailDrawer.laneAgent", "Agent")}>
          {agentSegments.map((e) => (
            <div
              key={e.id}
              className="absolute top-1 bottom-1 rounded-sm bg-emerald-500/80"
              style={segStyle(e)}
            />
          ))}
        </Lane>

        <Lane icon={Clock} label={t("calls.detailDrawer.laneDelay", "Delay")}>
          {delayTicks.map((e) => (
            <button
              key={e.id}
              onClick={() => {
                seekTo(e.start);
                setSelected(e);
              }}
              className={cn(
                "absolute top-1 bottom-1 w-[3px] rounded-full opacity-80 hover:opacity-100 max-sm:before:absolute max-sm:before:inset-y-0 max-sm:before:-inset-x-2.5 max-sm:before:content-['']",
                selected?.id === e.id && "ring-2 ring-accent-blue-500"
              )}
              style={{ left: `${pct(e.start)}%`, backgroundColor: EVENT_COLORS[e.type] ?? "#8fa79c" }}
              title={e.type}
            />
          ))}
        </Lane>

        <Lane icon={UserIcon} label={t("calls.detailDrawer.laneUser", "User")}>
          {userSegments.map((e) => (
            <div
              key={e.id}
              className="absolute top-1 bottom-1 rounded-sm bg-accent-blue-500/80"
              style={segStyle(e)}
            />
          ))}
        </Lane>

        <Lane icon={Activity} label={t("calls.detailDrawer.laneEvents", "Events")}>
          {eventTicks.map((e) => (
            <button
              key={e.id}
              onClick={() => {
                seekTo(e.start);
                setSelected(e);
              }}
              className={cn(
                "absolute top-1 bottom-1 w-[3px] rounded-full opacity-80 hover:opacity-100 max-sm:before:absolute max-sm:before:inset-y-0 max-sm:before:-inset-x-2.5 max-sm:before:content-['']",
                selected?.id === e.id && "ring-2 ring-accent-blue-500"
              )}
              style={{ left: `${pct(e.start)}%`, backgroundColor: EVENT_COLORS[e.type] ?? "#8fa79c" }}
              title={e.type}
            />
          ))}
        </Lane>
      </div>

      {selected && (
        <div className="rounded-lg bg-ink/[0.03] p-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="min-w-0 break-words text-xs font-semibold text-ink">
              {fmtTime(selected.start)} · {selected.type}
            </p>
            <button
              onClick={() => setSelected(null)}
              className="shrink-0 text-[11px] text-ink-muted hover:text-ink max-sm:min-h-10 max-sm:px-2"
            >
              {t("common.close", "Close")}
            </button>
          </div>
          <pre className="scrollbar-thin max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-ink-muted">
            {JSON.stringify(selected, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
