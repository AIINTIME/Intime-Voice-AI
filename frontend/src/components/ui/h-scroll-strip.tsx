"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A row of options that scrolls sideways when it does not fit.
 *
 * - Shows a visible slider (scrollbar without arrow buttons) while the row overflows.
 * - Shows left/right arrow buttons and an edge fade on the side that still has more.
 * - Turns a mouse-wheel scroll into a sideways scroll, so desktop users can reach every option.
 * - Never grows the page: the strip is `min-w-0`/`max-w-full` and scrolls inside itself.
 *
 * Children should be `shrink-0` so they keep their size instead of being squeezed.
 */
export const HScrollStrip = forwardRef<
  HTMLDivElement,
  {
    children: ReactNode;
    /** Classes for the outer wrapper (border, sticky, background...). */
    className?: string;
    /** Classes for the scrolling row (gap, padding...). */
    scrollerClassName?: string;
    role?: string;
    /** Distance of one arrow click, as a share of the visible width. */
    step?: number;
    leftLabel?: string;
    rightLabel?: string;
  }
>(function HScrollStrip(
  { children, className, scrollerClassName, role, step = 0.7, leftLabel = "Scroll left", rightLabel = "Scroll right" },
  forwardedRef
) {
  const scroller = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef, () => scroller.current as HTMLDivElement);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    // 2px tolerance: fractional scrollLeft on zoomed or high-DPI screens.
    setCanLeft(el.scrollLeft > 2);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [update, children]);

  // Vertical wheel over the strip scrolls it sideways (trackpads already send deltaX and are left alone).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      const next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY));
      if (next === el.scrollLeft) return; // at an end: let the page scroll
      e.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function scrollByStep(dir: -1 | 1) {
    const el = scroller.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(120, el.clientWidth * step), behavior: "smooth" });
  }

  const arrow =
    "absolute top-0 z-[1] flex h-[calc(100%-10px)] w-8 items-center justify-center text-accent-violet-600 transition-opacity hover:text-accent-violet-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500/60 max-md:w-7";

  return (
    <div className={cn("relative min-w-0 max-w-full shrink-0", className)}>
      <div
        ref={scroller}
        role={role}
        onScroll={update}
        className={cn("scrollbar-slider flex items-stretch overflow-x-auto overscroll-x-contain",scrollerClassName)}
      >
        {children}
      </div>
      {canLeft && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={leftLabel}
          title={leftLabel}
          onClick={() => scrollByStep(-1)}
          className={cn(arrow, "left-0 bg-gradient-to-r from-white via-white/90 to-transparent")}
        >
          <ChevronLeft size={18} strokeWidth={2.4} />
        </button>
      )}
      {canRight && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={rightLabel}
          title={rightLabel}
          onClick={() => scrollByStep(1)}
          className={cn(arrow, "right-0 bg-gradient-to-l from-white via-white/90 to-transparent")}
        >
          <ChevronRight size={18} strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
});
