# ADR-010: Keep Sequelize as the ORM

## Status
Accepted (2026-12-07).

## Context
Phase 1.1 uses Sequelize with NestJS. The RLS migration (ADR-002) needs every tenant query to run inside a transaction that sets `app.current_tenant_id`. Changing ORM at the same time would add risk without a clear gain.

## Decision
- Keep Sequelize for relational data.
- All tenant-scoped access goes through `withTenantTransaction(ctx, fn)` (managed transaction, `set_config(..., true)`, then `fn`). No repository method may run a tenant query outside it; lint and tests enforce this.
- Hot telemetry paths (bulk insert, range queries on hypertables) may use parameterised raw SQL through the same transaction helper.
- Migrations with `sequelize-cli`/Umzug as SQL-first files; every tenant table migration includes its RLS policy.

## Alternatives considered
- Prisma: weak fit for transaction-local session settings and Timescale features.
- Drizzle / Kysely: good SQL control, but a rewrite of the existing data layer during the RLS migration.
- TypeORM: no advantage over Sequelize here.

## Consequences
- Sequelize's typing is weaker; domain types live in `packages/contracts` and mappers.
- Revisit only if the transaction helper cannot be enforced cleanly.

## References
- docs/02-engineering/database-guidelines.md, docs/04-contracts/database/rls-policy-template.sql
