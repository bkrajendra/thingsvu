# Logging and observability

Status: Accepted · Source: spec v2.2 §18, ADR-011 · Last reviewed: 2026-12-07

## Stack

OpenTelemetry SDK in every process role; Prometheus for operational metrics; Loki for logs; Grafana for dashboards and alerting; Grafana Alloy (DaemonSet) as the collector. Promtail is not used. Traces to Tempo when tracing is enabled.

## Logs

- JSON via pino (`nestjs-pino`). One line per event.
- Required fields: `timestamp`, `level`, `service`, `version`, `environment`, `trace_id`, `span_id`, `correlation_id`, `msg`.
- Context fields when known: `tenant_id`, `device_id`, `command_id`, `event_id`, `user_id`. These are fields, never Loki labels.
- Loki labels limited to: `namespace`, `app`, `level`, `environment`.
- Never log: passwords, tokens (access, refresh, device), session ids, private keys, claim codes, HMAC secrets, full device payloads, personal data beyond ids. Redaction list lives in `packages/observability`.
- Levels: `error` (needs action), `warn` (degraded, handled), `info` (lifecycle and business milestones), `debug` (off in production).

## Correlation and tracing

- Accept `traceparent` (W3C) at ingress; generate if absent. Return `X-Correlation-Id`.
- Propagate trace context through NATS headers, outbox rows and MQTT user properties (MQTT 5) for commands.
- Span names: `<role>.<operation>` (`api.commands.create`, `ingest.mqtt.publish_jetstream`).

## Metrics

- Naming: `thingsvu_<area>_<name>_<unit>` (`thingsvu_ingest_events_total`, `thingsvu_ingest_ack_latency_seconds`).
- Allowed labels: `service`, `route`, `method`, `status_class`, `result`, `transport`, `plan`, `stream`, `consumer`. Never `tenant_id`, `device_id`, `user_id`, request ids.
- Per-tenant usage is computed in the database (usage module), not Prometheus.
- Minimum per role: request/consume rate, errors, latency histogram, in-flight, dependency latency, queue/lag.

Key metrics: API p50/p95/p99 and error rate; auth failures and authz denials; DB pool saturation; broker connections, connect/auth failures, dropped messages; adapter receive/publish/error rates; JetStream publish ACK latency; consumer lag and oldest unacked age; redeliveries and quarantine rate; Timescale insert latency, chunk growth, compression and retention job status; command accepted/published/acked/failed/expired; device ACK latency; OTA progress and failure rate; WAL archive lag; backup age.

## Health checks

- `GET /health/live`: process alive, no dependency checks.
- `GET /health/ready`: dependencies the role needs (DB, NATS, broker, Valkey) reachable within timeout.
- Kubernetes probes use these; readiness failure removes the pod from service without restarting it.

## Alerting standards

- Every alert has: severity, summary, runbook link (`docs/07-operations/troubleshooting.md#...`), owner.
- Page only on user-visible impact or imminent data loss (ingest ACK failures, consumer lag growing, backup stale, disk > 85%). Everything else is a ticket.
- Alert on symptoms (SLO burn) before causes.
