# Feature: Device provisioning and broker authorization

Status: Draft (design, plan, tasks and test cases are written when this moves to Ready) · Phase: 0 · Source: spec v2.2 §6.4, §9.1, §9.3, §9.4, §11 · Last reviewed: 2026-12-07

## Problem
Phase 1.1 issues one static access token per device, indexed in `control.device_token_index`, accepted by the user-facing API. There is no lifecycle state machine, no claim flow, no certificate path and no MQTT authorization.

## Goals
- Global `device_credentials` registry as the only source of a device's tenant (domain: [device-provisioning](../../03-domain/device-provisioning.md)).
- Device lifecycle and credential state machines per [device-management](../../03-domain/device-management.md).
- Claim flow with single-use, hashed, expiring claim codes.
- Certificate issuance from CSR for tier A; HMAC key issuance for tier B; existing tokens become tier C with an expiry.
- `broker-sync` keeps Mosquitto Dynamic Security equal to the registry ([ADR-004](../../06-decisions/ADR-004-mqtt-broker-mosquitto.md)).

## Non-goals
- Factory provisioning station and eFuse/DS setup (thingsvu-node repo, ADR-009).
- Device transfer between tenants (Phase 2).

## Requirements
| ID | Requirement |
|---|---|
| DP-R1 | `device_credentials` platform table with `lookup_key` unique; readable only by the device-auth DB role |
| DP-R2 | Resolve chain credential → device → tenant → `DeviceContext`, fail closed, cached ≤ 60 s, invalidated by lifecycle events |
| DP-R3 | Lifecycle transitions enforced server-side with role checks and audit |
| DP-R4 | Claim code: ≥ 128-bit entropy, stored hashed, single use, expiry, attempt limit; claim is idempotent by claim operation id |
| DP-R5 | Tier A: CSR signed by issuing intermediate; CN = `device_id`; renewal overlap |
| DP-R6 | Tier B: key id + secret shown once; secret stored encrypted for HMAC verification |
| DP-R7 | Tier C: every credential gets `not_after`; console flags these devices |
| DP-R8 | `broker-sync`: one role per tenant, one client per device, full reconcile on start and every 5 min, immediate apply on lifecycle events |
| DP-R9 | Revocation disconnects a live MQTT session within 60 s |

## Acceptance criteria
- [ ] AC1: A device credential from tenant A can never publish to or read tenant B topics or HTTP data.
- [ ] AC2: Suspending a device blocks new MQTT connects and HTTP requests and kicks the live session within 60 s.
- [ ] AC3: Repeating a successful claim with the same operation id returns the same device and issues no new credential.
- [ ] AC4: A used, expired or brute-forced claim code is rejected; attempts are rate limited.
- [ ] AC5: Deleting the Mosquitto Dynamic Security file and restarting the broker restores the correct ACLs after reconcile.
- [ ] AC6: Existing Phase 1.1 device tokens keep working as tier C until their expiry.

## Open questions
- Tier B device classes and tier C sunset date (spec v2.2 §26 item 14).
- CA tooling: step-ca vs cfssl vs in-app issuance with an HSM-less intermediate.
