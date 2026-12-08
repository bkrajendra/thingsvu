# MQTT device protocol v1

Status: Accepted · Source: spec v2.2 §9.5 to §9.8, ADR-004 · Last reviewed: 2026-12-07

## Connection

- `mqtt.iotcloud.com:8883`, TLS 1.2+ (1.3 preferred). MQTT 5 preferred, 3.1.1 accepted.
- Tier A: client certificate; client id = `device_id`. Tier C (legacy): username = `device_id`, password = token, separate listener.
- Anonymous access disabled. Max packet size, inflight and queue limits enforced by the broker.
- Clean start false with session expiry for devices that must receive queued commands (sleepy devices); clean start true otherwise.
- LWT on `.../events` only for always-connected devices.

## Topics

All under `tenants/{tenant_id}/devices/{device_id}/`. The device learns its `tenant_id` during provisioning; the broker ACL and adapter verify it.

| Suffix | Direction | QoS | Retained | Payload schema |
|---|---|---|---|---|
| `telemetry` | device → cloud | 1 (0 for best-effort classes) | No | [telemetry-event.v1](schemas/telemetry-event.v1.schema.json) |
| `events` | device → cloud | 1 | No | [device-event.v1](schemas/device-event.v1.schema.json) |
| `state/reported` | device → cloud | 1 | No | [reported-state.v1](schemas/reported-state.v1.schema.json) |
| `state/desired` | cloud → device | 1 | Yes (latest only) | [desired-state.v1](schemas/desired-state.v1.schema.json) |
| `commands` | cloud → device | 1 | No (message expiry set) | [command.v1](schemas/command.v1.schema.json) |
| `commands/ack` | device → cloud | 1 | No | [command-ack.v1](schemas/command-ack.v1.schema.json) |
| `ingest/ack` | cloud → device | 1 | No | [ingest-ack.v1](schemas/ingest-ack.v1.schema.json) |
| `ota/manifest` | cloud → device | 1 | Yes | signed manifest (see firmware-ota) |
| `ota/status` | device → cloud | 1 | No | device-event.v1 with `type` = `ota.*` |

Gateway children: `tenants/{tenant_id}/devices/{gateway_id}/children/{child_device_id}/telemetry` (and `events`), allowed only with an active gateway-child relation.

## Authorization matrix

| Principal | Publish | Subscribe |
|---|---|---|
| Device `d` | own `telemetry`, `events`, `state/reported`, `commands/ack`, `ota/status` | own `commands`, `state/desired`, `ingest/ack`, `ota/manifest` |
| mqtt-ingestion-adapter | any device's `ingest/ack` | `$share/ingest/tenants/+/devices/+/{telemetry,events,state/reported,commands/ack,ota/status}` |
| command-worker | `commands`, `state/desired`, `ota/manifest` | none (acks arrive via adapter → NATS) |
| broker-sync | `$CONTROL/dynamic-security/v1` | `$CONTROL/dynamic-security/v1/response` |

Implemented as Mosquitto Dynamic Security roles: one role per tenant with `%u`-scoped topic patterns, one client per device.

## Reliability classes

| Class | Device obligations |
|---|---|
| Reliable (default for ThingsVU Node) | Persistent spool, stable `event_id`, `boot_id` + `sequence_no`, delete only after `ingest/ack`, command id dedupe window |
| Best effort | QoS 0 or 1 without spool; documented possible loss |

## Limits (defaults, per plan)

Max payload 16 KB, max 50 measurements per event, max 100 events per batch, JSON nesting depth 4. Tune from measurements.
