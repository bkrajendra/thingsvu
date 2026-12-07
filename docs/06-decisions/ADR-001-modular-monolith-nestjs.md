# ADR-001: Modular monolith on NestJS with separate process roles

## Status
Accepted (2026-12-07)

## Context
Small team, 100 to 1,000 devices initially, many concerns (API, ingestion, commands, rules, notifications, OTA). Microservices would add network contracts, deployments and failure modes before they are needed. Some workloads (ingestion, telemetry persistence, realtime) scale differently from the API.

## Decision
One TypeScript monorepo with NestJS domain modules. Deploy separate process roles (`api`, `mqtt-ingestion-adapter`, `http-ingestion-adapter`, `telemetry-worker`, `command-worker`, `rules-worker`, `notification-worker`, `realtime-gateway`, `ota-worker`) from the same codebase. Roles communicate only through versioned contracts (REST, NATS, MQTT, outbox).

## Alternatives considered
- Single process: simplest, but ingestion load would hit API latency and no independent scaling.
- Microservices per domain: independent deploys, but high operational cost for one team.
- Go for ingestion adapters: lower footprint, but a second language and duplicated contract code; revisit only if adapter CPU becomes the bottleneck in load tests.

## Consequences
- Module boundaries must be enforced by convention and lint (no cross-module table access).
- Each role needs its own health, metrics and graceful shutdown.
- Splitting a role into its own repo later is possible because contracts are explicit.

## References
- docs/01-architecture/component-architecture.md
