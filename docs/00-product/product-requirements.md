# Product requirements

Status: Accepted · Source: spec v2.2 §1.1, §4, §19, §21, §22 · Last reviewed: 2026-12-07

Requirement IDs are stable. Feature specs reference them.

## Functional requirements

| ID | Requirement | Domain doc |
|---|---|---|
| FR-TEN-1 | Platform admin creates, suspends, reactivates and deletes tenants. Deletion is asynchronous, idempotent and audited | [tenant-management](../03-domain/tenant-management.md) |
| FR-TEN-2 | Each tenant has a console hostname `{slug}.iotcloud.com`, branding and enabled login methods served by a public bootstrap endpoint | tenant-management |
| FR-IAM-1 | Users sign in through Keycloak (password, Google, later enterprise SSO). One person may belong to several tenants | [user-and-access-management](../03-domain/user-and-access-management.md) |
| FR-IAM-2 | Tenant roles (Owner, Admin, Site Admin, Operator, Viewer, Integrator) with optional site, zone, gateway or device scope | user-and-access-management |
| FR-IAM-3 | Membership or role removal takes effect within a documented maximum time (target 60 s) | user-and-access-management |
| FR-DEV-1 | Tenants organise devices into sites, zones and gateways | [device-management](../03-domain/device-management.md) |
| FR-DEV-2 | Devices follow an explicit lifecycle (manufactured to retired) with audited transitions | device-management |
| FR-DEV-3 | Devices are claimed with a single-use claim code or QR, or approved through an industrial provisioning flow | [device-provisioning](../03-domain/device-provisioning.md) |
| FR-DEV-4 | Every device has its own credential: mTLS certificate (preferred), HMAC key, or time-boxed legacy token. Credentials rotate with overlap and can be revoked | device-provisioning |
| FR-DEV-5 | Devices can be transferred between tenants and quarantined through a security workflow | device-management |
| FR-TEL-1 | Devices send telemetry over MQTT or HTTPS with the same envelope and guarantees | [telemetry-management](../03-domain/telemetry-management.md) |
| FR-TEL-2 | Users view latest values, history with aggregation (raw, 1 min, 1 h, 1 d) and export | telemetry-management |
| FR-TEL-3 | Retention per tenant plan | telemetry-management |
| FR-CMD-1 | Users and automations issue commands; status shows accepted, published, received, executing, succeeded, failed, expired | [command-and-state](../03-domain/command-and-state.md) |
| FR-CMD-2 | Desired and reported state are stored and shown separately with versions | command-and-state |
| FR-RUL-1 | Declarative rules (threshold, range, duration, hysteresis) raise alerts with severity and acknowledgement | [rules-and-notifications](../03-domain/rules-and-notifications.md) |
| FR-NOT-1 | Notifications by email, push and SMS; signed outbound webhooks | rules-and-notifications |
| FR-OTA-1 | Signed firmware releases, staged campaigns (canary, waves), pause, abort, rollback | [firmware-ota](../03-domain/firmware-ota.md) |
| FR-UI-1 | Web console (React) for all of the above; mobile app consumes the same API | [web-console feature](../05-features/web-console/spec.md) |
| FR-OPS-1 | Per-tenant quotas and usage metering | [tenant-management](../03-domain/tenant-management.md) |
| FR-AUD-1 | Security-sensitive actions are audited (see security architecture) | [security-architecture](../01-architecture/security-architecture.md) |

## Non-functional requirements

| ID | Requirement | Target / rule |
|---|---|---|
| NFR-REL-1 | Delivery semantics | At-least-once end to end; every consumer and write idempotent; never claim exactly-once |
| NFR-REL-2 | Telemetry durability | Device deletes a spooled event only after the application-level ingest ACK |
| NFR-REL-3 | Restart tolerance | Any API or worker process can restart without data loss or duplicate effects |
| NFR-SEC-1 | Tenant isolation | Pooled PostgreSQL + RLS, broker ACLs, tenant-scoped subjects, caches, storage, WebSocket rooms, logs |
| NFR-SEC-2 | Device identity | Unique per device; no shared fleet credentials; anonymous MQTT disabled |
| NFR-SEC-3 | Browser tokens | None. BFF with `HttpOnly` session cookie and CSRF protection |
| NFR-DR-1 | RPO (pilot target) | ≤ 15 min for PostgreSQL data, only once WAL archiving is live |
| NFR-DR-2 | RTO (pilot target) | ≤ 4 h, measured by a timed restore |
| NFR-CAP-1 | Initial scale | 100 to 1,000 devices; capacity set from load tests in workload units (msg/s, payload size, reconnect rate), not device count |
| NFR-PERF-1 | Latency | No end-to-end promise over the Internet; publish p50/p95/p99 per segment (API to record, record to broker, broker to device receipt, receipt to result, result to UI) |
| NFR-A11Y-1 | Console accessibility | WCAG 2.2 AA |
| NFR-OBS-1 | Observability | Structured logs, metrics, traces for every process role; bounded label cardinality |
| NFR-LIC-1 | Licensing | Infrastructure components under OSI-approved licences without hosted-service or node-count limits |

## Quotas defined per plan

Registered devices, concurrent connections, connect rate, messages per second and per day, payload and batch size, telemetry keys per device, distinct metric names per tenant, retained messages and offline queue size, retention, API requests, WebSocket sessions and subscriptions, rules, notification recipients, webhook endpoints, firmware storage and concurrent OTA downloads, exports.

Enforcement point: broker or ingress for connections, ingestion adapters for message quotas, API for HTTP, workers for queues, database and object storage for retention. Soft warning before hard throttling where the plan allows. Safety-critical traffic is never dropped silently.
