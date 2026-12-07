# Coding standards

Status: Accepted · Last reviewed: 2026-12-07 · Applies to: all TypeScript (backend, frontend, tools)

## Language and tooling

- TypeScript `strict: true`, no `any` except at validated boundaries (then narrow immediately). Node.js 22 LTS. pnpm workspaces.
- ESLint + Prettier configs from `packages/config`; CI fails on lint errors.
- ESM for new packages. Existing CommonJS (`api/`) may stay until its migration task.

## Naming

| Item | Convention | Example |
|---|---|---|
| Files | kebab-case, suffix by kind | `device-credentials.service.ts`, `claim-device.dto.ts` |
| Classes, types | PascalCase | `DeviceContext` |
| Functions, variables | camelCase | `resolveDeviceContext` |
| Constants | UPPER_SNAKE | `MAX_BATCH_EVENTS` |
| DB tables/columns | snake_case, plural tables | `device_credentials.not_after` |
| REST paths | kebab-case plural nouns | `/api/v1/device-models` |
| JSON fields (API, events, device payloads) | snake_case | `event_time`, `command_id` |
| NATS subjects | `iot.<kind>.v<major>.<tenant>.<device>` | `iot.telemetry.v1.{t}.{d}` |
| Domain vocabulary | Exactly as in [terminology](../00-product/terminology.md) | `DeviceModel`, not `DeviceProfile` |

## NestJS structure

- One folder per domain module: `module.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `dto/`, `entities/` (Sequelize models), `events/`, `*.spec.ts`.
- Controllers: transport only (validate DTO, read context, call service, map result). No business logic, no DB access.
- Services: business rules, call repositories inside `withTenantTransaction`. Services receive `TenantContext`/`DeviceContext` as an argument, never read request objects.
- Repositories: only place with Sequelize calls or SQL. Every method takes the transaction.
- Constructor injection via Nest DI; no service locators; no module-level mutable state.
- A module calls another module only through its exported service. No cross-module table access.
- Process roles live in `apps/<role>/src/main.ts` and import modules; they do not contain domain logic.

## Error handling

- Throw typed domain errors (`DomainError` subclasses with a stable `code`, e.g. `DEVICE_NOT_ACTIVE`). A global filter maps them to the API error format in [api-guidelines](api-guidelines.md). Never leak stack traces or SQL errors to clients.
- Distinguish: validation (400/422), authentication (401), authorization (403 or non-enumerating 404), conflict (409), quota (429), dependency unavailable (503). Unknown errors are 500 and logged once with the correlation id.
- Message consumers: transient errors NAK with backoff; permanent errors (validation, unknown device) go to quarantine with a reason code; never ACK a message whose work did not commit.
- External calls always have a timeout. Retries use bounded exponential backoff with jitter and are only applied to idempotent operations.
- Do not swallow errors. Do not log-and-rethrow at every layer; log once at the boundary.

## Code organisation principles

- Prefer the smallest change that satisfies the spec. No speculative abstractions or generic "base" frameworks.
- No new runtime dependency without a line in the PR explaining why an existing package or a few lines of code do not suffice; licence must be OSI-approved and compatible.
- Pure functions for validation and mapping so they unit-test without Nest.
- Time: inject a clock; store and transmit UTC ISO 8601 with milliseconds; display in the user's zone (default Asia/Kolkata).
- IDs: UUID v7 for new rows where ordering helps (events, commands), UUID v4 otherwise; never expose sequential IDs.
- Feature flags only for staged rollout of risky paths; remove after rollout.

## Frontend (React) specifics

Rules (repeated in `apps/web/AGENTS.md` once that app exists): function components, TanStack Query for server state, TanStack Router for routes and URL state, shadcn/ui components on Base UI owned in `packages/ui`, Tailwind tokens only (no ad-hoc colours), forms with React Hook Form + Zod schemas from `packages/contracts`.
