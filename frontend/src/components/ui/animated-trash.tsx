import { cn } from "@/lib/utils";

/** A trash can whose lid lifts open when the pointer or keyboard focus reaches the button around it.
 *  Put the `group` class on that button. Same lines as the lucide trash icon, drawn in two parts so the lid can move on its own. */
export function AnimatedTrash({ size = 16, strokeWidth = 2, className }: { size?: number; strokeWidth?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("shrink-0 overflow-visible", className)}
    >
      {/* The lid and its handle turn up around the left hinge. */}
      <g className="origin-[4px_6px] transition-transform duration-300 ease-out group-hover:-translate-y-[1.5px] group-hover:-rotate-[28deg] group-focus-visible:-translate-y-[1.5px] group-focus-visible:-rotate-[28deg] motion-reduce:transition-none">
        <path d="M3 6h18" />
        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      </g>
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}
