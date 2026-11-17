import type { ReactNode } from "react";
import { CalendarDays, MessageCircleMore, Phone } from "lucide-react";

function Tile({ className, delay, children }: { className: string; delay: number; children: ReactNode }) {
  return (
    <span
      className={`login-float absolute flex h-[54px] w-[54px] items-center justify-center rounded-[18px] border border-white bg-white/80 text-[#2a8a5a] shadow-[0_10px_24px_rgba(30,100,65,0.14),inset_0_1px_0_#fff] backdrop-blur-md ${className}`}
      style={{ animationDelay: `${delay}s` }}
    >
      {children}
    </span>
  );
}

/** The official brand "H" mark standing on a glowing pedestal inside an orbit ring, with four floating feature tiles. */
export function LoginIllustration() {
  return (
    <div aria-hidden="true" className="relative mx-auto h-[270px] w-[340px] max-w-full">
      <svg viewBox="0 0 340 270" className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <defs>
          <linearGradient id="li-ped-base" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e3f2e9" />
            <stop offset="1" stopColor="#a9d3bb" />
          </linearGradient>
          <linearGradient id="li-ped-top" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#cfe6d8" />
          </linearGradient>
          <radialGradient id="li-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#9fd4b6" stopOpacity="0.75" />
            <stop offset="1" stopColor="#9fd4b6" stopOpacity="0" />
          </radialGradient>
          <filter id="li-blur" x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <filter id="li-shadow" x="-30%" y="-30%" width="160%" height="170%">
            <feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#1d5c3d" floodOpacity="0.28" />
          </filter>
        </defs>

        {/* orbit ring */}
        <ellipse cx="170" cy="150" rx="166" ry="62" transform="rotate(-4 170 150)" stroke="#ffffff" strokeOpacity="0.95" strokeWidth="2" />
        <ellipse cx="170" cy="150" rx="166" ry="62" transform="rotate(-4 170 150)" stroke="#a9d3bb" strokeOpacity="0.45" strokeWidth="5" filter="url(#li-blur)" />

        {/* pedestal */}
        <ellipse cx="170" cy="236" rx="132" ry="30" fill="url(#li-glow)" />
        <ellipse cx="170" cy="226" rx="112" ry="27" fill="url(#li-ped-base)" />
        <ellipse cx="170" cy="216" rx="112" ry="27" fill="url(#li-ped-top)" />
        <ellipse cx="170" cy="216" rx="112" ry="27" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="1.5" />
        <ellipse cx="170" cy="213" rx="84" ry="19" fill="#bcdcca" fillOpacity="0.55" />
        <ellipse cx="170" cy="211" rx="66" ry="14" fill="#eef7f1" />
        <ellipse cx="170" cy="211" rx="66" ry="14" stroke="#9fcdb3" strokeOpacity="0.7" strokeWidth="1.5" />

        {/* the brand H mark (cropped from the official logo), standing on the pedestal */}
        <image
          href="/brand/hi-hello-mark-green.png"
          x="100"
          y="78"
          width="140"
          height="135"
          preserveAspectRatio="xMidYMax meet"
          filter="url(#li-shadow)"
        />
      </svg>

      <Tile className="left-[9%] top-[8%]" delay={0.2}>
        <Phone className="h-6 w-6" fill="currentColor" strokeWidth={1.5} />
      </Tile>
      <Tile className="left-[69%] top-[-2%]" delay={1.1}>
        <MessageCircleMore className="h-6 w-6" fill="currentColor" stroke="#ffffff" strokeWidth={2} />
      </Tile>
      <Tile className="left-[3%] top-[52%]" delay={2}>
        <CalendarDays className="h-6 w-6" strokeWidth={1.8} />
      </Tile>
      <Tile className="left-[78%] top-[44%]" delay={0.7}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
          <rect x="3" y="12" width="4.5" height="9" rx="1.4" />
          <rect x="9.75" y="6" width="4.5" height="15" rx="1.4" />
          <rect x="16.5" y="9" width="4.5" height="12" rx="1.4" />
        </svg>
      </Tile>
    </div>
  );
}
