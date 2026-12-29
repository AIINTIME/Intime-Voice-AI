/** The bin, drawn here so that its lid can swing open while the button is hovered or has keyboard focus. */
export function BinIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="overflow-visible" aria-hidden="true">
      <g className="origin-[3px_6px] transition-transform duration-300 ease-out group-hover:-rotate-[28deg] group-focus-visible:-rotate-[28deg] motion-reduce:transition-none">
        <path d="M3 6h18" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
      </g>
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}
