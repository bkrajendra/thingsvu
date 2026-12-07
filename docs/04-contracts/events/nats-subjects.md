# NATS JetStream subjects and streams v1

Status: Accepted (backbone choice Proposed, ADR-005) · Source: spec v2.2 §10.3 · Last reviewed: 2026-12-07

## Envelope (all internal events)

```json
{
  "schema_version": 1,
  "event_id": "uuid (stable, = Nats-Msg-Id)",
  "type": "telemetry | device_event | reported_state | command_ack | lifecycle",
  "tenant_id": "uuid (set by trusted producer)",
  "device_id": "uuid",
  "ownership_epoch": 3,
  "occurred_at": "2026-12-06T05:30:00.000Z",
  "received_at": "2026-12-06T05:30:00.412Z",
  "transport": "mqtt | http",
  "correlation_id": "uuid",
  "payload": {}
}
```

Headers: `Nats-Msg-Id`, `traceparent`, `content-type: application/json`.

## Subjects and streams

| Subject | Stream | Producer | Consumers |
|---|---|---|---|
| `iot.telemetry.v1.{tenant}.{device}` | `TELEMETRY` | adapters | `telemetry-persist`, `rules-eval`, `realtime-fanout`, `usage-meter` |
| `iot.device-event.v1.{tenant}.{device}` | `DEVICE_EVENTS` | adapters | `device-event-persist`, `connectivity`, `ota-status` |
| `iot.reported-state.v1.{tenant}.{device}` | `DEVICE_EVENTS` | adapters | `shadow-update` |
| `iot.command-ack.v1.{tenant}.{device}` | `COMMAND_ACKS` | adapters | `command-status` (command-worker) |
| `iot.lifecycle.v1.{tenant}.{device}` | `LIFECYCLE` | api (via outbox) | `broker-sync`, cache invalidation |
| `iot.quarantine.v1.{reason}` | `QUARANTINE` | any consumer/adapter | operators (inspection, replay tool) |

## Stream settings (pilot)

| Stream | Storage | Replicas | Max age | Max bytes | Dedupe window |
|---|---|---|---|---|---|
| TELEMETRY | file | 1 (3 in production) | 72 h | sized to disk budget | 2 min |
| DEVICE_EVENTS | file | 1 | 72 h | budgeted | 2 min |
| COMMAND_ACKS | file | 1 | 24 h | small | 2 min |
| LIFECYCLE | file | 1 | 7 d | small | 2 min |
| QUARANTINE | file | 1 | 7 d | small | n/a |

Consumers: durable pull, explicit ACK, `max_deliver` 5, backoff `[1s, 5s, 30s, 2m, 10m]`, `max_ack_pending` sized per worker. Streams and consumers defined as code in `infrastructure/nats/`.

## Access

Separate NATS users per role with publish/subscribe permissions limited to their subjects. No NATS port exposed outside the cluster.
