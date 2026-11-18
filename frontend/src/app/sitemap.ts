import type { MetadataRoute } from "next";
import { LANDING_LASTMOD, LANDING_PAGES } from "@/lib/landing-pages";
import { SITE_URL } from "@/lib/site";

// Every public page comes from LANDING_PAGES (so a new page cannot be forgotten here) and takes its <lastmod> from LANDING_LASTMOD.
// App routes are on the app host, behind login and noindex, so they are not listed.
type Freq = "weekly" | "monthly" | "yearly";
const HOW: Record<string, { priority: number; changeFrequency: Freq }> = {
  "/": { priority: 1, changeFrequency: "weekly" },
  "/pricing": { priority: 0.8, changeFrequency: "monthly" },
  "/use-cases": { priority: 0.8, changeFrequency: "monthly" },
  "/use-cases/collections": { priority: 0.7, changeFrequency: "monthly" },
  "/use-cases/appointment-booking": { priority: 0.7, changeFrequency: "monthly" },
  "/use-cases/order-status": { priority: 0.7, changeFrequency: "monthly" },
  "/ai-agent-studio": { priority: 0.8, changeFrequency: "monthly" },
  "/omnichannel": { priority: 0.8, changeFrequency: "monthly" },
  "/implementation": { priority: 0.8, changeFrequency: "monthly" },
  "/integrations-workflows": { priority: 0.8, changeFrequency: "monthly" },
  "/security": { priority: 0.7, changeFrequency: "monthly" },
  "/contact-sales": { priority: 0.7, changeFrequency: "yearly" },
  "/about": { priority: 0.6, changeFrequency: "yearly" },
};
const LEGAL = { priority: 0.3, changeFrequency: "yearly" } as const;

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.keys(LANDING_PAGES).map((path) => ({
    url: path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`,
    lastModified: LANDING_LASTMOD[path as keyof typeof LANDING_LASTMOD],
    ...(HOW[path] ?? LEGAL),
  }));
}
