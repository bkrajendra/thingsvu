# ADR-009: Per-device mTLS identity, ESP32-S3 DS peripheral on ThingsVU Node

## Status
Proposed (2026-12-07). Depends on mainboard firmware work and the provisioning process (spec v2.2 §26 items 8, 9).

## Context
The current ESP32-S3 sketch uses a static bearer token compiled into firmware (removed from git in PR #2). ThingsVU Node uses ESP32-S3-WROOM-1U-N16R2, which has the Digital Signature (DS) peripheral, Secure Boot v2 and Flash Encryption. No external secure element is on the board.

## Decision
- Every ThingsVU Node gets a unique X.509 client certificate from the ThingsVU device CA; CN is an opaque `device_id`, never a tenant string.
- The private key is generated or injected at the factory station and stored encrypted for the DS peripheral (HMAC key in eFuse), so firmware never sees the plain key.
- Secure Boot v2 and Flash Encryption (release mode) are enabled on production units; NVS encryption for other secrets.
- Certificate fingerprint is the registry lookup key for both MQTT and HTTPS tier A.
- Rotation with an overlap window; revocation through registry, Dynamic Security and CRL.
- Third-party devices without key storage use HTTPS tier B (HMAC).

## Alternatives considered
- External secure element (ATECC608B / SE050): stronger isolation, adds BOM cost and a part; revisit for a high-assurance SKU.
- Shared fleet certificate or token: one leak compromises the fleet.

## Consequences
- Factory provisioning station and CA operations are required before pilot hardware ships.
- eFuse burning is irreversible; development boards stay in development mode.

## References
- docs/03-domain/device-provisioning.md, docs/01-architecture/security-architecture.md
- ThingsVU Node mainboard spec (thingsvu-node repo)
- Spec v2.2 §9.3, §9.4, §11.3
