# Firmware and OTA

Status: Accepted (Phase 2 scope; device side Phase 1) · Source: spec v2.2 §14 · Last reviewed: 2026-12-07

## Release

Immutable manifest: product family, compatible hardware revisions, version, channel, object key, size, SHA-256, signature + key id, minimum bootloader, dependencies, release notes, approval metadata, rollout policy. Binaries in private object storage, served through short-lived signed URLs or device-scoped authorisation.

Device verifies manifest signature and artifact hash with a key trusted by its boot chain before switching partitions. TLS alone is not authenticity.

## Campaign lifecycle

```mermaid
stateDiagram-v2
    [*] --> created
    created --> validated
    validated --> approved
    approved --> scheduled
    scheduled --> running
    running --> paused
    paused --> running
    running --> aborted
    paused --> aborted
    running --> completed
```

Canary then percentage waves; device/site/tenant targeting; hardware and current-version compatibility checks; concurrency and bandwidth windows; failure threshold auto-pause; per-device download/install/reboot/report status; retry and rollback policy.

## Device side (ThingsVU Node)

Two OTA app partitions; ESP-IDF rollback enabled; mark image valid only after reconnect and first ingest ACK; anti-rollback counter for security releases; Secure Boot v2.

## Security

Signing keys in KMS or offline signer; build and approval permissions separated; SBOM and provenance per release; artifact scan before approval; full audit of sign, approve, create, pause, abort, rollback.
