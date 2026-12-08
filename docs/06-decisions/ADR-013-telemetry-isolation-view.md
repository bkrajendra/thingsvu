# ADR-013: Telemetry hypertable isolated by a tenant-filtered view, not RLS

## Status
Proposed (2026-12-08). Amends ADR-002 for the telemetry hypertable only. Implemented on this basis in tenancy-rls-migration; reversible until production data exists.

## Context
ADR-002 requires `ENABLE` + `FORCE ROW LEVEL SECURITY` on every tenant-owned table. ADR-003 chose TimescaleDB with compression for telemetry. On TimescaleDB 2.32 the migration fails with `columnstore cannot be used on table with row security`. Compression typically cuts telemetry storage by an order of magnitude, which matters on a single VPS.

## Decision
- The hypertable `app.telemetry_data` has no RLS and no privileges for the runtime role.
- The runtime role reads and writes only `app.telemetry`, a `security_barrier` view: `WHERE tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid WITH CASCADED CHECK OPTION`. Grants: `SELECT, INSERT` only.
- The same `withTenantTransaction` contract applies. Behaviour matches RLS: no tenant set returns 0 rows; a row for another tenant is rejected.
- Compression and retention policies run on `app.telemetry_data` as the owner.
- CI test asserts the runtime role has no privileges on view-protected tables; the RLS coverage test lists them explicitly.
- Continuous aggregates, when added, get the same view pattern.

## Alternatives considered
- RLS on telemetry without compression: uniform, but several times more disk and slower range scans on old data.
- No database-level isolation for telemetry, app filtering only: rejected by ADR-002.
- Separate hypertable per tenant: schema sprawl ADR-002 moved away from.

## Consequences
- Updates and deletes on telemetry are not possible for the runtime role; corrections go through a privileged job.
- The view owner (migrator) bypasses the filter, so the view definition is security-critical and covered by tests.

## References
- api/src/database/migrations/0003-telemetry.ts, api/src/database/schema-policy.spec.ts
- ADR-002, ADR-003
