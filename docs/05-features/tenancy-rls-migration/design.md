# Design: Tenancy RLS migration

Status: Accepted · Spec: [spec.md](spec.md) · Last reviewed: 2026-12-07

## Summary
Replace schema switching with pooled tables and a transaction helper, keeping the module boundaries and public API of `api/` intact. `TenantContext` (AsyncLocalStorage) stays as the carrier of the resolved tenant for now but loses `schemaName`; services stop picking a schema and start opening tenant transactions.

## Components affected
| Component / file | Change |
|---|---|
| `api/src/database/database.module.ts` | Connect as `thingsvu_app`; register models against schema `app` |
| `api/src/database/tenant-transaction.ts` (new) | `withTenantTransaction`, `getTenantTransaction` helpers |
| `api/src/database/schema-migrator.ts`, `pg-schema-storage.ts`, `scripts/migrate-tenants.ts`, `scripts/migrate-control.ts` | Replaced by one Umzug runner `scripts/migrate.ts` with SequelizeStorage in `app.migrations` |
| `api/src/database/migrations/{control,tenant}/0001-init.ts` | Replaced by `migrations/0001-roles.sql`, `0002-platform.ts`, `0003-tenant-tables.ts`, `0004-telemetry.ts` |
| `api/src/database/models/tenant/*.ts` | Add `tenant_id`, composite keys; schema `app` |
| `api/src/tenancy/tenant-context.ts` | Drop `schemaName` |
| `api/src/tenancy/tenant-provisioning.service.ts` | Insert tenant row only; no schema creation |
| `users`, `devices`, `device-profiles`, `telemetry`, `ingestion` services and repository | Use `withTenantTransaction`; remove `Model.schema` and `"${schema}"` |
| `api/src/database/scripts/seed-demo.ts` | Seed pooled tables |
| `devops/docker-compose.dev.yml` | Init script creating the two roles; app env uses `thingsvu_app` |

## Data model
Platform tables (no RLS, reachable only through tenancy and device-auth modules): `app.tenants`, `app.platform_admins`, `app.device_token_index` (kept until device-provisioning replaces it).

Tenant tables (RLS): `user_profiles`, `device_profiles`, `devices`, `device_credentials`, `device_tags`, `device_tag_map`, `device_attributes`, `telemetry` (hypertable), `telemetry_latest`, plus `telemetry_ingest_dedupe (tenant_id, event_id)`.

Keys: `PRIMARY KEY (tenant_id, id)` on relational tables; FKs like `FOREIGN KEY (tenant_id, device_id) REFERENCES app.devices (tenant_id, id)`. Telemetry hypertable: no global unique on `event_id`; dedupe via the ledger in the same transaction.

Grants: `thingsvu_app` gets `SELECT, INSERT, UPDATE, DELETE` on tables and `USAGE` on schema `app`; no `TRUNCATE`, no DDL.

## Transaction helper
```ts
export async function withTenantTransaction<T>(
  sequelize: Sequelize,
  tenantId: string,
  fn: (t: Transaction) => Promise<T>,
): Promise<T> {
  if (!isUuid(tenantId)) throw new Error('invalid tenant id');
  return sequelize.transaction(async (t) => {
    await sequelize.query(
      "SELECT set_config('app.current_tenant_id', :tenantId, true)",
      { replacements: { tenantId }, transaction: t },
    );
    return fn(t);
  });
}
```
Services take the tenant id from `TenantContext.getOrThrow().tenantId`, never from request input.

## Flow
```mermaid
sequenceDiagram
  participant C as Controller
  participant S as Service
  participant H as withTenantTransaction
  participant PG as PostgreSQL (thingsvu_app)
  C->>S: call (TenantContext set by guard)
  S->>H: tenantId, fn
  H->>PG: BEGIN; set_config(app.current_tenant_id, id, true)
  H->>PG: queries with { transaction }
  PG-->>H: rows filtered by RLS
  H->>PG: COMMIT (setting discarded)
```

## Failure modes
| Failure | Behaviour | Detection |
|---|---|---|
| Query run without transaction | Zero rows / insert rejected (fail closed) | Integration test AC1, lint rule |
| Invalid tenant id | Throws before DB call | Unit test |
| Migration Job fails midway | Each migration in its own transaction; rerun is idempotent | Job exit code |

## Security
RLS is defence in depth. Parameterised SQL only; the app role cannot alter policies; `FORCE` makes policies apply to the owner as well.

## Observability
Count of queries failing with RLS `WITH CHECK` violations as a metric; log the tenant id as a field on transaction errors.
