# Deployment architecture

Status: Accepted · Source: spec v2.2 §4, §5, §9.1, §19 · Last reviewed: 2026-12-07

## Pilot topology (accepted)

One VPS running single-node k3s. This is a cost choice, not an architecture constraint: no code may assume co-location.

```mermaid
flowchart TB
    Internet((Internet))
    CF[Cloudflare: proxied HTTP hosts]
    Internet --> CF
    subgraph VPS[VPS: single-node k3s]
        TR[Traefik ingress :443]
        LB[ServiceLB :8883]
        subgraph ns-app[namespace thingsvu]
            API[api]
            HA[http-ingestion-adapter]
            MA[mqtt-ingestion-adapter]
            TW[telemetry-worker]
            CW[command-worker]
            RW[rules-worker]
            NW[notification-worker]
            RT[realtime-gateway]
            WEB[web static]
        end
        subgraph ns-data[namespace thingsvu-data]
            PG[(PostgreSQL + Timescale<br/>StatefulSet, PVC)]
            NATS[(NATS JetStream<br/>StatefulSet R1, PVC)]
            MQ[Mosquitto 2.1<br/>StatefulSet 1 replica, PVC]
            VK[(Valkey)]
            KC[Keycloak + own DB]
        end
        subgraph ns-obs[namespace observability]
            AL[Alloy DaemonSet]
            PR[Prometheus]
            LK[Loki]
            GF[Grafana]
        end
    end
    CF --> TR
    Internet -->|DNS-only mqtt, device hosts| LB
    Internet -->|DNS-only device host| TR
    PG -->|WAL archive| OFF[(Off-box object storage,<br/>separate account)]
```

## Rules that hold on any topology

- API and every worker are separate Deployments (or at least separate commands) and can be replicated.
- Persistent state only in PostgreSQL, JetStream, broker persistence and object storage, all on PVCs or external services.
- Config, secrets, certificates and migrations are outside images. Migrations run as a Kubernetes Job with the migrator role before rollout.
- Resource requests and limits on every pod.
- Network policies: only adapters and workers reach NATS; only `broker-sync` and internal identities reach the broker's internal listener; only `api` and workers reach PostgreSQL with their own roles.
- Backups leave the VPS (see [backup-and-recovery](../07-operations/backup-and-recovery.md)).

## Known single-node limits (documented, accepted)

| Component | Failure effect | Mitigation now |
|---|---|---|
| Mosquitto (1 replica) | Restart drops all MQTT sessions | Devices spool and reconnect with jitter; session expiry delivers queued commands |
| JetStream R1 | Disk loss loses accepted but unconsumed events | Device spool retention > snapshot interval; daily stream snapshot |
| PostgreSQL single instance | Restart = API and worker errors | Retries with backoff; PITR for loss |
| Whole VPS | Full outage | Timed restore runbook to a new VPS; RTO target 4 h |

## Scaling path

1. Add CPU/RAM; add replicas of stateless roles.
2. Move PostgreSQL to a separate node or managed service; add a replica.
3. JetStream to 3 nodes, R3 for critical streams.
4. Broker: BifroMQ cluster (or licensed EMQX) per ADR-004; only `broker-sync` and manifests change.
5. Dedicated cells for enhanced-isolation tenants.

Triggers come from measured SLO degradation or forecast saturation (see [monitoring](../07-operations/monitoring.md)), not device counts.
