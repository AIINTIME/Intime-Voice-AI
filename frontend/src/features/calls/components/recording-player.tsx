"use client";

import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Pause, Play } from "lucide-react";
import { fmtDuration } from "@/features/calls/data/calls";
import { useT } from "@/lib/i18n/language-provider";

/** Real waveform + play/pause playback for a call recording (Calls tab, Conversation panel) —
 * replaces the earlier flat `<audio controls>` element with an actual visual waveform (via
 * wavesurfer.js, a real, dependency-free, purpose-built library for exactly this), styled to
 * match this app's own design system rather than any third-party dashboard's look. Recreated
 * (via the `key={url}` the caller passes) whenever a different call's recording is opened —
 * wavesurfer.js has no supported "swap the audio source in place" API, so a fresh instance per
 * recording is the correct, documented approach, not a workaround. */
export function RecordingPlayer({ url }: { url: string }) {
  const t = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<WaveSurfer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    const wave = WaveSurfer.create({
      container: containerRef.current,
      url,
      height: 40,
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      cursorWidth: 1,
      waveColor: "rgba(100, 116, 139, 0.35)",
      progressColor: "#3b82f6",
      cursorColor: "#3b82f6",
      normalize: true,
    });
    waveRef.current = wave;

    wave.on("ready", (d) => {
      setDuration(d);
      setReady(true);
    });
    wave.on("play", () => setPlaying(true));
    wave.on("pause", () => setPlaying(false));
    wave.on("finish", () => setPlaying(false));
    wave.on("timeupdate", (t) => setCurrentTime(t));

    return () => {
      wave.destroy();
      waveRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const togglePlay = () => {
    waveRef.current?.playPause();
  };

  return (
    <div className="flex items-center gap-3 rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
      <button
        onClick={togglePlay}
        disabled={!ready}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-accent text-white shadow-neu-raised-sm disabled:opacity-50 dark:shadow-none"
        aria-label={playing ? t("calls.detailDrawer.pause", "Pause") : t("calls.detailDrawer.play", "Play")}
      >
        {playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
      </button>
      <div ref={containerRef} className="min-w-0 flex-1" />
      <span className="shrink-0 font-mono text-xs text-ink-muted dark:text-ink-dark-muted">
        {fmtDuration(Math.floor(currentTime))} / {fmtDuration(Math.floor(duration))}
      </span>
    </div>
  );
}
