# Tasks: Tenancy RLS migration

Plan: [plan.md](plan.md). Format: [task template](../../templates/task.md).

### T-1: Create least-privilege database roles
- Status: Todo
- Files: `api/src/database/migrations/0001-roles.sql`, `devops/docker-compose.dev.yml`, `api/src/config/env.validation.ts`, `api/.env.example`
- Do: create `thingsvu_migrator` and `thingsvu_app` (`NOSUPERUSER NOBYPASSRLS`); add `DB_MIGRATOR_USER/PASSWORD`; app uses `DB_USER=thingsvu_app`.
- Done when: AC4 query returns false, false from the running API.
- Tests: TC-6

### T-2: Single migration runner and pooled schema
- Status: Todo · Depends on: T-1
- Files: `api/src/database/scripts/migrate.ts`, `api/src/database/migrations/0002-platform.ts`, `0003-tenant-tables.ts`, `0004-telemetry.ts`, `api/package.json`
- Do: Umzug with SequelizeStorage in `app.migrations`; tables per design; policies from the RLS template; grants for the app role; `migrate` npm script.
- Done when: fresh DB migrates with no errors; `\d+` shows RLS enabled and forced on every tenant table.
- Tests: TC-8

### T-3: Tenant transaction helper and isolation tests
- Status: Todo · Depends on: T-2
- Files: `api/src/database/tenant-transaction.ts`, `api/src/database/tenant-transaction.spec.ts`, `api/test/rls-isolation.e2e-spec.ts`
- Do: implement helper per design; integration tests against real Postgres (compose service).
- Done when: TC-1 to TC-5 pass.
- Tests: TC-1, TC-2, TC-3, TC-4, TC-5

### T-4: Update models to pooled schema
- Status: Todo · Depends on: T-2
- Files: `api/src/database/models/**`, `api/src/database/database.module.ts`
- Do: add `tenantId` attribute, composite keys, schema `app`; remove schema-registration comment and workaround.
- Done when: `pnpm --filter api build` passes.

### T-5: Move services onto the helper
- Status: Todo · Depends on: T-3, T-4
- Files: `api/src/tenancy/*`, `api/src/tenants/*`, `api/src/users/users.service.ts`, `api/src/device-profiles/device-profiles.service.ts`, `api/src/devices/*.service.ts`, `api/src/ingestion/*`, `api/src/telemetry/telemetry.repository.ts`
- Do: drop `schemaName` from `TenantContext`; replace `Model.schema(...)` and `"${schema}"` SQL with `withTenantTransaction`; tenant provisioning inserts a row only.
- Done when: all unit tests and `test:e2e` pass.
- Tests: TC-9

### T-6: Re-seed demo data
- Status: Todo · Depends on: T-5
- Files: `api/src/database/scripts/seed-demo.ts`
- Done when: seed then e2e passes on a fresh DB.

### T-7: CI guards
- Status: Todo · Depends on: T-2
- Files: `api/eslint.config.mjs` (no-restricted-syntax for `.schema(` on models), `scripts/check-rls-policies.sql` or test, CI workflow
- Done when: TC-7 and TC-8 fail the build on a deliberate violation.
- Tests: TC-7, TC-8

### T-8: Remove schema-per-tenant code and schemas
- Status: Todo · Depends on: T-5, T-6
- Files: delete `api/src/database/schema-migrator*.ts`, `pg-schema-storage*.ts`, `scripts/migrate-tenants.ts`, `scripts/migrate-control.ts`, `migrations/control/`, `migrations/tenant/`
- Do: take `pg_dump`, verify restore, then `DROP SCHEMA tenant_* CASCADE` and old `control` objects.
- Done when: AC7; grep for `schemaName` in `api/src` returns nothing.

### T-9: Benchmark RLS on telemetry
- Status: Todo · Depends on: T-5
- Do: insert and range-query benchmark with and without RLS at Phase 1 forecast rate; record results in this folder.
- Done when: results file committed; regressions above 20% raised as an issue.
