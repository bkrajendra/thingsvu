# ADR-003: Telemetry storage on PostgreSQL with TimescaleDB

## Status
Accepted (2026-12-07)

## Context
High-volume time-series telemetry with tenant isolation, retention per plan, aggregates for dashboards, and joins with relational data (devices, sites).

## Decision
TimescaleDB hypertable in the same PostgreSQL cluster, one hypertable for all tenants with `tenant_id` and RLS, typed metric rows, dedupe table for idempotency, continuous aggregates, retention and compression chosen from measured load.

## Alternatives considered
- Plain PostgreSQL: no chunking, compression or aggregates.
- InfluxDB: separate system, weaker relational joins and RLS story.
- ClickHouse: excellent analytics, but another stateful system to run; revisit for large-scale analytics.

## Consequences
- Licence: confirm the TimescaleDB edition/licence covers our hosted use for the features we use (compression, continuous aggregates) before production.
- Retention management and index design must follow measured query patterns.
- Single PostgreSQL holds both relational and telemetry load at pilot scale; separate later if needed.

## References
- docs/01-architecture/data-architecture.md
