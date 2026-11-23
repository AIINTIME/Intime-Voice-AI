# Mockup Data

Every piece of frontend mock / sample data lives in this folder. Do not define mock data inside components or pages.

- `app/<feature>/*.ts` — mock data for the signed-in app. Import with the `@mock/*` alias, e.g. `import { clients } from "@mock/calls/calls"`.
- `landing/*.json` — copy and sample data for the static marketing pages in `public/landing` (home + pricing). Served read-only at `/mockup-data/<name>` by `src/app/mockup-data/[name]/route.ts`, so `landing/pricing.json` is `/mockup-data/pricing`.
