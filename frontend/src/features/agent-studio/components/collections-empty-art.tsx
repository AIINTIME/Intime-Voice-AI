import { useId } from "react";

/** Empty-state illustration for the Collections list: a green database stack on a pedestal. */
export function CollectionsEmptyArt({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const body = `${uid}-body`;
  const pedestal = `${uid}-ped`;
  const blob = `${uid}-blob`;

  return (
    <svg className={className} viewBox="0 0 160 130" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e4f6ec" />
        </linearGradient>
        <linearGradient id={pedestal} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4fcf8" />
          <stop offset="1" stopColor="#bfe8d2" />
        </linearGradient>
        <radialGradient id={blob} cx="0.5" cy="0.45" r="0.6">
          <stop offset="0" stopColor="#e6f7ee" />
          <stop offset="1" stopColor="#d3f0e1" />
        </radialGradient>
      </defs>

      {/* soft background blob */}
      <path
        d="M22 70c-4-22 14-40 36-42 16-1.5 26 8 42 6 20-2 38 12 40 32 1.8 18-14 30-40 34-26 4-34 10-52 4-16-5-22-14-26-34z"
        fill={`url(#${blob})`}
      />

      {/* pedestal */}
      <ellipse cx="80" cy="104" rx="46" ry="10" fill="#a9ddc4" opacity="0.35" />
      <ellipse cx="80" cy="100" rx="40" ry="9" fill={`url(#${pedestal})`} stroke="#ffffff" strokeWidth="1.5" />

      {/* lower cylinder */}
      <path d="M52 70V88a28 9 0 0 0 56 0V70" fill={`url(#${body})`} stroke="#22b455" strokeWidth="3.4" strokeLinejoin="round" />
      <path d="M95 91.5h5" stroke="#22b455" strokeWidth="2.4" strokeLinecap="round" />
      {/* upper cylinder */}
      <path d="M52 48V70a28 9 0 0 0 56 0V48" fill={`url(#${body})`} stroke="#22b455" strokeWidth="3.4" strokeLinejoin="round" />
      <path d="M95 73.5h5" stroke="#22b455" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="80" cy="48" rx="28" ry="9" fill="#ffffff" stroke="#22b455" strokeWidth="3.4" />

      {/* sparks */}
      <path d="M111 21l2.5 7M120 25.5l6 4M123 35l7 1" stroke="#22b455" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
