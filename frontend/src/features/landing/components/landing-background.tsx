"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { GradientWaves } from "@/features/landing/components/gradient-waves";

export function LandingBackground() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === "dark";

  return (
    <div className="fixed inset-0 -z-10">
      <GradientWaves
        horizonColor={isDark ? "#05060A" : "#F7F8FC"}
        waveColor={isDark ? "#6440E0" : "#7C5CFC"}
        crestColor={isDark ? "#8FC9FF" : "#3B9EFF"}
        speed={0.35}
        amplitude={2.4}
        waveScale={0.55}
        waveRatio={0.9}
        swell={30}
        turbulence={18}
        tilt={1.15}
        zoom={1.0}
        height={5.5}
        fogDepth={isDark ? 26 : 24}
        detail="medium"
        brightness={isDark ? 1.6 : 1.5}
        opacity={isDark ? 0.95 : 0.95}
        mouseInteraction={true}
        parallaxStrength={0.4}
        grain={true}
        grainIntensity={0.04}
      />
    </div>
  );
}
