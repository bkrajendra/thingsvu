# ThingsVU

Multi-tenant IoT cloud platform: device registry and provisioning, MQTT and HTTPS device ingestion, telemetry storage, device state and commands, rules and alerts, OTA, and a web console. The first hardware client is the ThingsVU Node (ESP32-S3).

## Status
The repository holds the **Phase 1.1** slice: NestJS BFF (`api/`), Angular console (`web/`, retired), schema-per-tenant PostgreSQL + TimescaleDB, Keycloak login, HTTP device ingest with access tokens.

The accepted target architecture (spec v2.2) is documented in [`docs/`](docs/README.md). Phase 0 starts by migrating this code to pooled PostgreSQL with RLS ([tenancy-rls-migration](docs/05-features/tenancy-rls-migration/spec.md)) and the new tenant access chain ([tenant-access-control](docs/05-features/tenant-access-control/spec.md)).

## Where to look
| Need | Go to |
|---|---|
| Product scope and roadmap | [docs/00-product](docs/00-product/) |
| Architecture | [docs/01-architecture](docs/01-architecture/) |
| Decisions (binding) | [docs/06-decisions](docs/06-decisions/README.md) |
| Device and API contracts | [docs/04-contracts](docs/04-contracts/README.md) |
| What to build next | [docs/05-features](docs/05-features/README.md) |
| Run it locally | [docs/07-operations/local-development.md](docs/07-operations/local-development.md) |
| Agent and contributor rules | [AGENTS.md](AGENTS.md) |

## Quick start
```bash
pnpm install
docker compose -f devops/docker-compose.dev.yml up -d
docker compose -f devops/keycloak/docker-compose.yml up -d
cp api/.env.example api/.env   # set KEYCLOAK_CLIENT_SECRET
```
Then follow [local development](docs/07-operations/local-development.md) for realm setup, seed and run.

## Repository layout
```text
api/        NestJS 11 backend (Phase 1.1, being migrated)
web/        Angular 22 console (retired, reference only)
device/     ESP32-S3 bring-up sketch (firmware lives in thingsvu-node)
devops/     Local Compose files
docs/       Source of truth: product, architecture, contracts, features, ADRs, operations
site/       Marketing site thingsvu.com (Cloudflare Workers static assets)
brand/      Brand source files (not deployed)
```
