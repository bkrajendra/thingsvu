# Terminology

Status: Accepted · Last reviewed: 2026-12-07

Use these terms exactly in code (entities, DTOs, routes, UI copy). If a new concept needs a word, add it here first.

| Term | Definition | Code name | Not to be confused with |
|---|---|---|---|
| Platform | The ThingsVU Cloud deployment as a whole | n/a | Tenant |
| Tenant | A customer account. Owns users' memberships, sites, devices, data. Identified by immutable `tenant_id` (UUID) | `Tenant`, `tenant_id` | Organization |
| Tenant slug | Human-readable, mutable label used in `{slug}.iotcloud.com`. Never an authorization key | `slug` | Tenant ID |
| Tenant domain | Exact hostname mapped to a tenant in `tenant_domains` | `TenantDomain` | Slug |
| Organization | Keycloak's identity grouping used for login brokering only. Not the source of authorization | n/a in app code | Tenant |
| User | A person, internal `users.id`, linked to one or more identities | `User` | Identity |
| Identity | An OIDC subject: the pair `(iss, sub)` | `UserIdentity` | Email |
| Membership | Proof that a user belongs to a tenant, with status and version | `TenantMembership` | Role |
| Role | Named permission set inside a tenant | `Role` | Scope |
| Scope | Resource boundary for a role assignment (site, zone, gateway, device) | `ResourceMembership` | Role |
| Site | Physical location (plant, building, home) | `Site` | Zone |
| Zone | Area inside a site (floor, line, room) | `Zone` | Site |
| Device | A physical or logical thing that sends data, with immutable `device_id` | `Device` | Device identity |
| Device model | Product type: capabilities, metric catalogue, command schemas | `DeviceModel` | Device profile (old Phase 1.1 term, retired) |
| Device credential | Secret or certificate a device authenticates with. Has its own lifecycle | `DeviceCredential` | Device |
| Credential tier | A = mTLS certificate, B = HMAC-signed requests, C = legacy static token (time-boxed) | `credential_type` | |
| Gateway | A device that relays data for child devices. Children keep their own identity | `Device` with `is_gateway` + `GatewayChild` | Site |
| Claim code | Single-use, expiring secret proving a user may take ownership of a device | `ClaimCode` | Credential |
| Ownership epoch | Counter that increases each time a device changes tenant; stamped on every event | `ownership_epoch` | |
| Telemetry | Time-stamped measurements sent by a device | `TelemetryEvent` | Event |
| Measurement | One named value in a telemetry event (`temperature_c = 27.4`) | `Measurement` | Data point |
| Metric | Declared measurement name in a device model's catalogue, with type and unit | `Metric` | Prometheus metric (operational, unrelated) |
| Data point | One stored row: device, metric, time, value | telemetry row | Measurement |
| Device event | Non-measurement occurrence from a device (boot, sleep, local alarm) | `DeviceEvent` | Domain event |
| Domain event | Internal message on NATS describing something that happened | event on subject `iot.*` | Device event |
| Desired state | Target configuration set by cloud/user/automation, versioned | `desired` | Reported state |
| Reported state | Configuration last confirmed by the device, versioned | `reported` | Desired |
| Command | Durable instruction to a device with `command_id`, expiry, lifecycle | `Command` | Desired-state change |
| Ingest ACK | Application-level confirmation that an event is durably accepted (after JetStream ACK). Different from MQTT PUBACK | `ingest/ack`, HTTP 202 | PUBACK |
| Rule | Declarative condition that produces alerts | `Rule` | Alert |
| Alert | An instance raised by a rule, with severity and lifecycle | `Alert` | Notification |
| Notification | A message delivered to a person or system about an alert | `Notification` | Alert |
| Firmware release | Signed, immutable artifact + manifest | `FirmwareRelease` | Campaign |
| Campaign | Staged rollout of a release to a target set | `OtaCampaign` | Release |
| Connectivity states | `connected` (MQTT session open), `recently_seen` (any traffic within window), `telemetry_stale` (no telemetry for N × expected interval), `healthy` (device-reported health OK). Not interchangeable | `connectivity_state` | |
| Process role | A separately deployed process built from the monorepo (api, adapters, workers, gateway) | `apps/*` | Microservice |

Retired terms (Phase 1.1): "device profile" (use device model), "attributes" (use reported state), "control schema / tenant schema" (pooled tables + RLS).
