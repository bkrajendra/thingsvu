# Local development

Status: Current (pooled PostgreSQL + RLS since 2026-12-08) · Last reviewed: 2026-12-07

This describes the code as it exists today (`api/`, Angular `web/`, pooled tables with RLS). Steps marked **changes with** a feature will be rewritten when that feature lands.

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
Scripted (Linux, macOS, Git Bash): `KEYCLOAK_CLIENT_SECRET=<your-dev-secret> devops/keycloak/create-dev-realm.sh`, then put the same secret in `api/.env`. CI uses the same script. By hand:
1. Open `http://localhost:8081`, log in with the admin credentials from `devops/keycloak/docker-compose.yml`.
2. Create realm `thingsvu` and confidential client `thingsvu` with redirect URI `http://demo.localhost:3000/api/v1/auth/callback`, web origin `http://demo.localhost:4200`, standard flow on.
3. Copy the client secret into `api/.env`.

## Database and seed
```bash
pnpm --filter api run db:bootstrap        # once: roles thingsvu_app / thingsvu_migrator, extensions, schema app (needs DB_ADMIN_*)
pnpm --filter api run migrate             # as thingsvu_migrator; run after every pull that adds a migration
pnpm --filter api run keycloak:bootstrap  # realm role platform_admin; removes the old tenant_id mapper
pnpm --filter api run seed:demo           # demo tenant + domain demo.<TENANT_BASE_DOMAIN>, admin@demo.test as tenant_owner, device token printed once
```

The API connects as `thingsvu_app` (`NOSUPERUSER`, `NOBYPASSRLS`). Never point `DB_USER` at `postgres`.

### Upgrading a machine that ran Phase 1.1 (schema-per-tenant)
Phase 1.1 data was demo data only, so it is re-seeded, not copied.
```bash
docker exec iot-postgres pg_dump -U postgres -d iot_platform -Fc -f /tmp/pre-rls.dump   # keep 30 days
docker exec iot-postgres psql -U postgres -d iot_platform -c "DO \$\$ DECLARE s text; BEGIN FOR s IN SELECT nspname FROM pg_namespace WHERE nspname LIKE 'tenant\_%' OR nspname = 'control' LOOP EXECUTE format('DROP SCHEMA %I CASCADE', s); END LOOP; END \$\$;"
cp api/.env.example api/.env   # new DB_* variables; re-add KEYCLOAK_CLIENT_SECRET
pnpm --filter api run db:bootstrap && pnpm --filter api run migrate && pnpm --filter api run seed:demo
```
Demo users already in Keycloak are reused by the seed; the demo device token is reissued.

### Upgrading to tenant access control (migration 0004)
```bash
pnpm --filter api run db:bootstrap        # adds role thingsvu_rls_reader
pnpm --filter api run migrate             # 0004: users, identities, domains, memberships; backfills user_profiles, then drops it
pnpm --filter api run keycloak:bootstrap  # removes the tenant_id mapper
pnpm --filter api run seed:demo           # adds the demo.localhost domain row
```
Add `TENANT_BASE_DOMAIN`, `PLATFORM_API_HOSTS`, `TRUSTED_PROXIES` to `api/.env` (see `.env.example`). Log out and in again: old sessions carry no `userId` and get 401.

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
Backend tests hit real Postgres, Redis and Keycloak; keep the containers running. Jest's global setup recreates a separate `thingsvu_test` database from `db:bootstrap` + migrations, then tests connect as `thingsvu_app`, so they run against the real RLS policies. Overrides: `TEST_DB_ADMIN_USER`, `TEST_DB_ADMIN_PASSWORD`, `TEST_DB_NAME`. Use `npx jest --runInBand` from `api/` if many tests time out on a small machine.

The repo pins pnpm 11 (`devEngines`); the lockfile is not readable by pnpm 10.

## Device firmware bring-up
`device/DeviceESPS3` reads Wi-Fi and token values from `include/secrets.h`, which is gitignored. Copy `include/secrets.example.h` to `include/secrets.h` and fill it locally. Never commit it.

## Target dev stack (target)
Compose will add Mosquitto 2.1, NATS (JetStream, R1), MinIO and the Grafana stack as the matching features start. See [deployment-architecture](../01-architecture/deployment-architecture.md).
