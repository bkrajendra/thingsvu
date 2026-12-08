# Architecture decision records

An accepted ADR is binding. A coding agent or engineer must not silently contradict it. To change a decision, write a new ADR that supersedes the old one and update the old one's status to `Superseded by ADR-NNN`.

Statuses: `Proposed` (open, recommendation recorded), `Accepted`, `Superseded`, `Rejected`. Template: [adr-template](../templates/adr-template.md).

| ADR | Title | Status | Date |
|---|---|---|---|
| [001](ADR-001-modular-monolith-nestjs.md) | Modular monolith on NestJS with separate process roles | Accepted | 2026-12-07 |
| [002](ADR-002-tenant-isolation-pooled-rls.md) | Tenant isolation: pooled PostgreSQL with RLS | Accepted | 2026-12-07 |
| [003](ADR-003-telemetry-storage-timescaledb.md) | Telemetry storage: TimescaleDB | Accepted | 2026-12-07 |
| [004](ADR-004-mqtt-broker-mosquitto.md) | MQTT broker: Eclipse Mosquitto 2.1, open source only | Accepted | 2026-12-07 |
| [005](ADR-005-event-backbone-nats-jetstream.md) | Event backbone: NATS JetStream behind owned ingestion adapters | Proposed | 2026-12-07 |
| [006](ADR-006-https-device-ingestion.md) | HTTPS device ingestion as a separate device-plane role | Accepted | 2026-12-07 |
| [007](ADR-007-identity-keycloak-bff-membership.md) | Human identity: Keycloak + BFF, app-owned membership | Accepted | 2026-12-07 |
| [008](ADR-008-web-console-react.md) | Web console: React, Tailwind, shadcn/ui on Base UI, rebuilt from scratch | Accepted | 2026-12-07 |
| [009](ADR-009-device-identity-mtls-esp32-ds.md) | Device identity: per-device mTLS, ESP32-S3 DS peripheral on ThingsVU Node | Proposed | 2026-12-07 |
| [010](ADR-010-orm-sequelize.md) | Keep Sequelize as the ORM | Accepted | 2026-12-07 |
| [011](ADR-011-observability-stack.md) | Observability: OpenTelemetry, Prometheus, Loki, Grafana, Alloy | Accepted | 2026-12-07 |
| [012](ADR-012-hosting-and-edge.md) | Hosting: single VPS with k3s; Cloudflare Free as edge only | Accepted | 2026-12-07 |
| [013](ADR-013-telemetry-isolation-view.md) | Telemetry hypertable isolated by a tenant-filtered view, not RLS | Accepted | 2026-12-08 |
