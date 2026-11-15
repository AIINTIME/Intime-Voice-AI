import { APP_PATH_PREFIXES } from "@/lib/hosts";

/**
 * Service worker for the installed app. Deliberately minimal so nothing about how the app works changes:
 *  - it never caches pages, scripts, API responses or anything else;
 *  - the only thing it does is show /offline.html instead of the browser's error page when an APP page is opened with no network.
 * The proxy 404s this file on the website host and the website never registers it. It is generated here (not a static file) so the
 * list of app paths stays the single one in lib/hosts.ts.
 */
const SOURCE = `/* Hi & Hello app service worker. Offline page only; no caching of pages, scripts or API calls. */
const CACHE = "hh-offline-v1";
const OFFLINE = "/offline.html";
const APP_PREFIXES = ${JSON.stringify([...APP_PATH_PREFIXES, "/install"])};
const isAppPath = (p) => p === "/" || APP_PREFIXES.some((x) => p === x || p.startsWith(x + "/"));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("hh-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.mode !== "navigate") return; // everything that is not opening a page goes straight to the network, untouched
  if (!isAppPath(new URL(req.url).pathname)) return;
  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || Response.error())));
});
`;

export function GET() {
  return new Response(SOURCE, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
