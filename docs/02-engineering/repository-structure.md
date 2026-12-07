# Repository structure

Status: Accepted (target) · Source: spec v2.2 §17 · Last reviewed: 2026-12-07

## Target layout

```text
thingsvu/
├── AGENTS.md                 # canonical agent instructions
├── CLAUDE.md                 # points to AGENTS.md
├── README.md
├── apps/
│   ├── api/                  # NestJS REST API + BFF
│   ├── mqtt-ingestion-adapter/
│   ├── http-ingestion-adapter/
│   ├── telemetry-worker/
│   ├── command-worker/       # includes broker-sync initially
│   ├── rules-worker/
│   ├── notification-worker/
│   ├── realtime-gateway/
│   ├── ota-worker/
│   ├── web/                  # React console
│   └── mobile/               # later
├── packages/
│   ├── contracts/            # DTO schemas, event + device protocol schemas (source for 04-contracts)
│   ├── database/             # withTenantTransaction, migrations runner, Sequelize setup
│   ├── domain/               # shared domain modules imported by apps
│   ├── authorization/
│   ├── ingest-core/          # validation, normalisation, JetStream publish shared by both adapters
│   ├── observability/
│   ├── ui/                   # shadcn/ui (Base UI) components
│   ├── config/               # eslint, tsconfig, prettier
│   └── test-utils/           # fixtures, device simulator
├── infrastructure/
│   ├── kubernetes/           # Kustomize base + overlays (dev, pilot)
│   ├── mqtt-broker/          # Mosquitto config, Dynamic Security bootstrap
│   ├── nats/                 # streams and consumers as code
│   ├── identity/             # Keycloak realm export (no secrets)
│   ├── database/             # roles, backup config
│   ├── cloudflare/           # DNS and edge rules as code
│   └── scripts/
├── site/                     # public marketing site (Cloudflare Workers assets)
├── brand/                    # brand source files (not deployed)
└── docs/
```

## Current state (Phase 1.1) and migration

| Today | Target | When |
|---|---|---|
| `api/` (NestJS, schema-per-tenant) | `apps/api/` + `packages/domain`, `packages/database` | During `tenancy-rls-migration` |
| `web/` (Angular 22) | Deleted after `apps/web` (React) reaches the Phase 0 console scope | Web console feature |
| `devops/` (compose files) | `infrastructure/` + `infrastructure/compose/` for local dev | When the second process role is created |
| `device/DeviceESPS3/` (bring-up sketch) | Firmware lives in `bkrajendra/thingsvu-node`; keep only a device simulator here | Phase 1 |

Do not create empty folders for future apps. Create an app folder when its feature starts, with its own `AGENTS.md`.

## Workspace rules

- Apps depend on packages; packages never depend on apps.
- `packages/contracts` has no runtime dependency on Nest or React.
- Run tasks with `pnpm --filter <name>`. Turborepo is optional; add it only when build times justify it.
