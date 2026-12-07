# api/AGENTS.md

NestJS 11 + Sequelize backend: BFF, tenant, user and device APIs, Phase 1.1 HTTP ingest. Moves to `apps/api` during tenancy-rls-migration.

## State
This code still uses schema-per-tenant. It is being migrated, not extended:
- Do not add modules, tables or endpoints until `docs/05-features/tenancy-rls-migration` T-5 is done, unless the task is part of that feature or tenant-access-control.
- Do not add new uses of `Model.schema(`, `"${schema}"` SQL, `TenantContext.schemaName` or the Keycloak `tenant_id` claim.

## Rules
- Tenant data access only through `withTenantTransaction` (after migration T-3).
- Guards run in this order: session → tenant selector → membership → roles (tenant-access-control).
- Device ingest code here (`src/ingestion`) is legacy tier C; new device endpoints go to `apps/http-ingestion-adapter`.
- Env vars: add to `src/config/env.validation.ts`, `.env.example` and `docs/07-operations/configuration.md` together.

## Test
```bash
pnpm --filter api test
pnpm --filter api run test:e2e
```
Tests need Postgres, Redis and Keycloak from `devops/`.
