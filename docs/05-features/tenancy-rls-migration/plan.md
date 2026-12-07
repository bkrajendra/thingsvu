# Plan: Tenancy RLS migration

Status: Approved · Design: [design.md](design.md) · Last reviewed: 2026-12-07

## Strategy
Build the new schema and helper next to the old code, move one module at a time behind the helper, then delete the schema-per-tenant code. Tests from [test-cases.md](test-cases.md) land first so each module move is checked.

## Steps
| # | Step | Depends on | Verification |
|---|---|---|---|
| 1 | DB roles + compose init script | none | AC4 query in dev |
| 2 | Single Umzug runner, pooled migrations with RLS policies | 1 | Migrations run clean on empty DB |
| 3 | `withTenantTransaction` + RLS isolation test suite | 2 | TC-1 to TC-5 green |
| 4 | Move models to `app` schema with `tenant_id` | 2 | Unit tests compile and pass |
| 5 | Migrate services: tenants/provisioning, users, device-profiles, devices + credentials, ingestion, telemetry | 3, 4 | Module unit tests + e2e |
| 6 | Re-seed demo data | 5 | `seed:demo` then e2e |
| 7 | CI guards (schema usage, policy check) | 2 | TC-7, TC-8 |
| 8 | Delete old migrator, scripts, `tenant_*` schemas after backup | 5, 6 | AC7 |

## Rollout and rollback
Dev only today. Rollback before step 8 = check out previous commit and old DB volume. After step 8 the old schemas are gone; keep the pre-migration `pg_dump` for 30 days.

## Risks
| Risk | Mitigation |
|---|---|
| A query misses `{ transaction }` and silently returns nothing | Fail-closed is safe but confusing; integration tests per module, lint rule on repository files |
| Timescale + RLS performance | Benchmark task before Phase 1 load tests |
| Keycloak shares the Postgres instance | Separate DB and user; not touched by these migrations |
