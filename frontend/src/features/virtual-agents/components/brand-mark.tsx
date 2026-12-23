import { BarChart3, Triangle, X } from "lucide-react";
import type { BrandMarkKey } from "@mock/virtual-agents/virtual-agents";

/** A small drawn mark for each brand (a stand-in, not the real logo artwork). */
export function BrandMark({ mark }: { mark: BrandMarkKey }) {
  switch (mark) {
    case "hi-hello":
      // eslint-disable-next-line @next/next/no-img-element
      return <img src="/brand/hi-hello-icon.png" alt="" className="h-8 w-8 shrink-0 object-contain" />;
    case "aurevia":
      return <Triangle size={26} strokeWidth={2.6} className="shrink-0 text-[#4f2fd8]" />;
    case "intime":
      return (
        <svg aria-hidden="true" viewBox="0 0 32 24" className="h-6 w-8 shrink-0" fill="#1f6fe5">
          <path d="M9 0h5L7 24H2z" />
          <path d="M18 0h5l-7 24h-5z" />
          <path d="M27 0h5l-7 24h-5z" />
        </svg>
      );
    case "excentra":
      return <X size={30} strokeWidth={3.2} className="shrink-0 text-[#e0a526]" />;
    case "taxmedha":
      return <BarChart3 size={26} strokeWidth={2.8} className="shrink-0 text-[#1a2f7a]" />;
  }
}
