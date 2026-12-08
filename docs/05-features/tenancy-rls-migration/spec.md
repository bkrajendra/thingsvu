# Feature: Tenancy RLS migration

Status: In progress · Phase: 0 · Source: spec v2.2 §8.3, §8.8 · Last reviewed: 2026-12-07

## Problem
Phase 1.1 (`api/`) stores each tenant in a `tenant_{slug}` schema, switches with `Model.schema(schemaName)` and `"${schema}".table` SQL, runs a per-tenant migration loop and connects as the `postgres` superuser. This contradicts [ADR-002](../../06-decisions/ADR-002-tenant-isolation-pooled-rls.md). No new domain module may be built until it is migrated.

## Goals
- All tenant-owned data in pooled tables in one `app` schema, protected by RLS.
- Least-privilege database roles; the application never connects as owner or superuser.
- One `withTenantTransaction` entry point for tenant data access.

## Non-goals
- User identity, memberships and the new guard chain: [tenant-access-control](../tenant-access-control/spec.md). This feature keeps the current request-level tenant resolution working, swapping only what sits behind `TenantContext`.
- Device credential registry: [device-provisioning](../device-provisioning/spec.md). `device_credentials` moves to the pooled schema here; the global registry comes there.
- Data copy from Phase 1.1 schemas: the database holds demo data only, so the plan re-seeds (decision below).

## Requirements
| ID | Requirement |
|---|---|
| RLS-R1 | Roles `thingsvu_migrator` (owner, DDL, migration Job only) and `thingsvu_app` (DML only, `NOSUPERUSER`, `NOBYPASSRLS`, not owner). Keycloak keeps its own DB and user |
| RLS-R2 | Pooled tables in schema `app` with `tenant_id uuid NOT NULL`, unique `(tenant_id, id)`, composite foreign keys including `tenant_id` |
| RLS-R3 | `ENABLE` + `FORCE ROW LEVEL SECURITY` with `USING` and `WITH CHECK` on `app.current_tenant_id` for every tenant-owned table, per the [policy template](../../04-contracts/database/rls-policy-template.sql) |
| RLS-R4 | Telemetry is one hypertable `app.telemetry` with `tenant_id`, `device_id`, `event_id`, `sequence_no`, `schema_version`, `ts`, `received_at`, `quality`, `ownership_epoch` |
| RLS-R5 | `withTenantTransaction(tenantId, fn)` in `api/src/database/`: Sequelize managed transaction, `set_config('app.current_tenant_id', $1, true)` first, every query receives `{ transaction }` |
| RLS-R6 | No code path uses `Model.schema(...)`, `search_path` or `"${schema}"` SQL. A lint rule or CI grep fails the build on them |
| RLS-R7 | One linear migration history (no per-tenant loop); migrations run by a separate Job with the migrator role |
| RLS-R8 | A CI check fails if a migration creates a table with a `tenant_id` column and no RLS policy |

## Acceptance criteria
- [ ] AC1: With no tenant context set, every tenant table returns zero rows and rejects INSERT.
- [ ] AC2: Inside tenant A's transaction, SELECT/INSERT/UPDATE/DELETE on tenant B's rows affect nothing or fail.
- [ ] AC3: A pooled connection reused after a tenant A transaction does not carry tenant A's setting.
- [ ] AC4: The running API connects as `thingsvu_app`; `SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user` returns false, false.
- [ ] AC5: Existing Phase 1.1 API behaviour (tenants, users, devices, device profiles, credentials, HTTP ingest, telemetry read) passes its unit and e2e tests on the pooled schema.
- [ ] AC6: CI fails on a migration that adds a tenant table without policy, and on any `Model.schema(` usage.
- [ ] AC7: The `tenant_*` schemas and per-tenant migration scripts are removed after one verified backup.

## Constraints
ADR-002, ADR-003, ADR-010; [database guidelines](../../02-engineering/database-guidelines.md).

## Decisions taken
- Re-seed instead of copying demo data (spec v2.2 §8.8 step 4 allows it). Confirm before running against any environment that holds non-demo data.

## Open questions
- RLS overhead on hypertable inserts and range scans needs a benchmark (spec v2.2 §8.5) before Phase 1 load tests.
