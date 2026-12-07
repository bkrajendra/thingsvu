# Database guidelines

Status: Accepted · Source: spec v2.2 §8, ADR-002, ADR-003, ADR-010 · Last reviewed: 2026-12-07

## Roles

| Role | Used by | Rights |
|---|---|---|
| `thingsvu_migrator` | Migration Job only | Owns schema and tables, DDL |
| `thingsvu_app` | api | DML on tenant tables via RLS; scoped access to registry tables through security-definer functions or dedicated grants |
| `thingsvu_ingest` | adapters | Read registry/credential tables, insert state/acks |
| `thingsvu_worker` | workers | DML needed by worker; no DDL |
| `thingsvu_readonly` | reporting, support (audited) | SELECT through RLS |

No runtime role is superuser, owner, or `BYPASSRLS`. Keycloak uses its own database and user.

## Naming

snake_case; plural table names; PK `id uuid`; FK `<entity>_id`; timestamps `created_at`, `updated_at` (`timestamptz`); booleans `is_`/`has_`; enum-like columns `text` + `CHECK` constraint (not PostgreSQL enums, which are awkward to migrate).

## Tenant-owned tables (mandatory pattern)

```sql
CREATE TABLE app.devices (
  tenant_id uuid NOT NULL REFERENCES app.tenants(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  site_id uuid,
  ...,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES app.sites (tenant_id, id)
);
ALTER TABLE app.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.devices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.devices
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

- Unique constraints include `tenant_id` when uniqueness is per tenant (`UNIQUE (tenant_id, name)`).
- `tenant_id` always comes from `TenantContext`/`DeviceContext`, never from a DTO.
- Indexes lead with `tenant_id` unless EXPLAIN on realistic data proves otherwise.

## Transactions

- Every unit of work: `withTenantTransaction(tenantId, async (tx) => ...)`. Its first statement is `SELECT set_config('app.current_tenant_id', $1, true)`. Every query in the callback passes `{ transaction: tx }`.
- Never call a repository outside the helper for tenant data. A lint rule or test asserts repositories require a transaction argument.
- Keep transactions short; no network calls (broker, HTTP) inside them. Use the outbox for side effects.
- Platform-level operations (tenant registry, domain lookup, credential lookup) use dedicated functions/roles and are reviewed as security-sensitive.

## Migrations

- Forward-only SQL migrations in `packages/database/migrations`, numbered `YYYYMMDDHHMM_<name>.sql`, run by the migrator role as a Kubernetes Job before rollout.
- Expand-and-contract for breaking changes: add column, backfill, switch code, remove old column in a later release.
- Every migration that adds a tenant-owned table includes RLS + `FORCE` + policy in the same file. CI test fails if any table in `app` with a `tenant_id` column lacks a policy.
- Never edit an applied migration.

## Soft delete

Not default. Use explicit lifecycle states (devices, credentials, tenants) or hard delete with an audit event. Soft delete only where recovery or audit requires it, documented in the domain doc.

## Concurrency

Optimistic `version` columns on state that is updated concurrently (shadows, rules, campaigns). Use `SELECT ... FOR UPDATE SKIP LOCKED` for queue-like tables (outbox).

## TimescaleDB

Raw SQL in the telemetry repository for hypertables, `time_bucket`, continuous aggregates and policies. Choose chunk interval and compression from measured load; benchmark RLS overhead on the selected version.

## Connection pooling

Transaction-local settings only, so transaction pooling (PgBouncer) stays possible. Validate prepared statements and advisory locks before adding a pooler.
