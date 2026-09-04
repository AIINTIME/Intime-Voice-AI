import type { ReactElement } from "react";
import * as simpleIcons from "simple-icons";
import { cn } from "@/lib/utils";
import { SalesforceMark, LinkedInMark, SlackMark, MicrosoftMark } from "@/features/integrations/components/brand-svgs";

type SimpleIconKey = keyof typeof simpleIcons;
export type CustomMarkKey = "salesforce" | "linkedin" | "slack" | "microsoft";

const customMarks: Record<CustomMarkKey, (props: { size?: number; className?: string }) => ReactElement> = {
  salesforce: SalesforceMark,
  linkedin: LinkedInMark,
  slack: SlackMark,
  microsoft: MicrosoftMark,
};

/**
 * Renders a real brand mark — via simple-icons where the package has one,
 * via a locally-vendored SVG (brand-svgs.tsx) for the handful pulled from
 * simple-icons for trademark reasons (Salesforce, LinkedIn, Slack) or never
 * added (Microsoft), or a colored initial badge as last-resort fallback
 * (Pipedrive, Twilio, LeadSquared, Freshsales — no clean icon-only mark available).
 */
export function BrandLogo({
  icon,
  customMark,
  fallback,
  size = 24,
  className,
}: {
  icon?: SimpleIconKey;
  customMark?: CustomMarkKey;
  fallback?: { initial: string; color: string };
  size?: number;
  className?: string;
}) {
  const si = icon ? (simpleIcons[icon] as { path: string; hex: string; title: string }) : undefined;

  if (customMark) {
    const Mark = customMarks[customMark];
    return <Mark size={size} className={className} />;
  }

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
