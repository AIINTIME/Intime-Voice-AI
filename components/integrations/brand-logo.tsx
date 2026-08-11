import * as simpleIcons from "simple-icons";
import { cn } from "@/lib/utils";

type SimpleIconKey = keyof typeof simpleIcons;

/**
 * Renders a real brand mark via simple-icons when the package has one.
 * Some brands (Salesforce, LinkedIn, Slack, Pipedrive, Twilio, SMS/RCS as a
 * concept) aren't in simple-icons — trademark takedowns or never-added —
 * so those pass `fallback` instead and get a colored initial badge.
 */
export function BrandLogo({
  icon,
  fallback,
  size = 24,
  className,
}: {
  icon?: SimpleIconKey;
  fallback?: { initial: string; color: string };
  size?: number;
  className?: string;
}) {
  const si = icon ? (simpleIcons[icon] as { path: string; hex: string; title: string }) : undefined;

  if (si) {
    return (
      <svg
        role="img"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        className={className}
        aria-label={si.title}
      >
        <path d={si.path} fill={`#${si.hex}`} />
      </svg>
    );
  }

  if (fallback) {
    return (
      <div
        className={cn("flex items-center justify-center rounded-lg font-display font-bold text-white", className)}
        style={{ width: size, height: size, background: fallback.color, fontSize: size * 0.46 }}
      >
        {fallback.initial}
      </div>
    );
  }

  return null;
}
