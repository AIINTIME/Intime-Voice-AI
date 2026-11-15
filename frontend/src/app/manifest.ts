import type { MetadataRoute } from "next";

/**
 * Web app manifest for the PRODUCT (app.hiandhello.ai), not the public website. The proxy 404s this file on the website host, and the
 * website's pages never link it, so only the app can be installed. Starting on /dashboard sends signed-out people on to /login.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Hi & Hello",
    short_name: "Hi & Hello",
    description: "Build, run and monitor AI voice and WhatsApp agents. Hi & Hello is the AI interaction and execution OS.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    lang: "en-IN",
    background_color: "#f5faff",
    theme_color: "#10408f",
    categories: ["business", "productivity"],
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Dashboard", url: "/dashboard", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Agents", url: "/agent-studio/agents", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Calls", url: "/calls", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
  };
}
