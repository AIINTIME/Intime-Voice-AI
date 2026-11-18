/** The public website's pages (static HTML in public/landing), by the clean URL they are served at. */
const PAGES = {
  "/": "index",
  "/pricing": "pricing",
  "/security": "security",
  "/contact-sales": "contact-sales",
  "/about": "about",
  "/privacy": "privacy",
  "/terms": "terms",
  "/cookies": "cookies",
  "/refund-policy": "refund-policy",
  "/cert-in": "cert-in",
  "/dpdp": "dpdp",
  "/use-cases": "use-cases",
  "/use-cases/collections": "use-case-collections",
  "/use-cases/appointment-booking": "use-case-appointment-booking",
  "/use-cases/order-status": "use-case-order-status",
  "/ai-agent-studio": "ai-agent-studio",
  "/omnichannel": "omnichannel",
  "/implementation": "implementation",
  "/integrations-workflows": "integrations-workflows",
} as const;

export const LANDING_PAGES: Record<string, string> = PAGES;

/**
 * When each page's content last changed in a way a reader or a search engine would care about (YYYY-MM-DD). It becomes <lastmod> in
 * sitemap.xml. UPDATE THE DATE when you change a page's text; leave it alone for typo or styling fixes, because search engines
 * learn to ignore a lastmod that moves when nothing changed. A new page will not compile until it has a date here.
 */
export const LANDING_LASTMOD = {
  "/": "2026-11-17",
  "/pricing": "2026-11-15",
  "/security": "2026-11-15",
  "/contact-sales": "2026-11-15",
  "/about": "2026-11-15",
  "/privacy": "2026-11-15",
  "/terms": "2026-11-07",
  "/cookies": "2026-11-15",
  "/refund-policy": "2026-11-15",
  "/cert-in": "2026-11-15",
  "/dpdp": "2026-11-07",
  "/use-cases": "2026-11-15",
  "/use-cases/collections": "2026-11-15",
  "/use-cases/appointment-booking": "2026-11-15",
  "/use-cases/order-status": "2026-11-15",
  "/ai-agent-studio": "2026-11-16",
  "/omnichannel": "2026-11-17",
  "/implementation": "2026-11-18",
  "/integrations-workflows": "2026-11-18",
} as const satisfies Record<keyof typeof PAGES, string>;

/** Reverse map: file name -> clean URL. */
export const LANDING_PATH_BY_FILE: Record<string, string> = Object.fromEntries(
  Object.entries(LANDING_PAGES).map(([path, file]) => [file, path]),
);
