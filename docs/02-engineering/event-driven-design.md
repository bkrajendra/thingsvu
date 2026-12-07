# Event-driven design

Status: Accepted · Source: spec v2.2 §10, §12.4, §16.4 · Last reviewed: 2026-12-07

## Semantics (non-negotiable)

- **At-least-once** everywhere. Every handler is idempotent. Never claim exactly-once.
- **Ordering:** guaranteed only per device within a subject. Handlers that depend on order (state) use version numbers, not arrival order.
- **Durability milestones are distinct:** MQTT PUBACK, JetStream publish ACK, DB commit, device receipt, execution result. Never report one as another.

## Publishing

- From a DB transaction to a message: transactional outbox only (row in the same transaction; dispatcher publishes later). Never publish inside the transaction or after commit without an outbox.
- From an adapter to JetStream: set `Nats-Msg-Id` to the stable `event_id`; wait for the publish ACK before acknowledging upstream.
- Event payloads carry `schema_version`, `event_id`, `tenant_id` (added by the trusted adapter, never from device input), `device_id`, `occurred_at`, `received_at`, `correlation_id`, `trace_context`.
- Subjects: `iot.<kind>.v<major>.<tenant_id>.<device_id>`. A breaking payload change creates a new major subject and both run during migration.

## Consuming

- Durable pull consumers with explicit ACK, one consumer per independent purpose (persist, rules, realtime, metering).
- ACK only after the work is committed. Commit the effect and the dedupe marker in the same DB transaction (`telemetry_ingest_dedupe`, `processed_events (consumer, event_id)`).
- If redelivered after commit but before ACK: detect existing marker, ACK, do nothing else.
- Retries: `max_deliver` 5 with backoff (1 s, 5 s, 30 s, 2 min, 10 min). Then publish to `iot.quarantine.v1.<reason>` with reason code and minimal payload, and ACK the original.
- Handlers must be fast and bounded; batch DB inserts where possible.

## Backpressure chain

1. Slow DB: consumer lag grows in JetStream (bounded by `max_bytes`/`max_age`).
2. JetStream near limits: adapters stop sending ingest ACKs and return 503/`Retry-After` on HTTP.
3. Devices keep spooling and retry with the same `event_id`.
4. Alerts fire on lag, oldest unacked age and quarantine rate before data is at risk.

No unbounded in-memory queues in any process.

## Commands (outbox dispatch)

- Outbox row fields: `tenant_id, command_id, correlation_id, target, payload_version, expires_at, attempt_count, next_attempt_at, status, lease_until`.
- Dispatcher claims with `FOR UPDATE SKIP LOCKED` + lease, publishes QoS 1, records `published` (never `executed`).
- Stops on expiry, cancel or supersede; exponential backoff with jitter.
- Devices dedupe by `command_id` and return the previous result for duplicates.

## Fairness

Per-tenant quotas in adapters; commands on separate streams and workers from telemetry so telemetry backlog cannot delay actuation.
