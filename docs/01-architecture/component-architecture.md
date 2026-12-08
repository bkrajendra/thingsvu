# Component architecture

Status: Accepted · Source: spec v2.2 §16, §10.4 · Last reviewed: 2026-12-07

One NestJS monorepo, many process roles. Roles share packages, never share in-process state, and talk only through versioned contracts (REST, NATS subjects, MQTT topics, DB outbox).

## Process roles

| Role (`apps/*`) | Responsibility | Inputs | Outputs | Scaling driver |
|---|---|---|---|---|
| `api` | REST API, BFF auth, tenant context, authorization, management workflows, command acceptance | HTTPS | PostgreSQL, outbox rows, object storage | Request rate, latency |
| `mqtt-ingestion-adapter` | Broker shared-subscription consumer; validate, resolve device, normalise, publish to JetStream, send ingest ACK, enforce message quotas | MQTT | JetStream, `ingest/ack` | Message rate, adapter lag |
| `http-ingestion-adapter` | HTTPS device API: telemetry, events, state, command long-poll, OTA manifest | HTTPS (device) | JetStream, PostgreSQL (state, command acks) | Device request rate |
| `telemetry-worker` | Persist telemetry idempotently, update latest values and connectivity timestamps, usage metering | JetStream | PostgreSQL/Timescale | Throughput, DB write capacity |
| `command-worker` | Outbox dispatch, command ACK handling, expiry; hosts `broker-sync` initially | Outbox, MQTT acks | MQTT, PostgreSQL, Dynamic Security | Command rate |
| `broker-sync` (module) | Reconcile Mosquitto Dynamic Security clients and roles from PostgreSQL; apply lifecycle events | PostgreSQL, `iot.lifecycle.*` | `$CONTROL/dynamic-security/v1` | Lifecycle event rate |
| `rules-worker` | Evaluate rules, create alerts | JetStream | PostgreSQL, notification outbox | Event rate, rule count |
| `notification-worker` | Email, push, SMS, webhooks with retries | Notification outbox | Providers | Backlog, provider limits |
| `realtime-gateway` | Authenticated WebSocket fan-out, coalesced live data | JetStream, BFF session | WebSocket | Concurrent clients |
| `ota-worker` | Campaign scheduling, waves, failure thresholds | PostgreSQL, device OTA status | Commands/manifests | Campaign size |

For the pilot several roles may run in one Deployment each with low replicas; they must still be separate entry points so they can split later.

## Domain modules (inside the codebase)

| Module | Owns | Used by roles |
|---|---|---|
| `tenancy` | tenants, tenant_domains, plans, lifecycle | api |
| `identity` | users, user_identities, memberships, roles, resource memberships, guard chain | api, realtime-gateway |
| `sites` | sites, zones | api |
| `devices` | device registry, models, lifecycle, gateway children, transfer | api, adapters, workers |
| `device-credentials` | credential registry, claim codes, certificate issuance, DeviceContext resolution | api, adapters, broker-sync |
| `telemetry` | telemetry write path, query API, aggregates, exports | telemetry-worker, api |
| `device-state` | desired/reported shadows | api, adapters, command-worker |
| `commands` | commands, outbox, idempotency keys, ACK handling | api, command-worker, http adapter |
| `rules` / `alerts` | rule definitions, evaluation, alerts | api, rules-worker |
| `notifications` | channels, templates, outbox, webhooks | api, notification-worker |
| `firmware` | releases, manifests, signing metadata, campaigns | api, ota-worker |
| `integrations` | API credentials, webhook endpoints | api |
| `usage` | metering counters, quota checks | adapters, workers, api |
| `audit` | append-only audit events | all |

Shared packages: `contracts` (DTOs, event and device schemas), `database` (transaction helper, migrations), `authorization` (policies), `observability` (logger, metrics, tracing), `config`, `test-utils`, `ui` (frontend).

## Component interaction rules

- A module exposes a service interface; other modules never query its tables directly.
- Cross-role communication uses NATS subjects or the outbox, never HTTP calls to another role's private endpoint, except the broker's control topic used by `broker-sync`.
- Telemetry backlog must not block commands: separate streams, consumers and worker pools.
- Every role handles SIGTERM: stop taking work, finish or NAK in-flight messages, close connections.
