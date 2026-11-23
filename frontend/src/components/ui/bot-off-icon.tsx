import type { SVGProps } from "react";

/** A robot face inside a circle, struck through by one diagonal line — "agent switched off". */
export function BotOffCircleIcon({ size = 16, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="10" />
      {/* robot head */}
      <rect x="6.5" y="9.5" width="11" height="7.5" rx="2.2" />
      <path d="M12 9.5V7.5" />
      <circle cx="12" cy="6.8" r="0.6" fill="currentColor" stroke="none" />
      {/* eyes */}
      <circle cx="10" cy="13" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14" cy="13" r="0.9" fill="currentColor" stroke="none" />
      {/* the cut */}
      <path d="M4.9 4.9 19.1 19.1" />
    </svg>
  );
}
