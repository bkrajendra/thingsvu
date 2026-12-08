# Roadmap

Status: Accepted · Source: spec v2.2 §24 · Last reviewed: 2026-12-07

Phases are gated by exit criteria, not dates. Features link to `05-features/`.

## Phase 0: Foundation

Exit: tenant isolation and device identity contracts implemented and tested; no Phase 1.1 shortcuts left.

| Item | Feature folder | Status |
|---|---|---|
| Migrate to pooled PostgreSQL + RLS, least-privilege DB roles | [tenancy-rls-migration](../05-features/tenancy-rls-migration/) | Planned |
| Tenant domains, user identities, memberships, guard chain, BFF token handling | [tenant-access-control](../05-features/tenant-access-control/) | Planned |
| Device protocol v1 contracts (topics, envelopes, ACKs) | [04-contracts/device-protocols](../04-contracts/device-protocols/) | Drafted |
| Device registry lifecycle, credential state machine, claim codes | [device-provisioning](../05-features/device-provisioning/) | Planned |
| Mosquitto + broker-sync with strict per-device roles | [device-provisioning](../05-features/device-provisioning/) | Planned |
| Audit table, JSON logs, metrics, health probes | cross-cutting (see 02-engineering) | Planned |
| WAL archiving off-box | [07-operations/backup-and-recovery](../07-operations/backup-and-recovery.md) | Planned |
| React console scaffold (shell, login, bootstrap, tenant picker) | [web-console](../05-features/web-console/) | Waiting on UI design spec |

## Phase 1: Functional pilot

Exit: real ThingsVU Nodes send telemetry through MQTT and HTTPS with spool + ACK; duplicate, restart and offline tests pass; timed restore done.

- Telemetry ingestion (MQTT and HTTPS adapters, JetStream, telemetry worker): [telemetry-ingestion](../05-features/telemetry-ingestion/)
- Device state and commands (outbox, worker, ACKs)
- Console: device list/detail, telemetry, claim flow, overview, alerts inbox
- ThingsVU Node firmware: ESP-IDF, mTLS, spool, OTA with rollback (firmware repo)
- Device simulator in CI
- Grafana Alloy, Prometheus, Loki, Grafana on the VPS

## Phase 2: Production readiness

Signed OTA campaigns; rules, alerts, notifications, webhooks; realtime gateway; quotas and noisy-neighbour controls; isolation test suite (RLS, MQTT ACL, WebSocket, object storage); certificate renewal and revocation drills; CI supply-chain hardening; achieved RPO/RTO; penetration test.

## Phase 3: Scale and enterprise

Separate process capacity by measured load; broker clustering (ADR-004 path); dedicated tenant cells; SSO/SCIM and vanity domains; regional placement; multi-region DR only after device affinity is designed.
