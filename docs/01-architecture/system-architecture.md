# System architecture

Status: Accepted · Source: spec v2.2 §2, §3, §10, §16 · Last reviewed: 2026-12-07

## Principles

1. Tenant context comes from trusted server-side checks. Hostnames, headers, URL parts and claims select a tenant; they never authorise.
2. Device traffic never goes through the user-facing REST API. Devices use MQTT or the dedicated HTTPS device API (ADR-006).
3. At-least-once delivery everywhere; every consumer and write is idempotent.
4. Every device has its own identity; no shared fleet credentials.
5. Tenant isolation at every boundary: API, DB (RLS), broker ACL, NATS subjects, cache keys, object paths, WebSocket rooms, exports, logs, support tooling.
6. Durable state lives in PostgreSQL, JetStream or object storage. Redis/Valkey is ephemeral.
7. Modular monolith in one NestJS codebase, deployed as separate process roles (ADR-001).
8. Capacity in workload units, set from load tests.
9. Security-sensitive actions are audited.
10. Broker acceptance, event-store acceptance, DB commit, device receipt and physical execution are different milestones and are reported separately.

## Technology choices

| Concern | Choice | ADR |
|---|---|---|
| Backend | NestJS (TypeScript), Sequelize | ADR-001, ADR-010 |
| Tenancy | Pooled PostgreSQL + RLS | ADR-002 |
| Telemetry store | PostgreSQL + TimescaleDB | ADR-003 |
| MQTT broker | Eclipse Mosquitto 2.1 single node, Dynamic Security synced from PostgreSQL; BifroMQ as scale path | ADR-004 |
| Event backbone | NATS JetStream behind ThingsVU-owned ingestion adapters | ADR-005 (Proposed) |
| Non-MQTT devices | HTTPS device API on its own hostname and process role | ADR-006 |
| Human identity | Keycloak + BFF; ThingsVU membership tables authoritative | ADR-007 |
| Web console | React, Vite, Tailwind CSS, shadcn/ui on Base UI | ADR-008 |
| Device identity | Per-device X.509 (mTLS), ESP32-S3 DS peripheral on ThingsVU Node | ADR-009 (Proposed) |
| Observability | OpenTelemetry, Prometheus, Grafana, Loki, Grafana Alloy | ADR-011 |
| Edge | Cloudflare Free: DNS, TLS, WAF, CDN; no Workers for routing | ADR-012 |
| Hosting | One VPS, single-node k3s for the pilot | ADR-012 |

## Container diagram

```mermaid
flowchart TB
    subgraph EDGE[Cloudflare]
        DNS[DNS + TLS + WAF]
    end
    subgraph CLIENTS[Clients]
        WEB[React console]
        MOB[Mobile app]
        DEV[MQTT devices]
        HDEV[HTTP devices]
    end
    subgraph APP[Application plane]
        ING[Traefik ingress]
        API[api: NestJS REST + BFF]
        KC[Keycloak]
        RT[realtime-gateway]
        CW[command-worker + broker-sync]
        NW[notification-worker]
        OW[ota-worker]
    end
    subgraph DATA_PLANE[Device plane]
        MQ[Mosquitto 2.1]
        MA[mqtt-ingestion-adapter]
        HA[http-ingestion-adapter]
        NATS[NATS JetStream]
        TW[telemetry-worker]
        RW[rules-worker]
    end
    subgraph STORE[Persistence]
        PG[(PostgreSQL + TimescaleDB)]
        RD[(Valkey/Redis, ephemeral)]
        OBJ[(Object storage)]
    end
    WEB --> DNS --> ING
    MOB --> DNS
    HDEV --> ING
    DEV --> MQ
    ING --> API
    ING --> KC
    ING --> RT
    ING --> HA
    API --> PG
    API --> RD
    API --> OBJ
    MQ --> MA --> NATS
    HA --> NATS
    NATS --> TW --> PG
    NATS --> RW --> PG
    NATS --> RT
    RW --> NW
    API -. outbox .-> CW
    CW --> MQ
    CW -->|Dynamic Security| MQ
    OW --> OBJ
    OW --> CW
```

## Critical data flows

### Telemetry (MQTT)

```mermaid
sequenceDiagram
    participant D as Device
    participant B as Mosquitto
    participant A as mqtt-ingestion-adapter
    participant J as JetStream
    participant W as telemetry-worker
    participant P as PostgreSQL
    D->>D: write event to local spool
    D->>B: PUBLISH telemetry (QoS 1)
    B-->>D: PUBACK (not durable proof)
    B->>A: deliver via $share/ingest
    A->>A: validate, resolve DeviceContext from registry
    A->>J: publish Nats-Msg-Id = event_id
    J-->>A: publish ACK
    A->>B: PUBLISH ingest/ack (event_id or acked_through_seq)
    B->>D: ingest/ack
    D->>D: delete from spool
    J->>W: deliver (pull consumer)
    W->>P: BEGIN, set tenant, insert rows + dedupe row, COMMIT
    W-->>J: ACK
```

### Command

```mermaid
sequenceDiagram
    participant U as User (console)
    participant API as api
    participant P as PostgreSQL
    participant C as command-worker
    participant B as Mosquitto
    participant D as Device
    U->>API: POST /devices/{id}/commands + Idempotency-Key
    API->>P: one tx: command row + desired state + outbox row
    API-->>U: 202 {command_id, status: accepted}
    C->>P: claim outbox row (lease)
    C->>B: PUBLISH commands (QoS 1)
    C->>P: status = published
    B->>D: command
    D->>B: commands/ack type=received
    D->>B: commands/ack type=result
    B->>C: acks (shared subscription)
    C->>P: status received / succeeded / failed
    C-->>U: status via realtime-gateway
```

HTTP-only devices follow the same flows through `http-ingestion-adapter` (HTTP 202 is the ingest ACK; commands by long-poll). See [integration-architecture](integration-architecture.md).
