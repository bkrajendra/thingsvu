# ADR-008: Web console in React, Tailwind and shadcn/ui on Base UI, rebuilt from scratch

## Status
Accepted (2026-12-07). Visual design and component inventory follow in a separate UI design spec (spec v2.2 §26 item 13).

## Context
The Phase 1.1 Angular console covers a small slice and is built around the old schema-per-tenant flow. The owner chose a full React rewrite rather than a migration.

## Decision
- React + TypeScript + Vite SPA in `apps/web`, served as static assets for every tenant host.
- Tailwind CSS v4 with CSS-variable tokens (tenant branding: primary colour, logo, radius).
- shadcn/ui components generated with the Base UI primitive option, owned in `packages/ui`.
- TanStack Router, TanStack Query, TanStack Table; React Hook Form + Zod schemas shared with `packages/contracts`.
- Apache ECharts for dashboards, uPlot for dense series if needed; MapLibre GL for maps; Zustand only for shared transient client state.
- Vitest + Testing Library, Playwright, axe in CI. Target WCAG 2.2 AA.
- Browser talks only to the BFF (cookie) and the real-time gateway (authenticated WebSocket).
- Angular code in `web/` is reference only and is removed once the React console reaches parity for pilot screens.

## Alternatives considered
- Keep Angular: owner decision against.
- Next.js: SSR adds a Node runtime per request and complicates the BFF/static split; not needed for an authenticated console.
- MUI / Ant Design: heavier, harder to brand per tenant than owned shadcn code.

## Consequences
- No reuse of Angular components; API behaviour is the only carry-over.
- Component code is owned and must be maintained, not upgraded as a dependency.

## References
- docs/05-features/web-console/spec.md
- Spec v2.2 §15.1, §15.5
