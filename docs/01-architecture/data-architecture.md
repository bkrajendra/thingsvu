# Data architecture

Status: Accepted · Source: spec v2.2 §8, §10.3, §19 · Last reviewed: 2026-12-07

## Stores and ownership

| Store | Holds | Authoritative? | Tenant enforcement |
|---|---|---|---|
| PostgreSQL (`app` schema) | Tenants, domains, users, memberships, sites, devices, credentials metadata, state, commands, outbox, rules, alerts, notifications, firmware metadata, audit, usage | Yes | RLS on every tenant-owned table; platform registry tables reachable only through dedicated modules/roles |
| TimescaleDB hypertables (same PostgreSQL) | Telemetry rows, continuous aggregates | Yes | `tenant_id` column + RLS |
| Keycloak database (separate DB and user) | Human identities, IdP config | Yes for credentials; not for authorization | n/a |
| NATS JetStream | Domain events in flight, bounded retention | Yes until consumed | Tenant in subject; only trusted services hold NATS credentials |
| Object storage | Firmware artifacts and manifests, exports, archives, diagnostic bundles | Yes | Opaque tenant prefix + scoped credentials + signed URLs |
| Valkey/Redis | Sessions, short caches, rate-limit counters, nonce cache, WebSocket fan-out | No | Tenant-prefixed keys |
| Mosquitto persistence + Dynamic Security file | Sessions, retained messages, ACL state | No (rebuilt by broker-sync) | Per-tenant roles |

## Core relational model (summary)

```mermaid
erDiagram
    TENANT ||--o{ TENANT_DOMAIN : has
    TENANT ||--o{ TENANT_MEMBERSHIP : has
    USER ||--o{ USER_IDENTITY : "authenticates as"
    USER ||--o{ TENANT_MEMBERSHIP : holds
    TENANT_MEMBERSHIP ||--o{ ROLE_ASSIGNMENT : grants
    TENANT ||--o{ SITE : owns
    SITE ||--o{ ZONE : contains
    TENANT ||--o{ DEVICE : owns
    DEVICE_MODEL ||--o{ DEVICE : types
    DEVICE ||--o{ DEVICE_CREDENTIAL : uses
    DEVICE ||--o| DEVICE_SHADOW : has
    DEVICE ||--o{ COMMAND : receives
    COMMAND ||--|| COMMAND_OUTBOX : dispatched_by
    DEVICE ||--o{ TELEMETRY : produces
    TENANT ||--o{ AUDIT_EVENT : records
```

Full table definitions: [`04-contracts/database/`](../04-contracts/database/). Rules: [database-guidelines](../02-engineering/database-guidelines.md).

## Tenancy model

Pooled tables with `tenant_id`, composite keys `(tenant_id, id)`, composite foreign keys, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `USING` + `WITH CHECK` policies on `app.current_tenant_id` set transaction-locally. Runtime roles are not owners, not superusers, `NOBYPASSRLS`. See ADR-002.

RLS is defence in depth. A compromised shared application role can set another tenant ID; customers needing isolation from that threat get a dedicated database (enhanced tier).

## Telemetry model

- One hypertable for all tenants: `tenant_id, device_id, metric, event_time, received_at, event_id, sequence_no, boot_id, schema_version, firmware_version, quality, ownership_epoch, transport, value_num, value_text, value_bool, value_json`.
- Typed metric model (one row per measurement) driven by the device model's metric catalogue; JSON only for genuinely unstructured values.
- Idempotency: `telemetry_ingest_dedupe (tenant_id, event_id)` regular table, written in the same transaction as the hypertable insert.
- Latest values: `telemetry_latest (tenant_id, device_id, metric)` upserted only when `event_time` is newer and `quality` is not `clock_suspect`.
- Chunk interval, compression and retention chosen from measured load; retention applied per tenant plan; continuous aggregates for 1 min, 1 h, 1 d once query patterns are known.
- Historical rows keep the tenant that owned the device at ingestion (`ownership_epoch`); transfers never move history.

## Event streams (JetStream)

| Stream | Subjects | Retention | Notes |
|---|---|---|---|
| `TELEMETRY` | `iot.telemetry.v1.{tenant}.{device}` | Limits by age and bytes | Dedupe window on `Nats-Msg-Id` |
| `DEVICE_EVENTS` | `iot.device-event.v1.{tenant}.{device}` | Limits | |
| `COMMAND_ACKS` | `iot.command-ack.v1.{tenant}.{device}` | Limits | Separate from telemetry so backlog never blocks commands |
| `LIFECYCLE` | `iot.lifecycle.v1.{tenant}.{device}` | Limits | Drives broker-sync and cache invalidation |
| `QUARANTINE` | `iot.quarantine.v1.{reason}` | Short, bounded | Poison and invalid messages with reason codes |

Details: [`04-contracts/events/`](../04-contracts/events/).

## Retention and lifecycle

| Data | Default | Controlled by |
|---|---|---|
| Raw telemetry | Plan-dependent | Tenant plan |
| Aggregates | Longer than raw | Tenant plan |
| Audit | Policy-defined, not deletable by tenant admins | Platform policy |
| JetStream | Hours to days (buffer, not archive) | Stream limits |
| Logs | 7 to 14 days (pilot) | Loki config |
| Metrics | 15 days (pilot) | Prometheus config |
| Idempotency keys | 24 h | Cleanup job |
| Exports | Short-lived objects | Bucket lifecycle |

Tenant deletion is asynchronous, idempotent and audited and covers telemetry, objects, firmware, logs and backups per legal retention.
