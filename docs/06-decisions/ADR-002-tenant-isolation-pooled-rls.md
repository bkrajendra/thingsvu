# ADR-002: Tenant isolation with pooled PostgreSQL and Row-Level Security

## Status
Accepted (2026-12-07). Supersedes the schema-per-tenant model in `docs/archive/design-phase-1.1.md`.

## Context
Phase 1.1 used one schema per tenant, with tenant chosen by the first DNS label and verified against a Keycloak `tenant_id` claim. ThingsVU expects many small and medium tenants. Workers process events from all tenants. TimescaleDB jobs, migrations and dynamic SQL grow linearly with schema count.

## Decision
Pooled tables in one schema with `tenant_id` on every tenant-owned row, composite keys and foreign keys, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `USING` + `WITH CHECK` policies on `app.current_tenant_id` set transaction-locally by `withTenantTransaction`. Runtime roles are non-owner, non-superuser, `NOBYPASSRLS`. Dedicated databases only for an enhanced/regulated tier, through the same transaction contract.

## Alternatives considered
- Schema per tenant: easy per-tenant restore and customisation, but operational sprawl and no stronger protection with a shared DB role.
- Database per tenant: strongest isolation, too costly as a default.
- Application-only filtering without RLS: one missed `WHERE` leaks data.

## Consequences
- Phase 1.1 code must be migrated before new modules (feature `tenancy-rls-migration`).
- RLS is defence in depth; a compromised app role can set another tenant id. Parameterised SQL and least privilege remain mandatory.
- Every migration adding a tenant table must include its policy; CI enforces it.
- RLS overhead on Timescale must be benchmarked.

## References
- docs/01-architecture/data-architecture.md, docs/02-engineering/database-guidelines.md
