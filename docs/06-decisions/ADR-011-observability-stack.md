# ADR-011: Observability with OpenTelemetry, Prometheus, Loki, Grafana and Alloy

## Status
Accepted (2026-12-07).

## Decision
- OpenTelemetry SDK in every process role for traces and metrics; collector-independent instrumentation.
- Prometheus for bounded operational metrics; Loki for logs; Grafana for dashboards and alerts; Grafana Alloy as a DaemonSet for collection. No Promtail. Tempo only when tracing is enabled.
- Structured JSON logs with `service`, `version`, `trace_id`; `tenant_id`, `device_id`, `command_id` as log fields only, never as Prometheus labels or Loki index labels.
- Device telemetry never goes into Prometheus.
- Never log credentials, tokens, keys or full device payloads.

## Alternatives considered
- ELK/OpenSearch: heavier on one VPS.
- SaaS (Grafana Cloud, Datadog): recurring cost and data egress; possible later for off-site alerting.

## Consequences
- The stack runs on the same node at first; an external uptime check is still needed so a node failure is noticed.

## References
- docs/02-engineering/logging-and-observability.md, docs/07-operations/monitoring.md
- Spec v2.2 §18
