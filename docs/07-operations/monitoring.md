# Monitoring

Status: Target · Stack: [ADR-011](../06-decisions/ADR-011-observability-stack.md) · Last reviewed: 2026-12-07

## Dashboards
| Dashboard | Key panels |
|---|---|
| Platform overview | Role up/down, error rate, p95 latency, ingest rate, consumer lag |
| API | Request rate, 4xx/5xx, latency p50/p95/p99, auth failures, authz denials, DB pool saturation |
| MQTT broker | Connections, connect churn, auth failures, publish rate by QoS, dropped messages (`$SYS` exporter) |
| Ingestion | Accepted / duplicate / rejected by reason, JetStream publish latency, quota throttles |
| JetStream | Stream bytes vs limit, consumer pending, redeliveries, quarantine rate, oldest unacked age |
| Database | Connections, slow queries, WAL growth, chunk count, compression and retention job status |
| Commands and OTA | Command outcomes, ACK latency, campaign progress, rollback rate |

## Alerts (initial)
| Alert | Condition | Severity |
|---|---|---|
| Role down | Readiness failing 2 min | Critical |
| Ingest stalled | Accepted events = 0 for 10 min while devices connected > 0 | Critical |
| Consumer lag | Oldest unacked > 5 min | Warning; > 15 min Critical |
| JetStream storage | > 80% of limit | Warning; > 90% Critical (adapters start 503) |
| Backup | Last successful base backup > 26 h or WAL lag > 5 min | Critical |
| Certificates | Server cert expires < 14 d | Warning |
| Auth failures spike | Device auth failures > 10x baseline | Warning |
| Disk | Node disk > 80% | Warning |

## External check
An off-box uptime probe (for example a free external monitor) hits `app` and `device` health endpoints, because the Grafana stack shares the node it watches.

## Label rules
No `tenant_id`, `device_id` or user ids as Prometheus labels or Loki index labels. Per-tenant usage is a product report from the database, not a metric.
