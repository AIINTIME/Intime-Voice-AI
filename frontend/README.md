# Omni Bound (VoiceOps)

VoiceOps is a Next.js dashboard for managing AI voice-agent operations: call handling, agent building, evaluations, integrations, and campaign/support tooling for a voice AI platform.

> **Website and app on two hosts:** see [HOSTS.md](HOSTS.md) for how `hiandhello.ai` and `app.hiandhello.ai` are split, how to check it locally, and how to deploy it.

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS, custom neumorphic UI components
- **Charts / Visualization:** Recharts, `react-globe.gl`, Three.js
- **Icons:** lucide-react, simple-icons
- **Theming:** next-themes (light/dark)
- **i18n:** Custom language provider with locale JSON files (English x2, Spanish, French, German, Hindi, Bengali, Marathi, Tamil, Telugu)

## Project Structure

```
app/
  (app)/                    Route group for all authenticated dashboard pages
    dashboard/               Main KPI dashboard w/ globe, charts, recent calls
    calls/                   Contacts, call history, campaigns, SIP trunk, recordings
    agent-studio/            Agent list/editor, tools, MCPs, knowledge base, regression tests
    evaluations/             Quality analysis, compliance/audit, audit logs
    integrations/            CRM, omnichannel, telephony
    developers/               API keys, webhooks, MCP
    second-brain/            Telephone GPT, prompt/persona/template builders
    widgets/                  Email marketing, ROI/lead-cost calculators, script builder, marketplace
    campaigns/                Campaign management (kanban), customer support
    settings/                 Org/profile/security/billing/compliance settings (tabbed)
  layout.tsx, page.tsx, icon.tsx, globals.css
components/                  Feature-organized React components (agent-studio, calls, dashboard,
                              developers, evaluations, integrations, settings, widgets, ui, ...)
lib/                         Mock data modules, nav config, i18n, settings context, utils
public/data/                 Static assets (world GeoJSON for the dashboard globe)
```

## Getting Started

```bash
npm install
npm run dev
```

App runs at `http://localhost:3000`.

Other scripts:

```bash
npm run build   # production build
npm run start   # run production build
npm run lint    # eslint
```

## Key Features

- **Dashboard** — KPIs, call volume/disposition charts, interactive globe with country drill-down, provider health, recent calls table.
- **Calls** — contact management, call history, outbound campaign wizard, SIP trunk config, recordings.
- **Agent Studio** — build/configure voice agents across tabs (prompt, LLM, STT/TTS, flow, tools, routing, knowledge, extractions, call settings).
- **Evaluations** — quality analysis, compliance/audit review, audit logs.
- **Integrations** — CRM, omnichannel, and telephony connectors.
- **Developers** — API key management, webhooks, MCP configuration.
- **Second Brain** — Telephone GPT, prompt builder, persona builder, template builders.
- **Widgets** — embeddable tools (email marketing, ROI calculator, lead cost calculator, call script builder) plus a widget marketplace.
- **Campaigns & Support** — kanban-based campaign management and customer support workspace.
- **Settings** — organization, profile, security, notifications, billing/usage, data compliance, connectors/plugins, personalization, model/AI config.

## Notes

- All data is currently mocked in `lib/*-data.ts` / `lib/mock-data.ts` — no backend/API is wired up yet.
- This project runs on a modified Next.js build; see `AGENTS.md` before making framework-level changes.
