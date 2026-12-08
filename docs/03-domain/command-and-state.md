# Device state and commands

Status: Accepted · Source: spec v2.2 §12 · Last reviewed: 2026-12-07

## Desired and reported state

- `device_shadows (tenant_id, device_id, desired jsonb, desired_version, desired_updated_at, reported jsonb, reported_version, reported_updated_at)`.
- Desired changes require `expected_version`; mismatch = 409.
- Reported updates carry the device's `state_version`; older versions are ignored.
- UI always shows desired and reported side by side with timestamps; pending differences are highlighted.
- On reconnect, the device receives current desired state (retained or fetched); it reconciles and reports.

## Commands

### Acceptance (API)

1. Verified tenant context and command permission for this device and capability.
2. Validate capability, parameter schema, safety policy; `expires_at` required and ≤ server max TTL per command type.
3. Tenant/device command rate and concurrency quotas.
4. `Idempotency-Key` (tenant + actor + operation, request hash).
5. One transaction: command row, desired-state update (if any) with version check, outbox row, audit event.
6. `202 Accepted` with `command_id` and status URL.

### Lifecycle

```mermaid
stateDiagram-v2
    [*] --> accepted
    accepted --> queued
    accepted --> rejected
    queued --> published
    queued --> cancelled
    queued --> expired
    published --> received
    published --> expired
    received --> executing
    received --> rejected
    executing --> succeeded
    executing --> failed
    executing --> timed_out
```

Acknowledgements are distinct: API acceptance, broker PUBACK (`published`), device receipt (`received`), execution result (`succeeded`/`failed`).

### Device obligations

- Reject commands whose `device_id` is not its own or whose `expires_at` has passed (allowing documented clock skew).
- Persist a bounded window of recent `command_id`s and results; for duplicates return the previous result without acting again.
- Devices that cannot persist command ids only accept idempotent desired-state commands; duplicate-actuation risk documented per model.

### Offline devices

Commands are never queued indefinitely. Desired-state revisions supersede older queued ones. Imperative actions (pulse, reset, unlock, dispense) need strict expiry and explicit authorization. On reconnect deliver only valid, still-authorised commands. HTTP devices fetch them by long-poll.

### Latency

Measure separately: API → record, record → broker publish, publish → device receipt, receipt → result, result → UI. p50/p95/p99 per network type and tier. No universal end-to-end promise.
