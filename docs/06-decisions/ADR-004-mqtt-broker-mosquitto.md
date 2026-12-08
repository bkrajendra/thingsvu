# ADR-004: MQTT broker is Eclipse Mosquitto 2.1, open source only

## Status
Accepted (2026-12-07). Replaces EMQX as the default broker named in spec v2.1.

## Context
The broker must be 100% open source (OSI licence), self-hostable on Kubernetes, with no node-count, hosted-service or commercial-use restriction. EMQX 5.9+ is BSL 1.1: clustering and offering it as a hosted service need a commercial agreement, which a multi-tenant IoT SaaS may trigger. The first release runs one node and does not need a broker cluster.

## Decision
- Eclipse Mosquitto 2.1 (EPL-2.0 / EDL-1.0), single-replica `StatefulSet`, PVC with `persist-sqlite` and the Dynamic Security state file, `LoadBalancer` on 8883.
- Listeners: 8883 mTLS (`require_certificate`, `use_identity_as_username`); a separate listener for the time-boxed token tier; an internal TLS listener for adapters. No plaintext listener outside the cluster; anonymous access disabled.
- Authorization through Dynamic Security, written only by `broker-sync` from PostgreSQL: one role per tenant (`tenant:{tenant_id}:device`, topics scoped with `%u`), one client per device, roles for internal identities. Reconcile on start-up and periodically, apply lifecycle events immediately.
- Per-device and per-tenant message quotas live in the MQTT ingestion adapter, because Mosquitto has no per-tenant rate limiting.
- Broker-agnostic contract: firmware, topics, envelopes, adapters and command worker use standard MQTT 3.1.1/5.0 only. Changing broker means a new `broker-sync`, new manifests and a migration runbook, nothing else.
- Scale path: Apache BifroMQ (Apache 2.0). A licensed EMQX cluster is a paid fallback only.

## Alternatives considered
| Option | Why not now |
|---|---|
| EMQX 5.9+ | BSL 1.1, commercial agreement for clustering and hosted use |
| EMQX 5.8.x | Apache 2.0 but frozen, no fixes |
| BifroMQ | Incubating, JVM footprint; kept as scale path |
| HiveMQ CE | Single node only, Java extension work for auth |
| VerneMQ | Official binaries under a separate EULA |
| NanoMQ | Edge-focused |

## Consequences
- Broker restart disconnects all devices; devices spool and reconnect with jittered backoff. Outage window is documented in operations.
- Single-threaded event loop must be benchmarked at forecast load before pilot.
- No built-in per-tenant metrics: `$SYS` via exporter, tenant usage computed in the adapter.
- Revocation = registry state + Dynamic Security disable (kicks live session) + CRL update; tested end to end.
- The scale trigger (spec v2.2 §26 item 15) is still open.

## References
- docs/01-architecture/integration-architecture.md, docs/04-contracts/device-protocols/mqtt-topics.md
- Spec v2.2 §9.1 (docs/archive/thingsvu-cloud-spec-v2.2.md)
- https://www.emqx.com/en/content/license-faq, https://mosquitto.org/blog/2026/01/version-2-1-0-released/, https://bifromq.apache.org/docs/get_started/intro/
