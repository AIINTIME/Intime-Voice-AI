"use client";

import { useCallback, useEffect, useRef } from "react";
import { Mic, MicOff, Pause, Phone, Play } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Mute, End Call and Pause, made of water. This is the website's call-control animation (public/landing/assets/hi-hello-agents-platform.js,
 * "the call preview"), moved to React: a droplet swells where End Call will be, is drawn out sideways, splits in three, the drops swell
 * into the three buttons, and the real buttons fade in on top. Closing runs the same thing backwards. Front end only.
 */
const S = 0.55; // CSS pixels per drawing unit: the scale the droplet numbers were written for
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (t: number) => t * t * (3 - 2 * t);
const easeOutBack = (t: number) => {
  const c = 1.1;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
/** The top hero's opening curve, over the part of it where the drops can be seen. */
const openCurve = (t: number) => (ease(0.46 + 0.54 * t) - 0.44) / 0.56;

/** A rounded bar of length w and thickness h, centred on (cx, cy) and turned by ang radians; a circle when w == h. */
function stadium(cx: number, cy: number, ang: number, w: number, h: number) {
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const nx = -uy;
  const ny = ux;
  const ht = h / 2;
  const s = Math.max(0, w / 2 - ht);
  const pt = (a: number, b: number) => `${(cx + ux * a + nx * b).toFixed(2)} ${(cy + uy * a + ny * b).toFixed(2)}`;
  const r = `${ht.toFixed(2)} ${ht.toFixed(2)} 0 0 0 `;
  return `M${pt(-s, ht)}L${pt(s, ht)}A${r}${pt(s, -ht)}L${pt(-s, -ht)}A${r}${pt(-s, ht)}Z`;
}

interface Target {
  x: number;
  y: number;
  w: number;
  h: number;
}

const circleBtn =
  "flex h-[64px] w-[64px] items-center justify-center rounded-full border border-[#e7f4ff] bg-[linear-gradient(135deg,#fff,#f4faff)] text-[#081b48] shadow-[0_9px_24px_rgba(77,134,206,0.16),inset_0_2px_0_#fff] backdrop-blur-md transition-[background-color,box-shadow,transform,opacity] duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_7px_18px_rgba(39,113,154,0.2)] group-disabled:opacity-60 group-disabled:group-hover:translate-y-0";

export function CallControls({
  open,
  live,
  muted,
  paused,
  onMute,
  onPause,
  onEnd,
}: {
  /** Whether the controls are formed (the drops swell into buttons) or melted away. */
  open: boolean;
  /** The call is up: Mute and Pause work. */
  live: boolean;
  muted: boolean;
  paused: boolean;
  onMute: () => void;
  onPause: () => void;
  onEnd: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const liquidRef = useRef<SVGGElement>(null);
  const gooRef = useRef<SVGFilterElement>(null);
  const fillRef = useRef<SVGLinearGradientElement>(null);
  const uiRef = useRef<HTMLDivElement>(null);
  const u = useRef(0); // how far open the controls are: 0 closed, 1 open
  const raf = useRef(0);
  const targets = useRef<Target[]>([]);

  /** Where each drop has to end up: the round icon for Mute and Pause, the whole wide pill for End Call (in drawing units). */
  const layout = useCallback(() => {
    const svg = svgRef.current;
    const ui = uiRef.current;
    const goo = gooRef.current;
    const fill = fillRef.current;
    if (!svg || !ui || !goo || !fill) return;
    const box = svg.getBoundingClientRect();
    if (!box.width) return;
    svg.setAttribute("viewBox", `0 0 ${(box.width / S).toFixed(2)} ${(box.height / S).toFixed(2)}`);
    let L = Infinity;
    let R = -Infinity;
    let T = Infinity;
    let B = -Infinity;
    targets.current = Array.from(ui.querySelectorAll<HTMLElement>("[data-shape]")).map((el) => {
      const r = el.getBoundingClientRect();
      const t = { x: (r.left - box.left + r.width / 2) / S, y: (r.top - box.top + r.height / 2) / S, w: r.width / S, h: r.height / S };
      L = Math.min(L, t.x - t.w / 2);
      R = Math.max(R, t.x + t.w / 2);
      T = Math.min(T, t.y - t.h / 2);
      B = Math.max(B, t.y + t.h / 2);
      return t;
    });
    // the goo filter and the colour run (blue, teal, green, yellow) both span the button row
    goo.setAttribute("x", String(L - 60));
    goo.setAttribute("y", String(T - 60));
    goo.setAttribute("width", String(R - L + 120));
    goo.setAttribute("height", String(B - T + 120));
    fill.setAttribute("x1", String(L));
    fill.setAttribute("x2", String(R));
    fill.setAttribute("y1", String((T + B) / 2));
    fill.setAttribute("y2", String((T + B) / 2));
  }, []);

  /** The three buttons are made of water that appears in place, in five beats (run backwards, they melt back into one drop and vanish):
   *  1. form: one droplet swells up in the middle of the button row, where End Call sits;
   *  2. stretch: the left and right parts are drawn out sideways, thinning into liquid bridges;
   *  3. pinch: each bridge lets go of the middle and snaps up into a round drop at its button's spot;
   *  4. swell: the drops widen into their buttons' shapes;
   *  5. hand-off: the real buttons fade in on top of the identical shapes. */
  const paint = useCallback(() => {
    const liquid = liquidRef.current;
    const ui = uiRef.current;
    if (!liquid || !ui) return;
    const paths = liquid.querySelectorAll("path");
    const cur = u.current;
    const progress = 0.44 + 0.56 * cur;
    const born = clamp01((progress - 0.44) / 0.1);
    const side = clamp01((progress - 0.52) / 0.26);
    const snap = ease(clamp01((side - 0.55) / 0.3));
    const grow = clamp01((progress - 0.68) / 0.2);
    const fade = clamp01((progress - 0.88) / 0.11);
    const dropAlpha = cur > 0 && progress < 1 ? 1 - clamp01((progress - 0.985) / 0.015) : 0;
    const home = targets.current[1]; // the middle of the row: the End Call pill
    for (let i = 0; i < 3; i++) {
      const t = targets.current[i];
      if (!t || !home) continue;
      const dx = t.x - home.x;
      const dy = t.y - home.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ux = dist ? dx / dist : 0;
      const uy = dist ? dy / dist : 0;
      const head = dist * ease(side);
      const tail = head * snap; // the tail stays at the middle until the pinch-off
      const len = head - tail;
      const size = Math.max(0.01, (34 + (0.78 * Math.min(t.w, t.h) - 34) * ease(side)) * easeOutBack(born)); // droplet size, popping into being
      const thick = size / Math.sqrt(1 + len / size); // the further it is stretched, the thinner it gets
      const mid = (head + tail) / 2;
      const g = easeOutBack(grow);
      const w = len + thick + (t.w - (len + thick)) * g;
      const h = thick + (t.h - thick) * g;
      let ang = Math.atan2(uy, ux);
      if (ang > Math.PI / 2) ang -= Math.PI;
      else if (ang <= -Math.PI / 2) ang += Math.PI;
      const d = stadium(home.x + ux * mid, home.y + uy * mid, ang * (1 - clamp01(grow * 10)), w, h); // level out as it becomes a button
      paths[i].setAttribute("d", d);
      paths[i].setAttribute("opacity", dropAlpha.toFixed(3));
      paths[i + 3].setAttribute("d", d);
      paths[i + 3].setAttribute("opacity", (dropAlpha * clamp01(grow * 3)).toFixed(3));
    }
    ui.style.opacity = String(cur > 0 ? fade : 0);
  }, []);

  useEffect(() => {
    const liquid = liquidRef.current;
    if (!liquid) return;
    cancelAnimationFrame(raf.current);
    layout();
    const from = u.current;
    const target = open ? 1 : 0;
    const started = performance.now();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Opening takes a little longer so the droplets can be seen stretching out and settling into buttons; closing is quicker.
    const duration = reduce ? 0 : (target ? 1000 : 700) * Math.max(0.35, Math.abs(target - from));
    if (duration) liquid.setAttribute("filter", "url(#va-call-goo)");
    const frame = (now: number) => {
      const t = duration ? Math.min(1, (now - started) / duration) : 1;
      u.current = target ? from + (1 - from) * openCurve(t) : from * (1 - ease(t));
      paint();
      if (t < 1) {
        raf.current = requestAnimationFrame(frame);
        return;
      }
      u.current = target;
      paint();
      liquid.removeAttribute("filter");
    };
    frame(started);
    return () => cancelAnimationFrame(raf.current);
  }, [open, layout, paint]);

  // Keep the drops lined up with the buttons if the window is resized while the controls are open.
  useEffect(() => {
    const onResize = () => {
      layout();
      paint();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [layout, paint]);

  return (
    <div ref={rootRef} className="relative mx-auto w-fit">
      <svg ref={svgRef} aria-hidden="true" focusable="false" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <filter ref={gooRef} id="va-call-goo" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="blur" />
            <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7" result="goo" />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
          <linearGradient ref={fillRef} id="va-call-fill" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#0074fb" />
            <stop offset=".42" stopColor="#00a3b2" />
            <stop offset=".68" stopColor="#00c04c" />
            <stop offset="1" stopColor="#e6ed00" />
          </linearGradient>
        </defs>
        <g ref={liquidRef}>
          <path fill="url(#va-call-fill)" opacity="0" />
          <path fill="url(#va-call-fill)" opacity="0" />
          <path fill="url(#va-call-fill)" opacity="0" />
          <path fill="#f6fbff" opacity="0" />
          <path fill="#f75a68" opacity="0" />
          <path fill="#f6fbff" opacity="0" />
        </g>
      </svg>

      <div ref={uiRef} role="group" aria-label="Call controls" style={{ opacity: 0 }} className={cn("relative flex items-start justify-center gap-5 sm:gap-8", !open && "pointer-events-none")}>
        <button type="button" disabled={!live} onClick={onMute} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} tabIndex={open ? 0 : -1} className="group flex w-[72px] flex-col items-center gap-2 disabled:cursor-default">
          <span data-shape className={cn(circleBtn, muted && "!border-[#387bcb] !bg-[#2261ba] !text-white")}>
            {muted ? <Mic size={24} strokeWidth={1.8} /> : <MicOff size={24} strokeWidth={1.8} />}
          </span>
          <span className="text-[17px] font-semibold leading-6 text-[#081b48]">{muted ? "Unmute" : "Mute"}</span>
        </button>

        <button
          type="button"
          data-shape
          onClick={onEnd}
          tabIndex={open ? 0 : -1}
          className="inline-flex h-[56px] w-[min(228px,46vw)] items-center justify-center gap-2.5 rounded-full border border-[#ff8a91] bg-[linear-gradient(140deg,#ff6a72,#ef4056)] text-[20px] font-semibold text-white shadow-[0_9px_24px_rgba(230,70,76,0.28),inset_0_2px_0_rgba(255,170,170,0.5)] transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-[0_12px_28px_rgba(230,70,76,0.32),inset_0_2px_0_rgba(255,170,170,0.5)] active:scale-95"
        >
          <Phone size={22} className="rotate-[135deg]" fill="currentColor" strokeWidth={1.5} /> End Call
        </button>

        <button type="button" disabled={!live} onClick={onPause} aria-pressed={paused} aria-label={paused ? "Resume" : "Pause"} tabIndex={open ? 0 : -1} className="group flex w-[72px] flex-col items-center gap-2 disabled:cursor-default">
          <span data-shape className={cn(circleBtn, paused && "!border-[#387bcb] !bg-[#2261ba] !text-white")}>
            {paused ? <Play size={22} fill="currentColor" strokeWidth={1.5} /> : <Pause size={22} fill="currentColor" strokeWidth={1.5} />}
          </span>
          <span className="text-[17px] font-semibold leading-6 text-[#081b48]">{paused ? "Resume" : "Pause"}</span>
        </button>
      </div>
    </div>
  );
}
