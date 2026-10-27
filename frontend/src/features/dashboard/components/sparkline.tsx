import { useId } from "react";
import { smoothPath, type Point } from "@/features/dashboard/lib/smooth-path";

export function Sparkline({ values, color, height = 64 }: { values: number[]; color: string; height?: number }) {
  const id = useId();
  const w = 120;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pad = 4;
  const pts: Point[] = values.map((v, i) => [(i / (values.length - 1)) * w, pad + (1 - (v - min) / range) * (height - pad * 2)]);
  const line = smoothPath(pts);
  const area = `${line} L${w},${height} L0,${height} Z`;

  return (
    <svg className="spark" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" width="100%" height={height} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.38" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.4" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}
