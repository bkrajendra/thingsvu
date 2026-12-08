# ADR-005: Event backbone is NATS JetStream behind owned ingestion adapters

## Status
Proposed (2026-12-07). Recommended; needs owner confirmation (spec v2.2 §26 item 4). Code may be written against the `EventBus` port; do not hard-wire an alternative.

## Context
Telemetry has several consumers (storage, presence, rules, real-time fan-out, metering). MQTT QoS 1 only covers device to broker. Mosquitto has no data-integration sinks, so a broker-to-database shortcut is not available without extra components. Devices need an application-level ACK that means "durably accepted".

## Decision
- ThingsVU owns two thin adapters (MQTT and HTTPS) that validate, resolve identity from the credential, normalise, publish to JetStream with `Nats-Msg-Id = event_id`, wait for the publish ACK and only then send the ingest ACK.
- Start with a single JetStream node, file storage, replica 1 (R1). The ingest ACK on R1 means "persisted on this node's disk", stated as such in the contract.
- Durable pull consumers per role, explicit ACK after commit, `max_deliver` 5 with backoff, then a bounded quarantine stream.
- Consumers stay idempotent independently of JetStream dedupe (dedupe ledger in PostgreSQL, same transaction as the insert).
- Subjects: `iot.<kind>.v1.{tenant_id}.{device_id}` (docs/04-contracts/events/nats-subjects.md).
- Move to 3 nodes and R3 for critical streams when the availability target requires it.

## Alternatives considered
- Direct adapter to TimescaleDB, no backbone: simplest, but couples ingest ACK to DB availability and gives no replay or fan-out. Valid fallback if JetStream is rejected.
- Kafka / Redpanda: heavier footprint for one VPS; Redpanda licence (BSL) conflicts with the open-source preference.
- Redis Streams: weaker durability and retention controls.

## Consequences
- One more stateful service to run, monitor and back up.
- R1 is a single point of loss for unconsumed events; device spool retention covers it.
- Backpressure chain: JetStream storage threshold → adapter returns 503 / withholds ACK → device keeps spooling.

## References
- docs/02-engineering/event-driven-design.md, docs/04-contracts/events/nats-subjects.md
- Spec v2.2 §10.1 to §10.5
