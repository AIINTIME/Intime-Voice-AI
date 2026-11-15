# Two hosts, one app

One Next.js app serves two sites. `src/proxy.ts` decides by the request's host.

| Host | What lives there |
|---|---|
| `hiandhello.ai` (website) | `/`, `/pricing`, `/about`, `/security`, `/contact-sales`, `/use-cases/*`, `/privacy`, `/terms`, `/cookies`, `/refund-policy`, `/cert-in`, `/dpdp`, plus `robots.txt`, `sitemap.xml`, `llms.txt`. The only host with Google Tag Manager and the cookie banner. |
| `app.hiandhello.ai` (product) | `/login`, `/signup`, `/logout`, `/coming-soon`, and every page behind login (`/dashboard`, `/calls`, `/agent-studio`, `/settings`, ...). No tracking. Every response carries `X-Robots-Tag: noindex`, and `robots.txt` disallows everything. |

Crossing over is automatic and uses permanent redirects: a product URL typed on the website host (`/login`, `/dashboard/...`) goes to the app host, and a website URL typed on the app host (`/pricing`, `/privacy`) goes to the website. `/` on the app host goes to `/dashboard`, which sends signed-out visitors to `/login`. `/book-a-demo` (an old link) goes to `/contact-sales` on the website.

## Check it locally

**Everyday work needs no setup.** With nothing set, `npm run dev` serves everything from one host: `http://localhost:3000` shows the website and the app together, as before.

**To check the production split**, set both variables in `frontend/.env.local`, restart `npm run dev`, and open the two hosts. `*.localhost` points at your own machine in Chrome, Edge and Firefox, so `/etc/hosts` stays untouched.

```
NEXT_PUBLIC_SITE_URL=http://hiandhello.localhost:3000
NEXT_PUBLIC_APP_URL=http://app.hiandhello.localhost:3000
```

- `http://hiandhello.localhost:3000` is the website. Its Log in, Sign up and Get Started buttons open `app.hiandhello.localhost:3000`.
- `http://app.hiandhello.localhost:3000/login` is the product. The logo and close button on the login page return to the website.
- Plain `http://localhost:3000` still works in split mode and shows both, so you can compare.
- Google Tag Manager does not load on localhost (or any IP). To test it, run `localStorage.setItem('hh_gtm','1')` in the console on a website page and reload. It never loads on a host that starts with `app.`.

## The installable app (PWA)

Only the product is installable; the website is not. The manifest (`/manifest.webmanifest`), service worker (`/sw.js`) and `offline.html` exist on the app host only: the proxy 404s them on the website host, and the website's pages never link or register them. A browser installs a web app from the host it belongs to, so the website footer's **Install app** button cannot install anything itself. It opens a dialog that explains the install and links to `https://app.hiandhello.ai/install`, where the real install prompt (or, on iPhone, Safari and Firefox, the steps that browser has) is shown.

The service worker is deliberately minimal and changes nothing about how the app works. It caches nothing but `offline.html`, and its only job is to show that page instead of the browser's error page when an app page is opened with no network. Pages, scripts and API calls always go straight to the network.

To check it locally, use the split hosts above and open `http://app.hiandhello.localhost:3000/install` in Chrome or Edge (`*.localhost` counts as a secure context, so the install prompt works without https). The icons are in `public/pwa/`.

## How a sign-in is shared between the hosts

The app keeps the login in `localStorage`, which each host has separately. When the hosts are split, signing in also sets a small `hh_auth_hint` cookie on the parent domain (`.hiandhello.ai`). It holds the role only, never a token. The website reads it to show "Get Started" instead of "Log in", and logging out clears it. The logout link carries `?return=<page>` so you land back on the page you came from.

## Deploying

Build arguments (baked in at build time, like the API URL). Both must be set for the split to switch on:

| Variable | Production value |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://hiandhello.ai` |
| `NEXT_PUBLIC_APP_URL` | `https://app.hiandhello.ai` |
| `NEXT_PUBLIC_API_URL` | `https://app.hiandhello.ai` (the app calls the API under `/api` on its own host) |

`docker-compose.yml` passes them from `FRONTEND_SITE_URL`, `FRONTEND_APP_URL` and `FRONTEND_API_URL`, with the production values as defaults.

**DNS and TLS:** `hiandhello.ai`, `www.hiandhello.ai` and `app.hiandhello.ai` all point at the server and need certificates. Redirect `www` to the apex.

**nginx:** both server blocks send everything to the frontend container (8066) and `/api/` to the backend (8065). The website host needs `/api/` too, because the voice demo on the home page calls `/api/public/...`. Keep `/api/contact-sales` on the frontend (it is a Next route, not a backend route). Pass the host through so the proxy can tell the sites apart:

```nginx
server {
    server_name hiandhello.ai www.hiandhello.ai app.hiandhello.ai;   # one block per host works too
    # ... listen 443 ssl; certificates ...

    location = /api/contact-sales { proxy_pass http://127.0.0.1:8066; include proxy_params; }
    location /api/                { proxy_pass http://127.0.0.1:8065; include proxy_params; }
    location /                    { proxy_pass http://127.0.0.1:8066; include proxy_params; }
}
# proxy_params must include:
#   proxy_set_header Host $host;
#   proxy_set_header X-Forwarded-Host $host;
#   proxy_set_header X-Forwarded-Proto $scheme;
```

The backend's CORS is currently `allow_origins=["*"]` (see `backend/app/main.py`), so the app host can call the API from either host. Tighten it to the two origins before launch.

**The old host:** `hiandhello.si` is retired. Take it out of the nginx `server_name` list, or 301 it to `hiandhello.ai` if old links matter.
