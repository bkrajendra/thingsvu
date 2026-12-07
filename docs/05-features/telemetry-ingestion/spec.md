# Feature: Telemetry ingestion (MQTT and HTTPS)

Status: Draft · Phase: 1 · Source: spec v2.2 §9.5 to §9.8, §10 · Last reviewed: 2026-12-07

## Problem
Phase 1.1 writes HTTP telemetry straight to a per-tenant table from the user API, with no event id, no dedupe, no ACK semantics and no MQTT path.

## Goals
- `mqtt-ingestion-adapter` and `http-ingestion-adapter` process roles sharing `packages/ingest-core` ([ADR-006](../../06-decisions/ADR-006-https-device-ingestion.md)).
- Ingest ACK only after JetStream accepts the event ([ADR-005](../../06-decisions/ADR-005-event-backbone-nats-jetstream.md), Proposed).
- `telemetry-worker` writes to TimescaleDB with a dedupe ledger in the same transaction, then ACKs JetStream.
- Contracts exactly as in [04-contracts/device-protocols](../../04-contracts/device-protocols/).

## Non-goals
- Rules, alerts and real-time fan-out consumers (Phase 2).
- Commands and state (separate feature).

## Requirements
| ID | Requirement |
|---|---|
| TI-R1 | Validate envelope against `telemetry-event.v1.schema.json`; reject unknown major versions |
| TI-R2 | Tenant and device only from `DeviceContext`; topic or payload mismatch rejected |
| TI-R3 | Publish with `Nats-Msg-Id = event_id`; wait for publish ACK |
| TI-R4 | MQTT: ACK on `ingest/ack`; HTTP: `202` body per ingest-ack schema; duplicates return the same ACK |
| TI-R5 | Per-device and per-tenant quotas in the adapter; `429` / withheld ACK on breach |
| TI-R6 | Backpressure: JetStream storage above threshold → `503 Retry-After` / no ACK |
| TI-R7 | Worker: insert rows + `telemetry_ingest_dedupe` in one tenant transaction, then ACK; `max_deliver` 5 then quarantine |
| TI-R8 | Clock skew: outside −30 d / +5 min → `quality = clock_suspect` |
| TI-R9 | Metrics: accepted, duplicate, rejected by reason, publish latency, consumer lag; no tenant labels |

## Acceptance criteria
- [ ] AC1: The same event sent 3 times (MQTT and HTTP mixed) produces one row and three identical ACKs.
- [ ] AC2: Killing the worker after DB commit and before JetStream ACK produces no duplicate row on redelivery.
- [ ] AC3: With JetStream stopped, the adapters send no ACK / `503`, and the simulator's spool drains fully once it returns.
- [ ] AC4: An event whose topic tenant differs from the credential's tenant is rejected and counted.
- [ ] AC5: Sustained Phase 1 forecast load runs 30 min with p95 ingest-to-ACK below the NFR target and zero loss.
