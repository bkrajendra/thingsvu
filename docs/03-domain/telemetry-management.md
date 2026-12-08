# Telemetry management

Status: Accepted · Source: spec v2.2 §8.5, §9.7, §9.8, §10.2, §10.6, §15.4 · Last reviewed: 2026-12-07

## Concepts

Telemetry event (envelope, one or many measurements) → measurements validated against the device model's metric catalogue → stored as data points.

## Ingestion rules

1. Device writes each event to a bounded local spool, then publishes (MQTT QoS 1) or POSTs (HTTPS).
2. Adapter validates topic/path identity, envelope schema, size, measurement count, metric names against catalogue (unknown metrics: accept to `value_json` with `quality=unknown_metric` or reject, per device model setting).
3. Tenant and device come from `DeviceContext` only.
4. `event_time` accepted within the skew window (default −30 days to +5 minutes). Outside: `quality = clock_suspect`, ordering by `received_at`, excluded from latest values.
5. Adapter publishes to JetStream with `Nats-Msg-Id = event_id`, waits for ACK, then sends the ingest ACK (MQTT `ingest/ack` or HTTP 202). The ACK may carry `acked_through_seq` for the contiguous sequence per `boot_id`.
6. Device deletes spooled events only after the ingest ACK; retries reuse `event_id`.
7. Telemetry worker inserts rows and the dedupe marker in one transaction, upserts latest values, updates `last_telemetry_at`, increments usage counters, then ACKs JetStream.
8. Duplicates (same `event_id`) are acknowledged and ignored at every stage.

Devices that cannot spool get a documented weaker guarantee (best effort).

## Query

- Latest values per device/metric from `telemetry_latest`.
- History with `from`, `to`, `interval` (`raw`, `1m`, `1h`, `1d`) and `agg`; aggregates come from continuous aggregates when available. Results are ordered and paginated, never silently truncated.
- Exports are async jobs to object storage.

## Real-time display

Live UI receives coalesced updates (1 to 2 Hz per widget) through the realtime gateway. Raw ingestion rate, dashboard rate, alarm evaluation rate and state update rate are defined separately.

## Retention

Per plan: raw retention, aggregate retention, archive. Retention jobs run per tenant via `tenant_id` predicates or chunk policies; monitored.

## Quality values

`good`, `uncertain`, `bad` (device-reported), `clock_suspect`, `unknown_metric` (platform-assigned).
