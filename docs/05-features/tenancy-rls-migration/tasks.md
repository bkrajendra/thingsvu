# Tasks: Tenancy RLS migration

Plan: [plan.md](plan.md). Format: [task template](../../templates/task.md).

### T-1: Create least-privilege database roles
- Status: Done
- Files: `api/src/database/migrations/0001-roles.sql`, `devops/docker-compose.dev.yml`, `api/src/config/env.validation.ts`, `api/.env.example`
- Do: create `thingsvu_migrator` and `thingsvu_app` (`NOSUPERUSER NOBYPASSRLS`); add `DB_MIGRATOR_USER/PASSWORD`; app uses `DB_USER=thingsvu_app`.
- Done when: AC4 query returns false, false from the running API.
- Tests: TC-6
- Result: `api/src/database/bootstrap.ts` + `db:bootstrap` script create the roles (needs superuser, so a script rather than a migration). Verified by TC-6.

### T-2: Single migration runner and pooled schema
- Status: Done · Depends on: T-1
- Files: `api/src/database/scripts/migrate.ts`, `api/src/database/migrations/0002-platform.ts`, `0003-tenant-tables.ts`, `0004-telemetry.ts`, `api/package.json`
- Do: Umzug with SequelizeStorage in `app.migrations`; tables per design; policies from the RLS template; grants for the app role; `migrate` npm script.
- Done when: fresh DB migrates with no errors; `\d+` shows RLS enabled and forced on every tenant table.
- Tests: TC-8
- Result: `migrate` script, migrations `0001-platform`, `0002-tenant-tables`, `0003-telemetry`, history in `app.migrations`. TimescaleDB compression refuses RLS tables, so telemetry uses a tenant-filtered view (ADR-013, Accepted).

### T-3: Tenant transaction helper and isolation tests
- Status: Done · Depends on: T-2
- Files: `api/src/database/tenant-transaction.ts`, `api/src/database/tenant-transaction.spec.ts`, `api/test/rls-isolation.e2e-spec.ts`
- Do: implement helper per design; integration tests against real Postgres (compose service).
- Done when: TC-1 to TC-5 pass.
- Tests: TC-1, TC-2, TC-3, TC-4, TC-5
- Result: `withTenantTransaction` + `TenantDb` service; `tenant-transaction.spec.ts` covers TC-1 to TC-5, TC-10, TC-11.

### T-4: Update models to pooled schema
- Status: Done · Depends on: T-2
- Files: `api/src/database/models/**`, `api/src/database/database.module.ts`
- Do: add `tenantId` attribute, composite keys, schema `app`; remove schema-registration comment and workaround.
- Done when: `pnpm --filter api build` passes.
- Result: All models in schema `app` with `tenantId`; `registerModels()`.

### T-5: Move services onto the helper
- Status: Done · Depends on: T-3, T-4
- Files: `api/src/tenancy/*`, `api/src/tenants/*`, `api/src/users/users.service.ts`, `api/src/device-profiles/device-profiles.service.ts`, `api/src/devices/*.service.ts`, `api/src/ingestion/*`, `api/src/telemetry/telemetry.repository.ts`
- Do: drop `schemaName` from `TenantContext`; replace `Model.schema(...)` and `"${schema}"` SQL with `withTenantTransaction`; tenant provisioning inserts a row only.
- Done when: all unit tests and `test:e2e` pass.
- Tests: TC-9
- Result: All services use `TenantDb`; 74 unit + 2 e2e tests pass against `thingsvu_test` as `thingsvu_app`; live HTTP ingest checked.

### T-6: Re-seed demo data
- Status: Done · Depends on: T-5
- Files: `api/src/database/scripts/seed-demo.ts`
- Done when: seed then e2e passes on a fresh DB.
- Result: `seed:demo` seeds pooled tables.

### T-7: CI guards
- Status: Done · Depends on: T-2
- Files: `api/eslint.config.mjs` (no-restricted-syntax for `.schema(` on models), `scripts/check-rls-policies.sql` or test, CI workflow
- Done when: TC-7 and TC-8 fail the build on a deliberate violation.
- Tests: TC-7, TC-8
- Result: ESLint `no-restricted-syntax` blocks `.schema(` and `search_path` (TC-7); `schema-policy.spec.ts` checks RLS coverage (TC-8). Both run in `.github/workflows/api-ci.yml` on every push to `main` and every PR (2026-12-08).

### T-8: Remove schema-per-tenant code and schemas
- Status: In progress · Depends on: T-5, T-6
- Files: delete `api/src/database/schema-migrator*.ts`, `pg-schema-storage*.ts`, `scripts/migrate-tenants.ts`, `scripts/migrate-control.ts`, `migrations/control/`, `migrations/tenant/`
- Do: take `pg_dump`, verify restore, then `DROP SCHEMA tenant_* CASCADE` and old `control` objects.
- Done when: AC7; grep for `schemaName` in `api/src` returns nothing.
- Result: Code removed (schema migrator, per-tenant migrations, scripts). Remaining: each existing dev database runs the upgrade steps in docs/07-operations/local-development.md (dump, drop `tenant_*` and `control`).

### T-9: Benchmark RLS on telemetry
- Status: Todo · Depends on: T-5
- Do: insert and range-query benchmark with and without RLS at Phase 1 forecast rate; record results in this folder.
- Done when: results file committed; regressions above 20% raised as an issue.
