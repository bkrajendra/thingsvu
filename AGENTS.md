# AGENTS.md

Canonical instructions for any coding agent (Claude Code, Copilot, Cursor, Codex) and for human contributors. Agent-specific files such as `CLAUDE.md` only point here. Folders may have their own smaller `AGENTS.md`; the closest one adds to this file and never overrides an accepted ADR.

## Project overview
ThingsVU Cloud is a multi-tenant IoT platform: device registry and provisioning, MQTT and HTTPS ingestion, telemetry storage, device state and commands, rules and alerts, OTA, and a web console. The first hardware client is the ThingsVU Node (ESP32-S3) from `bkrajendra/thingsvu-node`.

Today the repo holds the Phase 1.1 slice (`api/` NestJS, `web/` Angular, schema-per-tenant). The accepted target is in `docs/`. The first work is migrating Phase 1.1 to that target.

## Documentation is the source of truth
Read in this order before changing code:
1. `docs/README.md` for the map and precedence rules.
2. `docs/06-decisions/` (ADRs). An accepted ADR is binding.
3. `docs/04-contracts/` for anything crossing a boundary.
4. The feature folder in `docs/05-features/<feature>/` you are working on.
5. The relevant `docs/01-architecture`, `docs/02-engineering` and `docs/03-domain` docs.

Precedence when docs disagree: accepted ADR > contracts > architecture > domain > feature docs > archive. `docs/archive/` is history, never a requirement.

## Non-negotiable rules
- Tenant data is pooled PostgreSQL with RLS. All tenant queries run inside `withTenantTransaction`. Never use `Model.schema(...)`, `search_path` or per-tenant schemas (ADR-002).
- A user's tenant comes from host or `X-Tenant-Slug` lookup plus an active membership. A device's tenant comes only from its credential. Never trust `tenant_id` from a body, query, topic, payload or token claim (ADR-006, ADR-007).
- Device ingest ACK is sent only after JetStream accepts the event; consumers are idempotent (ADR-005).
- MQTT code uses standard MQTT only; broker-specific logic lives only in `broker-sync` (ADR-004).
- The browser never holds access tokens, NATS or MQTT credentials (ADR-007, ADR-008).
- No new Angular code. New UI is React in `apps/web` (ADR-008).
- Never commit secrets. `device/**/include/secrets.h`, `.env` files and `docs/secrets/` are local only.
- No tenant or device ids as Prometheus labels or Loki index labels (ADR-011).

## Workflow
1. Find the feature folder. If none exists, ask for one or write `spec.md` from `docs/templates/feature-spec.md` and stop for review.
2. Read its `spec.md`, `design.md`, `plan.md`, `tasks.md`, `test-cases.md`.
3. Check the ADRs and contracts it touches.
4. Pick the next unblocked task in `tasks.md`; mark it In progress.
5. If a contract must change, change `docs/04-contracts` first, with a version bump where required.
6. Write or update the tests named in the task (test IDs from `test-cases.md` in test names).
7. Implement the smallest change that passes them.
8. Run lint, type check and the affected tests.
9. Update the task status in `tasks.md` and the task board in `docs/05-features/README.md`, plus any doc the change made stale.
10. If you had to deviate from a design or ADR, stop and propose a new ADR or a design change instead of coding around it.
11. Summarise what changed, what was tested and what was not.

## Code quality
- TypeScript strict. No `any` without a comment explaining why.
- Validate all external input (DTOs with class-validator in Nest, Zod in shared contracts).
- Errors: typed domain errors mapped to HTTP problem responses (see `docs/02-engineering/api-guidelines.md`).
- Structured logs, no secrets or full device payloads in logs.
- Tests next to code (`*.spec.ts`); integration tests use real PostgreSQL via Compose, not mocks, for SQL and RLS.
- Keep modules inside their boundary (`docs/01-architecture/component-architecture.md`).

## Commands (current)
```bash
pnpm install
docker compose -f devops/docker-compose.dev.yml up -d
pnpm --filter api run lint
pnpm --filter api test
pnpm --filter api run test:e2e
```
Full setup: `docs/07-operations/local-development.md`.

## Documentation maintenance
- Same change, same PR: code that alters behaviour updates the doc that describes it.
- New decision that is hard to reverse → new ADR from `docs/templates/adr-template.md`.
- Superseding an ADR: new ADR, old one marked `Superseded by ADR-NNN`.
- Do not create empty placeholder docs or folders.

## Restrictions
- Do not push to `main` or rewrite shared history without explicit approval.
- Do not add dependencies with non-OSI licences (BSL, SSPL, commercial) without an ADR.
- Do not change RLS policies, DB roles, auth guards or credential handling without updating the matching tests and docs.
- Do not touch `site/` (marketing site) or `brand/` unless the task is about them.
