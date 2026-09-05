# Production UI Upgrade Notes

## What changed
- Standardized the application shell around a restrained enterprise SaaS visual language.
- Reworked the sidebar spacing, active states, collapse control, borders, typography, and dark-mode treatment.
- Reworked the top bar hierarchy and utility controls for clearer page context and account actions.
- Replaced heavy neumorphic/glass surfaces with lighter, consistent panel primitives.
- Standardized primary, secondary, and ghost button treatments.
- Standardized feature toolbars and section navigation across Agent Studio, Evaluations, Integrations, Developers, Second Brain, Widgets, and Calls.
- Reduced dashboard visual noise by removing competing grid/gradient treatments and heavy card borders.
- Added application-level focus-visible states, selection styling, refined scrollbars, and reusable panel/input utilities.
- Preserved existing routes, API calls, state/data behavior, feature components, and dark mode.

## Validation
- `tsc --noEmit`: passes.
- Full repository ESLint still reports pre-existing React 19 rules in unrelated feature logic (for example synchronous state updates in effects, Date.now during render, and render-time ref mutation).
- `next build` could not be fully executed in the sandbox because Next attempted to download its platform SWC binary from npm and external network access is disabled.

## Recommended install
Do not copy `node_modules` between machines. From the frontend directory run:

```bash
npm install
npm run dev
```

For production verification:

```bash
npm run build
npm start
```

## Security / packaging
The returned ZIP intentionally excludes `.env`, `node_modules`, `.next`, build output, and local caches. Use `.env.local.example` to recreate local environment values.
