import type { SVGProps } from "react";

type RecycleBinIconProps = Omit<SVGProps<SVGSVGElement>, "width" | "height"> & {
  size?: number;
  /** "filled": solid bin with a white recycle symbol. "outline": line bin with a small diamond. */
  variant?: "filled" | "outline";
};

/**
 * The bin takes `currentColor`, so colour it with a text-* class.
 */
export function RecycleBinIcon({ size = 24, variant = "filled", ...props }: RecycleBinIconProps) {
  if (variant === "outline") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
        style={{ overflow: "visible", ...props.style }}
      >
        {/* Lid: hinges on its left end and tips open when an ancestor marked `group/bin` is hovered. */}
        <g className="origin-[4.5px_6.8px] transition-transform duration-300 ease-out group-hover/bin:-translate-y-[1.2px] group-hover/bin:-rotate-[20deg] motion-reduce:transition-none">
          <path d="M9.5 3.8h5" />
          <path d="M4.5 6.8h15" />
        </g>
        <path d="M6.3 6.8l.9 11.9a1.8 1.8 0 0 0 1.8 1.6h6a1.8 1.8 0 0 0 1.8-1.6l.9-11.9" />
        <path d="M12 11l2 2.5-2 2.5-2-2.5z" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <rect x="9" y="2.5" width="6" height="2.4" rx="1.1" />
      <rect x="3.5" y="5" width="17" height="2.6" rx="1.3" />
      <path d="M5.4 9.2h13.2l-1 10.9a1.6 1.6 0 0 1-1.6 1.4H8a1.6 1.6 0 0 1-1.6-1.4z" />
      <g fill="none" stroke="#fff" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
        {[0, 120, 240].map((deg) => (
          <g key={deg} transform={`rotate(${deg} 12 15.2)`}>
            <path d="M9.4 13.7A3 3 0 0 1 13.5 12.6" />
            <path d="M12.87 11.24 13.5 12.6 12.01 12.73" />
          </g>
        ))}
      </g>
    </svg>
  );
}
