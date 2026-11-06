import type { ReactNode } from "react";
import { CalendarDays, MessageCircleMore, Phone } from "lucide-react";

function Tile({ className, delay, children }: { className: string; delay: number; children: ReactNode }) {
  return (
    <span
      className={`login-float absolute flex h-[54px] w-[54px] items-center justify-center rounded-[18px] border border-white bg-white/80 text-[#2563eb] shadow-[0_10px_24px_rgba(37,99,235,0.18),inset_0_1px_0_#fff] backdrop-blur-md ${className}`}
      style={{ animationDelay: `${delay}s` }}
    >
      {children}
    </span>
  );
}

/** The brand "H" standing on a glowing pedestal inside an orbit ring, with four floating feature tiles. */
export function LoginIllustration() {
  return (
    <div aria-hidden="true" className="relative mx-auto h-[270px] w-[340px] max-w-full">
      <svg viewBox="0 0 340 270" className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <defs>
          <linearGradient id="li-ped-base" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dbe9ff" />
            <stop offset="1" stopColor="#8db6f7" />
          </linearGradient>
          <linearGradient id="li-ped-top" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#bcd5fb" />
          </linearGradient>
          <radialGradient id="li-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#7db2ff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#7db2ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="li-left" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3a72e6" />
            <stop offset="1" stopColor="#173b9a" />
          </linearGradient>
          <linearGradient id="li-right" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#78b4ff" />
            <stop offset="1" stopColor="#2a62e0" />
          </linearGradient>
          <linearGradient id="li-arch" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f2f7ff" stopOpacity="0.95" />
            <stop offset="1" stopColor="#9ec5ff" stopOpacity="0.75" />
          </linearGradient>
          <linearGradient id="li-shine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <filter id="li-blur" x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <filter id="li-shadow" x="-30%" y="-30%" width="160%" height="170%">
            <feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#1d4ed8" floodOpacity="0.35" />
          </filter>
        </defs>

        {/* orbit ring */}
        <ellipse cx="170" cy="150" rx="166" ry="62" transform="rotate(-4 170 150)" stroke="#ffffff" strokeOpacity="0.95" strokeWidth="2" />
        <ellipse cx="170" cy="150" rx="166" ry="62" transform="rotate(-4 170 150)" stroke="#9cc3ff" strokeOpacity="0.45" strokeWidth="5" filter="url(#li-blur)" />

        {/* pedestal */}
        <ellipse cx="170" cy="236" rx="132" ry="30" fill="url(#li-glow)" />
        <ellipse cx="170" cy="226" rx="112" ry="27" fill="url(#li-ped-base)" />
        <ellipse cx="170" cy="216" rx="112" ry="27" fill="url(#li-ped-top)" />
        <ellipse cx="170" cy="216" rx="112" ry="27" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="1.5" />
        <ellipse cx="170" cy="213" rx="84" ry="19" fill="#a9ccff" fillOpacity="0.55" />
        <ellipse cx="170" cy="211" rx="66" ry="14" fill="#e9f2ff" />
        <ellipse cx="170" cy="211" rx="66" ry="14" stroke="#8fb9ff" strokeOpacity="0.7" strokeWidth="1.5" />

        {/* the H mark, standing on the pedestal */}
        <g transform="translate(103 76) scale(0.43)" filter="url(#li-shadow)">
          <rect x="8" y="8" width="87" height="310" rx="43.5" fill="url(#li-left)" />
          <rect x="226" y="8" width="87" height="310" rx="43.5" fill="url(#li-right)" />
          <path
            d="M67 170 C 100 110, 140 80, 165 80 C 200 80, 240 115, 267 150 L267 232 C 240 200, 200 168, 165 168 C 130 168, 100 200, 67 232 Z"
            fill="url(#li-arch)"
          />
          <rect x="8" y="8" width="87" height="310" rx="43.5" fill="url(#li-shine)" />
          <rect x="226" y="8" width="87" height="310" rx="43.5" fill="url(#li-shine)" />
        </g>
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
