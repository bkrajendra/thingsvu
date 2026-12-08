# Local development

Status: Current for Phase 1.1 code · Last reviewed: 2026-12-07

This describes the code as it exists today (`api/`, Angular `web/`, schema-per-tenant). Steps marked **changes with** a feature will be rewritten when that feature lands.

## Prerequisites
- Node.js 22+, pnpm 9+ (`corepack enable`)
- Docker with Compose
- About 2 GB free for Postgres, Redis and Keycloak containers

## Start
```bash
pnpm install
docker compose -f devops/docker-compose.dev.yml up -d       # Postgres + TimescaleDB, Redis
docker compose -f devops/keycloak/docker-compose.yml up -d  # Keycloak on :8081
cp api/.env.example api/.env                                # then set KEYCLOAK_CLIENT_SECRET
```

`APP_BASE_URL` and `WEB_BASE_URL` must use the tenant host (`http://demo.localhost:3000`, `http://demo.localhost:4200`). Plain `localhost` breaks the login round trip with "OAuth state mismatch".

## Keycloak realm (first time)
1. Open `http://localhost:8081`, log in with the admin credentials from `devops/keycloak/docker-compose.yml`.
2. Create realm `thingsvu` and confidential client `thingsvu` with redirect URI `http://demo.localhost:3000/api/v1/auth/callback`, web origin `http://demo.localhost:4200`, standard flow on.
3. Copy the client secret into `api/.env`.

## Database and seed
```bash
pnpm --filter api run migrate:control     # changes with tenancy-rls-migration (single `migrate`)
pnpm --filter api run keycloak:bootstrap  # changes with tenant-access-control (no tenant_id mapper)
pnpm --filter api run seed:demo           # prints a demo device token once; demo admin user
```

## Run
```bash
pnpm --filter api start:dev   # http://localhost:3000, Swagger at /api/docs
pnpm --filter web start       # http://localhost:4200, open http://demo.localhost:4200
```

Send test telemetry (Phase 1.1 endpoint, replaced by `device.iotcloud.com/v1/telemetry` in telemetry-ingestion):
```bash
curl -X POST http://demo.localhost:3000/api/v1/device/telemetry \
  -H "Content-Type: application/json" -H "X-Device-Token: <token from seed>" \
  -d '{"values":{"temp":23.4}}'
```

## Tests
```bash
pnpm --filter api test
pnpm --filter api run test:e2e
```
Backend tests hit real Postgres, Redis and Keycloak; keep the containers running. Use `npx jest --runInBand` from `api/` if many tests time out on a small machine.

## Device firmware bring-up
`device/DeviceESPS3` reads Wi-Fi and token values from `include/secrets.h`, which is gitignored. Copy `include/secrets.example.h` to `include/secrets.h` and fill it locally. Never commit it.

## Target dev stack (target)
Compose will add Mosquitto 2.1, NATS (JetStream, R1), MinIO and the Grafana stack as the matching features start. See [deployment-architecture](../01-architecture/deployment-architecture.md).
