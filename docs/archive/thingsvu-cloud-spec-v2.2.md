# ThingsVU Cloud IoT Platform
## Revised Enterprise Multi-Tenant Architecture & Technical Specification

**Document version:** 2.2  
**Status:** Proposed architecture for technical review. v2.2 records the decisions taken on 7 December 2026 on top of v2.1  
**Review date:** 7 December 2026  
**Supersedes:** v2.1 (6 December 2026), `iot-cloud-architecture-blueprint.md` version 1.0, and the Phase 1.1 `design.md` where they conflict  
**Initial product scope:** Industrial IoT (IIoT), gateways, sensor telemetry, smart-home devices, automation and remote device management  
**Initial workload range:** 100–1,000 devices, with a design that can scale beyond this through measured horizontal expansion  

---

## 0. What changed in v2.2

v2.2 keeps every v2.1 control unless this section or a section marked **(v2.2)** says otherwise.

| # | Decision (7 Dec 2026) | Where | Effect |
|---|---|---|---|
| D1 | **Tenancy is frozen on pooled PostgreSQL with Row-Level Security.** The Phase 1.1 schema-per-tenant implementation is migrated, not extended | §6.2, §8.8, §24 | No new code may use `tenant_{slug}` schemas or `search_path` switching |
| D2 | **HTTPS device ingestion is a supported first-class path** alongside MQTT, for devices that cannot run MQTT. It runs on a dedicated device hostname and process role, never through the user-facing REST API | §2, §5.1, §6.4, §10.6 | Principle 2 reworded; new `http-ingestion-adapter` role; same envelope, idempotency and ACK semantics as MQTT |
| D3 | **Device tenant resolution comes only from the authenticated device credential**, for both MQTT and HTTP. Hostnames, paths, headers, topics and payload fields never select a device's tenant | §6.4 | Global credential registry, fail-closed checks, transaction-local RLS context |
| D4 | **MQTT broker must be 100% open source and self-hostable on Kubernetes.** Initial broker: **Eclipse Mosquitto 2.1, single node**, with its Dynamic Security plugin kept in sync from PostgreSQL. EMQX is no longer the default because 5.9+ is BSL 1.1 (clustering and hosted-service use need a commercial agreement) | §3, §9.1, §10.1 | Broker-agnostic contracts; documented upgrade path to Apache BifroMQ |
| D5 | **Web console is rebuilt from scratch in React** with Tailwind CSS, shadcn/ui and Base UI. The Phase 1.1 Angular console is retired, not migrated. A separate UI design spec will follow; §15.5 proposes the layout and screens for review | §15 | Angular code is reference only |

Where a v2.1 paragraph still names EMQX for a generic broker capability (ACLs, connection limits, session handling), read it as "the MQTT broker". Broker-specific behaviour for the selected broker is defined in §9.1.

---

## 1. Purpose and scope

This document defines the target architecture for ThingsVU Cloud, a multi-tenant IoT platform for device connectivity, telemetry ingestion, device management, automation, remote commands, alerts, firmware delivery, and web/mobile access.

The initial deployment may intentionally use one Contabo VPS and single-node k3s to control cost. That is an infrastructure and commercial decision, not a reason to weaken the platform contracts. The application architecture must keep process roles, tenant isolation, event contracts, device identity, persistence boundaries, and recovery procedures independent of the number of nodes. Availability characteristics can be improved later through infrastructure changes, while the code-level contracts described here should remain stable.

### 1.1 Product capabilities in scope

- Tenant and organization onboarding, tenant branding, and domain mapping.
- Human user authentication, enterprise SSO, RBAC, and site-level authorization.
- Device registration, claiming, provisioning, certificate lifecycle, and ownership transfer.
- MQTT connectivity for constrained devices, gateways, and industrial equipment.
- Telemetry ingestion, validation, normalization, time-series storage, querying, and export.
- Device status, desired/reported state, digital twins, and remote commands.
- Rules, alarms, notifications, outbound webhooks, and audit trails.
- Firmware artifact storage, signed releases, staged OTA deployments, and rollout monitoring.
- Web console and mobile application APIs, including real-time updates.
- Per-tenant quotas, usage metering, retention controls, and operational isolation.

### 1.2 Explicit non-goals for the first release

The first release should not attempt to provide all of the following unless a confirmed customer requirement exists:

- Active-active multi-region command execution.
- A general-purpose industrial SCADA replacement.
- Arbitrary customer-authored code executing inside the platform.
- A full billing and subscription-management system before usage metering is reliable.
- One Kubernetes namespace, database schema, or Keycloak realm per tenant by default.
- Direct browser-to-MQTT access as the default web application communication pattern.

### 1.3 Architecture terminology

The platform has three logical planes:

1. **Management/control plane:** tenant lifecycle, identity, device registry, policy, configuration, firmware campaigns, and platform administration.
2. **Device connectivity and data plane:** MQTT connections, telemetry, reported state, command delivery, device events, and broker-level authorization.
3. **Application/experience plane:** REST APIs, WebSockets, web/mobile applications, dashboards, alert management, and customer integrations.

The planes are logical boundaries. They may share a repository and some deployment infrastructure, but must have separate scaling, authorization, resource, and failure policies.

---

## 2. Architecture principles

1. **Tenant context is established by trusted server-side identity and membership checks.** A hostname or request header is a tenant selector, not proof of authorization.
2. **(v2.2) Device traffic does not traverse the user-facing NestJS REST API.** Devices connect either to the MQTT endpoint or to the dedicated HTTPS device-ingestion endpoint (§10.6). Both are served by device-plane process roles with their own hostname, authentication, rate limits and scaling, and both feed the same durable processing pipeline.
3. **At-least-once delivery is the practical default.** Consumers and database writes must be idempotent. The platform must not claim exactly-once device execution.
4. **Every device has an independent identity.** Do not use shared fleet passwords or credentials shared by all devices of a product model.
5. **Tenant isolation is enforced at every boundary:** API, database, MQTT ACL, event backbone, cache, object storage, WebSocket fan-out, exports, logs, and support tooling.
6. **Durable state has an authoritative store.** Redis/Valkey is an ephemeral cache, not the source of truth for device ownership, commands, audit history, or desired/reported state.
7. **Stateful components are treated as distributed systems.** Replicas, persistent storage, quorum, backup, restore, and upgrade behavior are designed explicitly.
8. **Capacity is measured in workload units, not device count alone.** Message rate, payload size, connection churn, fan-out, retention, and query workload determine capacity.
9. **Begin with a modular monolith, not a large collection of independently developed microservices.** Split process roles where isolation or scaling requires it.
10. **Security-sensitive actions are auditable.** This includes tenant administration, identity changes, credential operations, command issuance, OTA approvals, and support access.
11. **Tenant selection is not tenant authorization.** Hostnames, headers, URL parameters, and client-selected workspaces identify the tenant being requested; the server must independently verify membership and permissions on every protected request.
12. **Durability is an end-to-end contract.** Broker acceptance, event-store acceptance, database commit, device receipt, and physical execution are distinct milestones and must not be reported as equivalent.

---

## 3. Recommended logical architecture

```mermaid
flowchart TB
    subgraph EDGE[Cloudflare Edge]
        DNS[DNS and TLS]
        WAF[WAF, DDoS protection and rate limits]
        HOST[Wildcard DNS to ThingsVU ingress; host-aware SPA]
        APIEDGE[API and WebSocket proxy]
        MQTTEDGE[Native MQTT TCP: DNS-only; WSS: HTTPS proxy]
        DEVEDGE[Device HTTPS device.iotcloud.com: DNS-only for mTLS]
    end

    subgraph CLIENTS[Clients]
        WEB[React Web Console: Tailwind, shadcn/ui, Base UI]
        MOBILE[iOS / Android App]
        DEV[IoT Devices and Industrial Gateways]
    end

    subgraph APP[Application and Management Plane]
        INGRESS[Traefik / Ingress]
        API[NestJS Control Plane API]
        AUTH[Keycloak / OIDC]
        WS[Real-time WebSocket Gateway]
        APIWORK[Command, provisioning and notification workers]
    end

    subgraph IOT[Device Connectivity and Data Plane]
        EMQX[MQTT Broker: Mosquitto 2.1 single node]
        ADAPTER[MQTT Ingestion Adapter]
        HTTPADAPTER[HTTP Device Ingestion Adapter]
        NATS[NATS JetStream Cluster]
        TELWORK[Telemetry Consumers]
        RULES[Rules and Alert Consumers]
    end

    subgraph DATA[Persistence and Object Storage]
        PG[(PostgreSQL + TimescaleDB)]
        REDIS[(Redis / Valkey - optional ephemeral state)]
        R2[(Object Storage: firmware, exports and archives)]
    end

    subgraph OPS[Operations]
        O11Y[OpenTelemetry, Prometheus, Grafana, Loki]
        BACKUP[Backup, PITR and DR storage]
    end

    WEB --> HOST
    MOBILE --> WAF
    DEV --> MQTTEDGE
    DEV --> DEVEDGE
    DEVEDGE --> HTTPADAPTER
    HTTPADAPTER --> NATS
    DNS --> WAF
    HOST --> WEB
    WAF --> APIEDGE
    APIEDGE --> INGRESS
    INGRESS --> API
    INGRESS --> AUTH
    API --> PG
    API --> REDIS
    API --> EMQX
    API --> R2
    API --> WS
    WS --> NATS

    MQTTEDGE --> EMQX
    EMQX --> ADAPTER
    ADAPTER --> NATS
    NATS --> TELWORK
    NATS --> RULES
    TELWORK --> PG
    RULES --> PG
    RULES --> APIWORK
    APIWORK --> EMQX
    APIWORK --> R2

    API --> O11Y
    EMQX --> O11Y
    NATS --> O11Y
    PG --> O11Y
    O11Y --> BACKUP
    PG --> BACKUP
    R2 --> BACKUP
```

### 3.1 Important integration qualification (v2.2)

The diagram includes two **ingestion adapters**, one for MQTT and one for HTTPS. Both are ThingsVU services; neither depends on a broker-specific data-integration feature, so the broker can be replaced without changing the pipeline.

The MQTT ingestion adapter:

- Connects to the broker using a dedicated internal MQTT identity over TLS.
- Uses MQTT shared subscriptions (`$share/ingest/...`) to distribute work across active adapter replicas. Shared subscriptions are load balancing, not a durable queue.
- Validates the topic and event envelope, and resolves the registered device identity.
- Publishes normalized events to JetStream and waits for the JetStream publish acknowledgement.
- Emits a ThingsVU application-level ingestion acknowledgement to the device or gateway after durable acceptance.
- Uses event IDs and sequence numbers to make retries safe.

The HTTP ingestion adapter (§10.6) performs the same validation, normalization, JetStream publish and acknowledgement, with the HTTP response acting as the ingest ACK.

Do not document a broker-to-NATS bridge or a broker data-integration sink as part of the architecture.

---

## 4. Deployment model and workload sizing

### 4.1 Initial deployment choice

The initial cost-controlled deployment may use one Contabo VPS with single-node k3s. This is an accepted deployment choice for the first release. The platform code must not assume that the API, MQTT broker, event backbone, workers, and database will always live on the same node, but there is no requirement to operate a multi-node cluster before the product needs it.

Keep the following application-level properties from day one:

- API, ingestion adapter, telemetry worker, command worker, rules worker, and real-time gateway are separate process roles, even when packaged from one monorepo.
- Stateless application roles can be replicated without changing business logic.
- Persistent state is kept in PostgreSQL/TimescaleDB, JetStream, or object storage, not in container writable layers or local application memory.
- All internal communication uses versioned API/event contracts, not localhost assumptions or shared process memory.
- Configuration, secrets, certificates, and migrations are externalized from application images.
- Backups are stored outside the VPS and restore procedures are tested.

When workload grows, the first scaling action can be adding CPU/RAM or replicas for stateless services. Stateful services can then be separated or moved to managed/clustered offerings as required. A move from one node to multiple nodes should not require redesigning tenant authorization, MQTT topics, message envelopes, database ownership, or command semantics.

### 4.2 Infrastructure boundaries

Treat Kubernetes, ingress, storage classes, load balancing, and node placement as deployment concerns. Keep their configuration in Helm/Kustomize/Terraform and deployment runbooks, rather than embedding infrastructure assumptions into domain modules.

The application must tolerate:

- Restart of any API or worker process.
- Duplicate delivery of internal events.
- Temporary loss of PostgreSQL, the MQTT broker, NATS, Redis/Valkey, or object storage.
- Rolling application upgrades with old and new event-schema versions coexisting during a migration window.
- A worker being moved to another node without changing its identity or tenant scope.

### 4.3 Capacity must be measured by workload, not device count

A device count is not a useful capacity measure without a publish interval, message size, connection pattern, and retention policy.

For first-order planning:

```text
messages_per_second = connected_devices × average_messages_per_device_per_second
messages_per_day    = messages_per_second × 86,400
raw_bytes_per_day   = messages_per_day × average_payload_bytes
raw_storage_bytes   = raw_bytes_per_day × retention_days
```

Example only: 1,000 devices publishing one 500-byte event every second produce 86.4 million events and approximately 43.2 GB of raw payload per day, before indexes, WAL, replication, backups, protocol overhead, and storage-engine overhead. This is an illustration, not a sizing guarantee.

Capacity tests must vary:

- Connected devices and simultaneous reconnects.
- Messages per device per second and burst size.
- Average and maximum payload size.
- QoS mix, retained messages, session expiry, and command traffic.
- Number of subscribers receiving the same event (fan-out).
- Telemetry retention, aggregate queries, and concurrent dashboard users.
- Batch insert size, TimescaleDB compression/columnstore behavior, and index size.

Record measured throughput, CPU, memory, disk write rate, queue lag, DB insert latency, and query latency. Set scale thresholds from load-test results rather than fixed statements such as “one VPS supports N devices”.

## 5. Cloudflare, DNS, hostname routing and ingress

### 5.1 Hostname design

Recommended public endpoints:

| Hostname | Purpose | Handling |
|---|---|---|
| `app.iotcloud.com` | Default console / platform landing page | Wildcard-capable ThingsVU ingress serves the same React application bundle |
| `*.iotcloud.com` | Tenant console hostnames such as `acme.iotcloud.com` | Cloudflare wildcard DNS points to ThingsVU ingress; ingress forwards the original validated host to the application |
| `api.iotcloud.com` | Shared REST API, mobile API, and integrations | HTTPS through Cloudflare to ThingsVU ingress |
| `auth.iotcloud.com` | Keycloak OIDC endpoints | HTTPS through Cloudflare to ThingsVU ingress |
| `mqtt.iotcloud.com` | Native MQTT over TLS, TCP 8883 | DNS-only record to the MQTT broker; TLS terminates at the broker |
| `device.iotcloud.com` | (v2.2) HTTPS device ingestion, command polling, state and OTA manifest for non-MQTT devices | DNS-only record to the ThingsVU ingress when devices use mTLS, so the client certificate reaches the origin; may be proxied through Cloudflare only for the HMAC-signed tier (§10.6). Routed to `http-ingestion-adapter`, never to the user-facing `api` |
| `mqtt-ws.iotcloud.com` | MQTT over WebSockets, WSS 443 | Optional HTTPS/WebSocket proxy to the MQTT broker; use only for clients that need MQTT over WebSockets |

Tenant subdomains under `iotcloud.com` are hostnames in ThingsVU's own Cloudflare zone. They are not customer-owned vanity domains and do not require Cloudflare for SaaS.

### 5.2 Recommended frontend and tenant-host routing

**Recommendation: keep hostname resolution in ThingsVU's own ingress/API. Do not introduce a Cloudflare Worker just to identify the tenant.** Cloudflare should primarily provide DNS, TLS at the edge, HTTP proxy/CDN, basic WAF/rate limiting, and DDoS protection. ThingsVU should own tenant-domain lookup, branding, authentication context, and authorization.

Use this request path:

```text
Browser
  -> https://acme.iotcloud.com
  -> Cloudflare wildcard DNS/proxy
  -> ThingsVU ingress
  -> React SPA (same static bundle for every tenant)

Browser API request
  -> https://acme.iotcloud.com/api/v1/...
  -> ThingsVU ingress preserves the validated Host
  -> NestJS API
  -> tenant_domains lookup: acme.iotcloud.com -> tenant_id
  -> authenticate user and verify active tenant membership
  -> execute request in verified tenant context
```

Implementation requirements:

1. Create a proxied wildcard DNS record (`*`) pointing to the ThingsVU ingress endpoint. Create explicit records for `api`, `auth`, and `mqtt` where required; exact records take precedence over the wildcard.
2. Serve one compiled React SPA for all tenant subdomains. The ingress can route `/api/*` to NestJS and other application paths to the static frontend service.
3. The browser may use the hostname to improve the UI, but it must not decide or assert the authenticated tenant. On page load, call a public bootstrap endpoint such as `GET /api/v1/public/tenant-bootstrap`; NestJS resolves the request host against the tenant-domain registry and returns only public metadata (name, logo, theme, enabled login methods).
4. Protected API routes resolve the tenant from the canonical host/domain registry and independently verify membership. The tenant slug is not an access token.
5. Configure the ingress to remove any client-supplied forwarding headers and set its own `X-Forwarded-Host`/forwarded metadata. NestJS must trust forwarded headers only from the known ingress proxy addresses. Do not enable blanket `trust proxy = true` for arbitrary Internet clients.
6. Reject unknown, unverified, suspended, or deleted tenant domains. Do not fall back to a tenant based on a substring match or blindly take the first DNS label.

For mobile applications or integrations using the shared `api.iotcloud.com` hostname, send a tenant selector such as `X-Tenant-Slug: acme`. It is only a selector. NestJS must resolve it against the tenant registry and verify active membership before authorizing the request. Do not accept a client-supplied `tenant_id` as authority.

Cloudflare Pages may still be used for a separate marketing site or a fixed single hostname. It is not the recommended tenant-console origin because Cloudflare Pages currently does not support wildcard custom domains such as `*.iotcloud.com`.

### 5.3 What to use from Cloudflare Free

For the initial ThingsVU-owned domain, the Free plan is sufficient for a useful set of edge features:

- Authoritative DNS and wildcard DNS records.
- Proxied HTTP/HTTPS records to hide the origin IP for web traffic.
- Universal SSL for the zone apex and first-level subdomains, when the zone uses a full Cloudflare DNS setup and the records are proxied.
- DDoS protection, the Free Managed Ruleset, custom WAF rules, and a limited rate-limiting allowance.
- CDN/cache for immutable frontend assets. Do not cache authenticated API responses or tenant-private data unless explicit cache keys and bypass rules have been designed and tested.

Use Full (strict) TLS between Cloudflare and the origin. The origin should still have its own certificate, firewall rules, and application security. Cloudflare edge security is an additional layer, not a replacement for NestJS authorization, broker ACLs, or rate limits inside the application.

A Cloudflare Worker is optional, not required for this design. As of this review, the Workers Free plan lists 100,000 requests per day and 10 ms CPU time per invocation. Using a Worker for hostname routing adds another deployed component without removing the need for server-side membership validation. Reconsider it only if an edge-specific feature or a measured origin bottleneck justifies it.

For future customer-owned vanity domains such as `portal.customer.com`, evaluate Cloudflare for SaaS Custom Hostnames. Its current plan table lists 100 included hostnames on Free, with additional hostnames priced separately and a maximum of 50,000; wildcard custom hostnames and some advanced capabilities are Enterprise-only. Verify current limits and pricing before enabling this as a commercial feature. It is not needed for `acme.iotcloud.com`.

### 5.4 MQTT and Cloudflare edge constraints

Cloudflare's normal orange-cloud HTTP proxy is not a generic TCP proxy for native MQTT on port 8883.

- **Native MQTT/TLS:** publish a DNS-only (grey-cloud) `mqtt.iotcloud.com` record to the MQTT broker endpoint. The broker terminates TLS and validates the device certificate or unique device credential. Protect the origin with host firewall rules, broker authentication/authorization, TLS, connection quotas, and monitoring.
- **MQTT over WebSockets:** if a browser or compatible client needs MQTT, use WSS on port 443 through Cloudflare's HTTP proxy. Validate WebSocket idle timeout, reconnect, and message-size behavior. Prefer the application WebSocket gateway for normal web-console use; do not expose broker credentials to the browser by default.
- **Spectrum:** do not design around free Spectrum availability. The current plan matrix does not include general custom TCP applications on Free; custom TCP proxying is an Enterprise add-on. Re-evaluate only when the cost of masking/protecting the native MQTT origin justifies it.
- **TLS termination:** if device mTLS is required, the device certificate must be validated at the broker. Do not terminate device mTLS at an intermediary and assume the original client certificate will be available to the MQTT broker.

Cloudflare WAF rules apply to HTTP/API traffic. They do not inspect native MQTT packets on a DNS-only TCP connection. MQTT abuse protection belongs at the MQTT broker and the network firewall.

## 6. Multi-tenant domain and data model

### 6.1 Tenant identity

Use an immutable internal `tenant_id` (UUID or similarly opaque stable identifier) as the tenant key across application data, MQTT topics, NATS subjects, audit events, and storage paths.

A tenant has:

- `tenant_id`: immutable platform identifier.
- `slug`: human-readable URL identifier; mutable only through a controlled rename workflow.
- `display_name`: presentation value.
- `status`: pending, active, suspended, or deleted.
- `plan_id`: limits and feature entitlements.
- `region_id`: data residency/home-region assignment where supported.
- `created_at`, `updated_at`, and lifecycle metadata.

A tenant slug is not a secret and must not be used as the sole authorization key.

### 6.2 Tenant isolation models

Use a **pooled-by-default, hybrid isolation model**:

| Tier | Application model | Data model | Broker/event isolation |
|---|---|---|---|
| Standard | Shared stateless API and workers | Shared PostgreSQL with tenant keys and RLS | Shared MQTT broker/NATS with tenant-scoped identities, ACLs, subjects and quotas |
| Enhanced | Shared application with dedicated resource limits | Dedicated database or database instance where justified | Dedicated broker deployment or isolated broker capacity where justified |
| Regulated / high-isolation | Dedicated deployment cell or customer environment | Dedicated database and keys; region-specific placement | Dedicated broker and event backbone where required |

Do not create one schema, Kubernetes namespace, or Keycloak realm per tenant by default. Those approaches increase lifecycle and operational overhead and do not replace authorization controls.

**Decision (v2.2): frozen.** The Standard tier (pooled PostgreSQL + RLS) is the only data model for the first release. The Phase 1.1 schema-per-tenant code is migrated as described in §8.8. Dedicated databases are an Enhanced/Regulated tier option, introduced only when a customer contract requires and pays for it, and the application must reach those databases through the same `withTenantTransaction()` contract so domain code does not change.

### 6.3 Tenant hierarchy

Recommended resource hierarchy:

```text
Tenant
  ├── Sites / Homes
  │    ├── Buildings / Floors / Zones
  │    │    ├── Gateways
  │    │    └── Devices
  │    └── Automation groups
  ├── Users and memberships
  ├── Integrations and API credentials
  ├── Device models and profiles
  ├── Rules and alert policies
  └── Firmware campaigns
```

The exact intermediate levels may differ for industrial and home-automation customers. Keep the underlying authorization model flexible enough to support site, zone, gateway, and device scopes.

### 6.4 Tenant resolution and request authorization

The tenant identifier in the database is the authority. A hostname, subdomain, request header, URL parameter, Keycloak organization claim, or client-side workspace selection is only a way to indicate which tenant the caller wants to access.

The platform must use this chain:

```text
Untrusted tenant selector
  -> canonical host/domain or allowed tenant slug
  -> server-side tenant_domains / tenants lookup
  -> verified OIDC principal (issuer + subject)
  -> active tenant_membership lookup
  -> effective roles and site/device scopes
  -> immutable request TenantContext
  -> transaction-scoped PostgreSQL RLS context
  -> resource-level authorization
```

#### Authoritative identity and membership model

Use application-owned records similar to:

| Table | Important fields | Purpose |
|---|---|---|
| `users` | `id`, `status`, profile metadata | Internal stable person identifier |
| `user_identities` | `user_id`, `issuer`, `subject`, `provider`, `created_at` | Maps OIDC identities to one internal user; unique on `(issuer, subject)` |
| `tenants` | `id`, `slug`, `status`, `plan_id` | Authoritative tenant record |
| `tenant_domains` | `domain`, `tenant_id`, `status`, `verified_at`, `is_primary` | Exact hostname-to-tenant mapping; unique normalized domain |
| `tenant_memberships` | `tenant_id`, `user_id`, `status`, `membership_version` | Authoritative proof that a user belongs to a tenant |
| `membership_role_assignments` | `tenant_id`, `user_id`, `role_id` | Tenant-level role grants |
| `resource_memberships` | `tenant_id`, `user_id`, `resource_type`, `resource_id`, `role_id` | Optional site/zone/device-level assignments |

Do not use email address as the identity key. Email can change, may not be verified, and may be reused by an identity provider. Use the validated OIDC `(iss, sub)` pair to locate the internal user. If the same person can authenticate through multiple identity providers, link those identities through an explicit account-linking workflow.

Treat `tenants`, `tenant_domains`, `users`, and `user_identities` as platform-level registry/identity tables with narrowly scoped access through the tenant-resolution and identity modules. Treat `tenant_memberships`, role assignments, site/resource memberships, devices, commands, telemetry metadata, and customer configuration as tenant-owned data protected by RLS. The API must not expose unrestricted platform-registry queries to ordinary tenant controllers.

Keycloak Organizations can help with organization discovery, federation, and login policy. The ThingsVU membership tables remain authoritative for product authorization. Claims in a signed JWT may be used as optimization hints, but they can become stale after an administrator suspends a membership or removes a role. The backend must enforce current membership and permissions, using a bounded cache with explicit invalidation/expiry if necessary.

#### Protected request flow

1. **Canonicalize the host.** Obtain the original request hostname from the configured ingress path. Normalize case and port; reject malformed hosts and hosts outside the ThingsVU/custom-domain registry. Trust `X-Forwarded-Host` only when the TCP peer is the known ingress proxy and the ingress overwrites the header.
2. **Resolve the tenant selector.** For `acme.iotcloud.com`, resolve the exact domain through `tenant_domains`. For `api.iotcloud.com` or mobile API calls, resolve an explicit slug selector such as `X-Tenant-Slug`. The selector chooses the tenant; it does not grant access.
3. **Authenticate the principal.** Validate JWT signature, trusted issuer, audience, authorized party/client, expiry, not-before, and required scopes. Map `(iss, sub)` to an active internal `users` row.
4. **Check tenant status.** Reject unknown, pending, suspended, or deleted tenants.
5. **Check membership.** Because `tenant_memberships` is tenant-owned and may itself be protected by RLS, perform this lookup inside a short transaction with `app.current_tenant_id` set to the already-resolved tenant ID. The tenant ID comes from the trusted domain/tenant registry, so this setting scopes the membership query; it does not grant membership. If no active membership exists, return `403 Forbidden` (or a non-enumerating `404` where the API's disclosure policy requires it).
6. **Resolve effective authorization.** Load tenant roles and relevant site/resource assignments in the same tenant-scoped authorization transaction. Apply deny/suspend states before granting permissions. For resource operations, verify that the target resource belongs to this tenant and is inside the user's assigned scope.
7. **Attach an immutable context.** Store only server-derived identifiers and grants in `request.tenantContext`; controllers must not reconstruct it from request fields.
8. **Execute protected operations in tenant-scoped transactions.** Every service unit of work sets the same tenant context transaction-locally and executes all repository operations through that transaction manager.
9. **Audit privileged operations.** Record actor, tenant, target, action, decision, timestamp, and correlation ID for sensitive actions.

#### NestJS implementation contract

Use a global or route-level guard order in which JWT authentication runs before tenant resolution. Keep public tenant bootstrap endpoints separate from protected endpoints.

Illustrative TypeScript pseudocode:

```ts
// req.user is created only by the JWT authentication guard.
// req.tenantContext is created only by this guard.

@Injectable()
export class TenantContextGuard implements CanActivate {
  constructor(
    private readonly domains: TenantDomainService,
    private readonly tenants: TenantService,
    private readonly memberships: MembershipService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const principal = req.user as AuthenticatedPrincipal;

    const host = getCanonicalHostFromTrustedIngress(req);
    const selector = isPlatformApiHost(host)
      ? req.header('x-tenant-slug')
      : undefined;

    const tenant = selector
      ? await this.tenants.findActiveBySlug(selector)
      : await this.domains.resolveActiveTenant(host);

    if (!tenant || tenant.status !== 'ACTIVE') {
      throw new NotFoundException('Tenant not found');
    }

    // principal.userId was resolved from the verified (iss, sub) pair.
    // requireActive() performs its RLS-protected lookup inside a short
    // transaction after setting app.current_tenant_id to tenant.id.
    // This scopes the query; the membership row is still required to allow access.
    const membership = await this.memberships.requireActive(
      principal.userId,
      tenant.id,
    );

    req.tenantContext = Object.freeze({
      tenantId: tenant.id,
      userId: principal.userId,
      membershipId: membership.id,
      roles: membership.roles,
      membershipVersion: membership.version,
    });

    return true;
  }
}
```

The code is illustrative. `getCanonicalHostFromTrustedIngress` must not trust arbitrary client-provided forwarded headers. `MembershipService.requireActive()` must set the selected tenant context transaction-locally before querying the RLS-protected membership/role tables. A `TenantContextGuard` does not replace resource-level authorization; a service must still check site/device membership before accessing the requested resource.

For a same-origin tenant console (`acme.iotcloud.com/api/...`), the host can select the tenant. For a shared API hostname (`api.iotcloud.com`), the mobile/web client can send `X-Tenant-Slug`; the backend still performs the same registry and membership checks. Never accept `tenant_id` from the request body as authority.

#### Public bootstrap flow

`GET /v1/public/tenant-bootstrap` may resolve the hostname without user authentication, but must return only public tenant metadata. It must not return user lists, internal IDs that grant access, secrets, private IdP configuration, or authorization scopes. Login initiation can use the tenant's allowed identity-provider configuration, but successful authentication still requires membership verification on protected API requests.

#### Background jobs and service-to-service calls

- Every durable job/event that operates on tenant data must carry a tenant ID created by a trusted service or database transaction, not a client payload.
- A worker validates the event source, loads the tenant/resource, and creates a transaction-scoped tenant context before database access.
- Workload identities must have explicit service permissions and, where applicable, explicit tenant scope. Do not use a generic worker token that can query every tenant without an audited platform-admin purpose.
- Support/admin cross-tenant operations must use a separate privileged path, reason code, strong authentication, and immutable audit entry.

#### Membership caching and revocation

Membership and permission caching is permitted for performance, but bound it with a short TTL or a membership/authorization version. Role removal, tenant suspension, and membership revocation must invalidate the cache or become effective within the documented maximum token/cache lifetime. Sensitive operations may require a live lookup rather than a cache hit.

#### Device tenant resolution, MQTT and HTTP (v2.2)

The user chain above (host or slug selector, `(iss, sub)` identity, live membership check, immutable `TenantContext`, transaction-local RLS) is the correct model for humans and is unchanged. Devices need a different chain because a device has no membership: **the credential is the identity, and the registry is the only source of the tenant.**

```text
Authenticated device credential (mTLS cert fingerprint / HMAC key id / token hash)
  -> device_credentials registry (global, not tenant-RLS)   -> credential row
  -> credential.status = active and within validity          -> else 401
  -> devices row (device_id, tenant_id, lifecycle_state)     -> else 401
  -> lifecycle_state in (active)                             -> else 403 (suspended / quarantined / retired)
  -> tenants.status = active                                 -> else 403
  -> immutable DeviceContext { tenantId, deviceId, credentialId, ownershipEpoch }
  -> transaction-local app.current_tenant_id = tenantId
  -> per-device and per-tenant quota check
```

Rules:

1. **No tenant selector exists for devices.** Device URLs and topics may contain a `device_id` or `tenant_id` only as routing, and the adapter rejects the request if they differ from `DeviceContext`. Device HTTP paths carry neither (§10.6). Payload `tenant_id` fields are ignored or rejected.
2. **Credential registry.** `device_credentials` is a platform-level table (like `tenant_domains`) keyed by an opaque lookup value: SHA-256 certificate fingerprint, HMAC key id, or keyed hash (HMAC-SHA-256 with a server pepper) of a legacy token. It holds `credential_id`, `device_id`, `tenant_id`, `type`, `status`, `not_before`, `not_after`, `rotation_parent_id`. It is readable only by the device-auth module through a dedicated database role, never by tenant controllers.
3. **One lookup per connection or request, cached briefly.** Cache the resolved `DeviceContext` for at most 60 s, keyed by credential id, and invalidate on revoke, suspend, transfer or tenant suspension by publishing a `lifecycle` event. Revocation must also disconnect live MQTT sessions (§9.1).
4. **Ownership epoch.** Every accepted event records `tenant_id` and `ownership_epoch` from `DeviceContext` at ingestion time, so a later transfer never moves historical rows (§11.4).
5. **Gateway children.** A gateway may publish for a child device only if an active `gateway_children (tenant_id, gateway_id, child_device_id)` relation exists in the same tenant. The child's tenant is still read from the registry, never from the gateway payload.
6. **Same chain for every device path**: MQTT connect and ACL checks, HTTP ingestion, HTTP command polling, OTA download authorization and certificate renewal.

### 6.5 Tenant lifecycle

Implement explicit workflows for:

- Tenant creation and verification.
- Domain reservation, DNS ownership verification, activation, rename, and removal.
- Admin invitation and acceptance.
- Membership, role, site-scope, and support-access changes.
- SSO/identity-provider setup and testing.
- Tenant suspension and reactivation.
- Data export, retention, legal hold, and deletion.
- Tenant transfer/ownership change.
- Tenant region assignment and migration.

Tenant deletion must be asynchronous, auditable, and idempotent. It must account for backups, object storage, telemetry retention, firmware artifacts, logs, and legal retention requirements.

---

## 7. Identity, authentication and authorization

### 7.1 Human identity provider

Keycloak is a suitable candidate for the human identity provider, subject to operational ownership, upgrade, HA, and database decisions.

Recommended default:

- One primary realm for the SaaS platform.
- Use Keycloak Organizations for organization membership and organization-specific identity brokering where appropriate.
- Use application-owned tenant records and membership tables as the source of truth for product authorization.
- Create a separate realm or isolated IdP deployment only where a customer requirement justifies the operational cost, such as strict identity isolation or a specific protocol/policy boundary.

Keycloak Organizations provide identity/organization capabilities; they do not replace the ThingsVU tenant registry, site hierarchy, device ownership model, or application authorization database.

### 7.2 Authentication flows

**Web console**

- OAuth 2.0 Authorization Code flow with PKCE.
- Prefer a Backend-for-Frontend (BFF) for enterprise browser sessions.
- Store access and refresh tokens server-side where using a BFF.
- Expose only a `Secure`, `HttpOnly`, appropriately `SameSite` session cookie to the browser.
- Add CSRF protection for cookie-authenticated state-changing requests.
- If a pure SPA flow is retained, keep tokens in memory only; never store long-lived tokens in `localStorage` or `sessionStorage`.

**Mobile**

- OAuth Authorization Code with PKCE using the system browser.
- Store refresh tokens in iOS Keychain or Android Keystore-backed secure storage.
- Support revocation, device logout, refresh-token rotation, and lost-device response.

**Enterprise SSO**

- Support per-organization SAML 2.0 or OIDC identity-provider brokering.
- Include domain/organization discovery and a safe identity-provider selection flow.
- Support MFA policy, session policy, account linking controls, and audit of identity-provider changes.
- Consider SCIM provisioning/deprovisioning for enterprise customers as a planned capability.

### 7.3 Token validation

Every API service must validate:

- Signature using trusted issuer JWKS, including key-rotation behavior.
- Exact issuer and expected audience.
- Expiry and not-before claims.
- Authorized party/client where relevant.
- Required scopes/roles and authentication strength for sensitive actions.
- Tenant selection against current server-side membership.

Do not accept a validly signed token from the wrong issuer or for another API audience.

Avoid embedding an unbounded list of all site IDs and permissions in access tokens. Large or frequently changing scope claims create token-size and revocation problems. Use a selected-tenant context plus a server-side authorization lookup/cache for fine-grained scope checks.

### 7.4 Authorization model

Use a combination of RBAC and resource-scoped authorization (ReBAC/ABAC).

| Role | Typical permissions |
|---|---|
| Tenant Owner | Tenant administration, billing/plan, user management, SSO, integrations, tenant-wide device administration |
| Tenant Admin | Manage tenant configuration, sites, devices, rules, alerts, and users within delegated permissions |
| Site Admin | Manage assigned sites, zones, gateways, devices, and site-level automation |
| Operator | View operational data, acknowledge alarms, issue permitted commands |
| Viewer | Read-only dashboards, history, and reports |
| Integrator | Access only explicitly granted API resources and operations |
| Platform Support | Time-bound, approved, audited support access; no standing unrestricted tenant access |

Permissions must be scoped to a tenant and optionally to site, zone, gateway, or device. Do not assume that a role name alone conveys all access rights.

Use CASL or an equivalent policy engine in NestJS if it fits the codebase, but keep the policy model explicit and testable. Enforce authorization in the API and again at the data/broker boundary where applicable.

### 7.5 Service identity

- Give each workload a distinct service identity.
- Use short-lived credentials or workload identity where the hosting platform supports it.
- Use narrowly scoped NATS credentials, database roles, broker Dynamic Security admin credentials, and object-storage access keys.
- Rotate secrets and maintain a revocation procedure.
- Never reuse a platform administrator credential as a service credential.

---

## 8. Database isolation and persistence design

### 8.1 PostgreSQL application database

Use PostgreSQL as the authoritative store for:

- Tenants, domains, users, memberships, roles, and permissions.
- Sites, zones, gateways, devices, device models, and provisioning records.
- Device desired/reported state and command history.
- Rule definitions, alert configuration, notification history, and webhooks.
- OTA releases, campaigns, deployment state, and approvals.
- Audit records, integration configurations, and usage counters.

Use a separate database or at least separate database roles and credentials for Keycloak. Do not let Keycloak and the application share a superuser or unrestricted application connection.

### 8.2 Tenant key and relational constraints

Every tenant-owned row must contain `tenant_id` unless the table is explicitly global/reference data. Tenant ID is assigned by the service from the verified `TenantContext`, not copied from a request DTO.

Use composite constraints to prevent accidental cross-tenant relationships. For example, a device relationship should reference `(tenant_id, site_id)` rather than only `site_id` where the referenced object is tenant-owned.

Recommended conventions:

- Primary identifiers are opaque UUIDs.
- Add `tenant_id` to tenant-owned unique indexes and foreign-key relationships.
- Use composite foreign keys such as `(tenant_id, site_id) -> sites(tenant_id, id)` where applicable.
- Add `created_at`, `updated_at`, actor metadata, and version columns where useful.
- Add optimistic version columns for concurrently updated state such as device shadows.
- Use soft deletion only where recovery/audit requirements justify it; otherwise define explicit archival/deletion behavior.
- Index tenant-owned access paths with `tenant_id` as a leading or included key according to the actual query plan.
- Avoid globally unique business fields when uniqueness is intended to be tenant-scoped.

### 8.3 PostgreSQL Row-Level Security

Use PostgreSQL RLS as defense in depth for pooled tenant data. The service must establish the tenant context only after the JWT, tenant selector, tenant status, and membership have been verified.

Required controls:

1. Enable RLS on every tenant-owned table.
2. Use policies with both `USING` and `WITH CHECK` so reads/updates and inserts are scoped.
3. Set tenant context inside the **same transaction and connection** used for the query. Use transaction-local `set_config(..., true)` or `SET LOCAL`; never a persistent session setting.
4. The runtime application role must not be a superuser, must not have `BYPASSRLS`, and must not own tenant tables.
5. Apply `FORCE ROW LEVEL SECURITY` to tenant-owned tables so the table owner is also subject to RLS during normal access.
6. Use a separate migration/owner role for DDL and migrations. Do not use that role in API or worker processes.
7. Do not let a repository call escape the transaction manager after the tenant context has been set.
8. Test cross-tenant SELECT, INSERT, UPDATE, DELETE, bulk operations, exports, background jobs, and connection-pool reuse.

Example policy:

```sql
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices FORCE ROW LEVEL SECURITY;

CREATE POLICY devices_tenant_isolation
ON devices
USING (
  tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
)
WITH CHECK (
  tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
);
```

The `NULLIF` makes an unset/empty tenant setting fail closed rather than treating it as a valid tenant. Apply equivalent policies to all tenant-owned tables. Do not create a broad `USING (true)` policy for ordinary application roles.

Illustrative TypeORM/NestJS transaction pattern:

```ts
async function withTenantTransaction<T>(
  tenantId: string,
  work: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  return dataSource.transaction(async (manager) => {
    await manager.query(
      `SELECT set_config('app.current_tenant_id', $1, true)`,
      [tenantId],
    );

    // All DB reads/writes inside work must use this manager.
    // Do not call a global repository that obtains another pool connection.
    return work(manager);
  });
}
```

The `true` argument makes the setting transaction-local. The transaction must commit/rollback before the connection returns to the pool. Apply the same pattern in telemetry consumers, command workers, exports, and scheduled jobs; each job must establish a tenant context before touching tenant data.

**Important limitation:** a custom PostgreSQL setting such as `app.current_tenant_id` is set by the application role. RLS protects against missing tenant filters and many accidental cross-tenant queries, but a fully compromised shared application role may be able to set a different tenant ID. Parameterized SQL, strict query construction, least-privilege database grants, and application security remain mandatory. Use a dedicated database/credential boundary where a customer requires isolation against compromise of the shared application runtime.

RLS does not automatically protect Redis keys, NATS subjects, MQTT topics, object-storage paths, WebSocket rooms, search indexes, or logs. Each requires its own tenant-aware enforcement.

### 8.4 Connection pooling

- Use a connection pooler such as PgBouncer only after validating the transaction/session behavior required by the application and TimescaleDB features.
- Transaction pooling is compatible only when tenant context is transaction-local and every query in a unit of work uses the same transaction connection.
- Test migrations, prepared statements, temporary objects, advisory locks, and extension-specific behavior with the selected pooling mode.

### 8.5 Time-series telemetry store

Use TimescaleDB for high-volume telemetry if its operational and licensing model fits the product. The telemetry design must be driven by query patterns and measured ingest volume.

Recommended event table fields:

| Field | Purpose |
|---|---|
| `tenant_id` | Tenant ownership and isolation |
| `device_id` | Device identity |
| `event_time` | Device/event timestamp |
| `received_at` | Server receipt timestamp |
| `event_id` | Event/batch idempotency identifier |
| `sequence_no` | Device or gateway sequence number |
| `schema_version` | Payload contract version |
| `firmware_version` | Diagnostic and compatibility context |
| `quality` | Validity/quality indicators |
| `payload` | JSONB payload for flexible event data, where appropriate |

For commonly queried industrial metrics, consider a typed measurement model (metric identifier, numeric value, unit, and event time) rather than relying exclusively on arbitrary JSONB extraction. Avoid an uncontrolled mix of one-off JSON payload shapes that makes indexing and reporting difficult.

TimescaleDB recommendations:

- Create hypertables based on the event-time access pattern.
- Select chunk intervals from measured ingest rate, active-index size, memory, retention, and query behavior. A one-day interval is not a universal setting.
- Use indexes such as `(tenant_id, device_id, event_time DESC)` where they match actual query patterns.
- Design unique/idempotency constraints with the hypertable partitioning columns in mind.
- Evaluate compression/columnstore policies after representative data has accumulated; choose segment and order keys based on dominant tenant/device/time queries.
- Use continuous aggregates for common 1-minute, 1-hour, and daily rollups where useful.
- Define late-arriving event handling and refresh windows for aggregates.
- Apply per-tenant retention and export policies where the product requires them.
- Keep raw telemetry, aggregates, and long-term archives as separate lifecycle tiers.
- Benchmark the effects of RLS policies, compression, retention, and continuous aggregates on the actual selected TimescaleDB version.

Do not use device IDs or arbitrary tenant IDs as Prometheus labels merely to make per-device charts easier. Use the telemetry query API or a purpose-built analytics view for high-cardinality operational data.

### 8.6 Redis/Valkey

Redis/Valkey is optional for the first single-process pilot, but becomes useful when the platform needs shared ephemeral state across replicas.

Appropriate uses:

- Device online/presence TTL cache.
- API rate-limit counters.
- Short-lived authorization or tenant-domain cache.
- WebSocket/Socket.IO fan-out adapter.
- Transient deduplication locks where a durable event store is not required.

Do not use Redis as the authoritative store for:

- Device registry or ownership.
- Command history.
- Long-lived desired/reported state.
- Audit records.
- Durable telemetry.

Use tenant-prefixed keys and access controls. Configure memory limits, eviction policy, persistence expectations, backup/restore requirements, and HA based on the exact feature using it.

### 8.7 Object storage

Use Cloudflare R2 or compatible object storage for:

- Immutable firmware release artifacts.
- Signed firmware manifests and release metadata.
- Customer exports and generated reports.
- Long-term telemetry archives where required.
- Supporting files and diagnostic bundles.

Use private buckets, narrowly scoped credentials, short-lived signed download URLs, object versioning where appropriate, lifecycle rules, and server-side encryption. Object keys should include an opaque tenant ID and object category, but a path prefix is not an authorization control by itself.

### 8.8 Migration from the Phase 1.1 schema-per-tenant implementation (v2.2)

The Phase 1.1 code (`api/`) stores each tenant in a `tenant_{slug}` schema, resolves tenants from the first DNS label, trusts a `tenant_id` claim held as a Keycloak user attribute, and connects as the `postgres` superuser. Migrate before adding any new domain module:

1. **Roles.** Create `thingsvu_migrator` (owns tables, runs DDL, used only by the migration Job) and `thingsvu_app` (DML only, `NOBYPASSRLS`, not owner, not superuser). Workers get their own roles as they appear. Keycloak keeps a separate database and user.
2. **Schema.** Create pooled tables in one `app` schema with `tenant_id uuid NOT NULL`, composite primary keys or unique keys `(tenant_id, id)`, and composite foreign keys (§8.2). Telemetry becomes one hypertable with `tenant_id`, `event_id`, `sequence_no`, `schema_version`, `received_at`, `quality`, `ownership_epoch`.
3. **Policies.** `ENABLE` and `FORCE ROW LEVEL SECURITY` on every tenant-owned table, with `USING` and `WITH CHECK` policies on `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`.
4. **Data move.** For each `tenant_{slug}` schema, copy rows into the pooled tables with that tenant's `tenant_id`, in one transaction per tenant. Phase 1.1 holds demo data only, so a re-seed is acceptable instead of a copy if confirmed at migration time.
5. **Identity tables.** Add `users`, `user_identities`, `tenant_domains`, `tenant_memberships`, `membership_role_assignments`. Backfill memberships from `user_profiles` and the Keycloak `tenant_id` attribute, then stop reading that attribute and remove its protocol mapper.
6. **Device credentials.** Replace `control.device_token_index` with the global `device_credentials` registry (§6.4). Existing access tokens become the `legacy_token` tier with an expiry date.
7. **Code.** Replace `TenantResolutionMiddleware` and `TenantGuard` with the guard chain in §6.4. Replace `Model.schema(schemaName)` and `"${schema}".table` SQL with a `withTenantTransaction(tenantId, fn)` helper (Sequelize managed transaction, `set_config('app.current_tenant_id', $1, true)` as its first statement, every query passed `{ transaction }`). Delete the per-tenant migration loop.
8. **Tests before cut-over.** Unset context returns zero rows and rejects writes; cross-tenant SELECT/INSERT/UPDATE/DELETE fail; a pooled connection reused after a tenant-A transaction does not see tenant A's setting; background jobs fail closed without a context.
9. **Drop** the `tenant_*` schemas and `control` tenant objects after one verified backup.

Sequelize remains the ORM. The TypeORM snippet in §8.3 is illustrative only; the contract is the transaction pattern, not the library.

---

## 9. MQTT device connectivity and security

### 9.1 Broker (v2.2)

**Requirement:** the broker must be 100% open source under an OSI-approved licence, self-hostable on Kubernetes, with no node-count, hosted-service or commercial-use restriction. The platform must stay broker-agnostic: devices use standard MQTT 3.1.1/5.0, ingestion uses shared subscriptions, and authorization is driven from the ThingsVU registry.

**Why EMQX is no longer the default.** From 5.9.0 EMQX is released under BSL 1.1. Single-node production is free, but clustering needs a commercial licence, and offering EMQX to third parties as a hosted service needs a commercial agreement ([EMQX licensing FAQ](https://www.emqx.com/en/content/license-faq)). A multi-tenant IoT SaaS may fall under that clause. EMQX 5.8.x and earlier remain Apache 2.0 but are frozen.

#### Options evaluated

| Broker | Licence | Fit for ThingsVU now | Notes |
|---|---|---|---|
| **Eclipse Mosquitto 2.1** | EPL-2.0 / EDL-1.0 | **Selected for the initial single-node release** | Small, mature, MQTT 5, TLS with client certificates, shared subscriptions, CRL file. 2.1 adds a SQLite persistence plugin, PROXY protocol v1/v2, `%c`/`%u` ACL patterns in Dynamic Security, and Dynamic Security kicks affected clients when their access changes ([2.1.0 release notes](https://mosquitto.org/blog/2026/01/version-2-1-0-released/)). No clustering |
| **Apache BifroMQ** | Apache 2.0 (Apache Incubator) | **Upgrade path** when HA or horizontal scale is needed | Java, distributed, native multi-tenancy with tenant-level throttling, MQTT 3.1/3.1.1/5.0 ([BifroMQ](https://bifromq.apache.org/docs/get_started/intro/)). Incubating, JVM footprint, smaller community; evaluate auth-provider integration before adopting |
| HiveMQ Community Edition | Apache 2.0 | Alternative | MQTT 5, Java extension SDK for auth; single node only in CE |
| VerneMQ | Apache 2.0 source | Not recommended | Official binary packages are distributed under a separate EULA ([VerneMQ licences](https://vernemq.com/vernemq-licenses.html)), so you would build and maintain your own images |
| NanoMQ | MIT | Not recommended for cloud | Edge-focused broker from the EMQX vendor |
| EMQX 5.9+ | BSL 1.1 | Only with a commercial agreement | Kept as a paid option if clustering is bought later |

#### Mosquitto profile for the initial release

- **Deployment:** Kubernetes `StatefulSet` with 1 replica, a PVC for persistence (`persist-sqlite` plugin) and the Dynamic Security state file, `Service` of type `LoadBalancer` (k3s ServiceLB) on 8883. Server certificate from cert-manager; device CA bundle and CRL from a Secret/ConfigMap. Resource requests and limits set; liveness probe on the listener; PodDisruptionBudget not applicable at 1 replica (document the restart outage).
- **Listeners:** 8883 MQTT/TLS with `require_certificate true` and `use_identity_as_username true` for certificate devices; a second 8883-class listener (or port 8884) with username/password for the token tier during migration; an internal listener on the cluster network for the ingestion adapter and command worker, TLS with service certificates. No plaintext 1883 listener outside the cluster. Anonymous access disabled on all listeners.
- **Identity mapping:** the certificate CN is an opaque `device_id` issued by the ThingsVU CA, never a tenant string. The broker uses it only as a username; authorization comes from Dynamic Security entries created from the registry (below), not from parsing the CN.
- **Authorization via Dynamic Security, driven by PostgreSQL.** A `broker-sync` component (part of `command-worker` initially) is the only writer to the `$CONTROL/dynamic-security/v1` topic:
  - one role per tenant, `tenant:{tenant_id}:device`, granting the device topic set from §9.6 scoped with `%u`, for example `tenants/{tenant_id}/devices/%u/telemetry` publish, `tenants/{tenant_id}/devices/%u/commands` subscribe;
  - one client per device (`username = device_id`) assigned its tenant role; disabled or deleted on suspend, quarantine, revoke, transfer or retirement, which also disconnects the live session;
  - roles for internal identities (ingestion adapter, command worker) granting shared subscriptions and command publish.
  PostgreSQL stays authoritative. `broker-sync` reconciles the full set on start-up and every few minutes, and applies changes from `lifecycle` events immediately. Losing the broker's state file is recoverable by reconciliation.
- **Revocation:** registry state + Dynamic Security disable (blocks new connects and kicks live sessions) + CRL update for certificate revocation. Test that a revoked device is disconnected within the documented time.
- **Limits:** `max_packet_size`, `max_inflight_messages`, `max_queued_messages`, `max_connections`, `persistent_client_expiration`, `message_size_limit`. Mosquitto has no per-tenant rate limiting, so per-device and per-tenant message quotas are enforced in the ingestion adapter, and connection-rate limiting at the host firewall or ingress.
- **Gaps accepted for the pilot:** single node (broker restart = all devices reconnect; devices spool meanwhile), single-threaded event loop (benchmark at forecast load, §22), no built-in per-tenant metrics (expose `$SYS` via an exporter, and compute tenant usage in the adapter).

**Broker-agnostic contract.** Device firmware, topic names (§9.5), envelopes (§9.8), the ingestion adapter and the command worker must not depend on Mosquitto-specific features other than standard MQTT and the `broker-sync` writer. Moving to BifroMQ (or a licensed EMQX) must only require a new `broker-sync` implementation, new deployment manifests and a migration runbook.

Use MQTT 5.0 where device firmware and libraries support it. MQTT 3.1.1 compatibility may be needed for legacy devices.

### 9.2 Transport

- Native MQTT over TLS: TCP 8883.
- MQTT over WebSockets: WSS 443 where required.
- Enforce TLS 1.2 or later; prefer TLS 1.3 where device compatibility allows.
- Reject anonymous connections.
- Configure maximum packet size, connection rate, keepalive, session expiry, inflight limits, and queued-message quotas.
- Apply per-client and per-tenant connection and message limits.

### 9.3 Device identity model

Preferred industrial model:

- Unique X.509 client certificate per device or gateway.
- Device private key provisioned securely and protected by a secure element/TPM where hardware supports it.
- Certificate mapped to an immutable internal device ID using a controlled certificate registry, serial/fingerprint, or URI SAN.
- Certificate validation against a ThingsVU-controlled trust chain.

For constrained ESP32-class devices:

- mTLS is preferred where key storage, memory, TLS stack, and manufacturing provisioning support it.
- If mTLS is not practical, use unique per-device credentials or short-lived signed MQTT tokens. Do not use a shared fleet password.
- Avoid static credentials that never expire.
- Support credential rotation in firmware and a recovery path if a device misses a rotation window.

Do not encode `{tenant_id}:{device_id}` in the certificate CN and treat string parsing as the security boundary. The certificate is evidence of a registered device identity; the server-side certificate registry maps it to the tenant/device record.

### 9.4 Certificate lifecycle

Treat device certificates as credentials with a full lifecycle, not static device metadata. Implement the lifecycle as a state machine and persist every transition.

#### CA and device key model

- Keep the root CA offline or in a tightly controlled signing boundary. Use separate issuing intermediates for environments (development, staging, production); per-tenant intermediates are an optional isolation tier, not the default.
- Prefer device-generated private keys and CSRs so the private key never needs to leave the device. Where manufacturing must inject a key, use a protected provisioning process and do not store the private key in the application database.
- Use a secure element/TPM where supported. For ESP32-class devices without a secure element, evaluate Secure Boot, Flash Encryption, encrypted NVS, debug-port lockdown, and the exact chip revision's key-protection capabilities.
- Use certificate SAN/URI or a certificate registry mapping to an immutable device identity. Do not parse an untrusted CN string as the tenant authorization boundary.
- Store certificate metadata only: certificate ID, serial, fingerprint, issuer, device ID, validity window, status, and rotation lineage.

#### Lifecycle sequence

1. **Manufacturing/bootstrap:** create an immutable device record and a unique bootstrap identity. The bootstrap credential must be unique per device, limited in privilege, and revocable.
2. **Claim authorization:** a tenant user claims the device using a single-use, high-entropy QR/claim code or an industrial provisioning approval. Store only a hash of claim secrets, enforce expiry and attempt limits, and audit the actor.
3. **Key generation and CSR:** the device generates its operational key pair locally where possible and submits a CSR over an authenticated bootstrap channel.
4. **Issuance:** the certificate service checks device state, product model, tenant binding, CSR properties, and policy before issuing a client certificate. Persist the certificate fingerprint/serial mapping.
5. **Activation:** activate the credential in the device registry and broker authentication/authorization policy. The device reconnects using the operational certificate.
6. **Renewal:** renew before expiry with a configurable safety margin. Allow clock skew and intermittent connectivity. The old certificate remains valid during a bounded overlap window so a successful new connection can be proven before the old credential is disabled.
7. **Rotation:** rotate keys as well as certificates when compromise or policy requires it. A certificate renewal that reuses the same private key is not a full key rotation.
8. **Revocation/quarantine:** mark the credential/device revoked or quarantined, block new connections, invalidate broker authorization caches, and terminate active broker sessions where supported. Verify that revocation blocks both reconnect and an already connected device.
9. **Retirement:** revoke operational and bootstrap credentials, prevent reconnection, and preserve only the required audit and historical records.
10. **CA rotation/recovery:** maintain documented issuing-key rotation, trust-chain rollover, protected key backup, and emergency compromise procedures.

#### Broker enforcement

The broker must authenticate the certificate and map it to a registered `device_id` and current tenant binding. Authorization must check the current device/credential state. If broker authentication uses a cache, define cache TTL and an explicit invalidation path for revocation and tenant transfer. A revoked certificate must not remain usable until a long cache timeout expires.

Certificate revocation can use the broker's supported CRL/OCSP or an external authentication/authorization lookup, depending on the selected broker version. Confirm exact support and test it; do not assume that inserting a serial into the ThingsVU database automatically disconnects a live MQTT session.

Use configurable certificate lifetime based on device clock and connectivity capability. Do not hard-code an aggressive short TTL that could permanently strand intermittently connected devices. Define the renewal threshold, overlap, retry schedule, and expired-device recovery path per device class.

### 9.5 MQTT topic contract

Use a stable namespace with opaque tenant and device identifiers:

```text
tenants/{tenant_id}/devices/{device_id}/telemetry

tenants/{tenant_id}/devices/{device_id}/state/reported

tenants/{tenant_id}/devices/{device_id}/state/desired

tenants/{tenant_id}/devices/{device_id}/commands

tenants/{tenant_id}/devices/{device_id}/commands/ack

tenants/{tenant_id}/devices/{device_id}/events

tenants/{tenant_id}/devices/{device_id}/ingest/ack

tenants/{tenant_id}/devices/{device_id}/ota/manifest

tenants/{tenant_id}/devices/{device_id}/ota/status
```

Version the payload schema independently from the topic. If a future protocol change requires a topic-level version, introduce it in a planned compatibility migration rather than changing topics ad hoc.

### 9.6 Topic authorization matrix

| Principal | Publish | Subscribe |
|---|---|---|
| Device `{d}` | Own `telemetry`, `state/reported`, `commands/ack`, `events` | Own `commands`, `state/desired`, `ingest/ack`, `ota/manifest` |
| Cloud command service | Own/all authorized `commands`, `state/desired`, `ota/manifest` | `commands/ack`, `state/reported`, `ota/status` |
| MQTT ingestion adapter | Own `ingest/ack` after durable JetStream acceptance | Authorized `telemetry`, `events`, `state/reported`, and `commands/ack` topics via shared subscriptions |
| Tenant integration | Explicitly granted subset only | Explicitly granted subset only |

A device must not be able to publish a command, overwrite desired state, or subscribe to another device's topics. Broker-side authorization derives the tenant/device identity from the authenticated client, certificate, or server-issued attributes. Do not trust tenant/device identifiers supplied only in the MQTT payload or a client-chosen topic.

Validate identifiers to reject MQTT wildcard characters (`+`, `#`), topic separators, and malformed client IDs. Never allow user-controlled values to be interpolated into an ACL topic without strict validation.

### 9.7 MQTT delivery semantics

- Use QoS 1 as the normal reliable publish mode, with application-level deduplication.
- Use QoS 0 only for explicitly best-effort, high-frequency measurements where loss is acceptable.
- Do not use QoS 2 as a default substitute for application idempotency.
- Use retained messages selectively for latest desired/reported state or small configuration state, not for an unbounded telemetry history.
- Configure message expiry for commands and transient notifications.
- Define clean-start/session-expiry behavior for reconnecting devices.
- Configure Last Will and Testament (LWT) for connection-loss indication.
- Distinguish `connected`, `recently_seen`, `telemetry_stale`, and `device_healthy`; these are not equivalent states.

### 9.8 Event envelope and compatibility

Every telemetry event/batch should carry at least:

```json
{
  "event_id": "uuid",
  "schema_version": 1,
  "device_id": "device-uuid",
  "event_time": "2026-12-06T05:30:00.000Z",
  "sequence_no": 18425,
  "firmware_version": "1.4.2",
  "quality": "good",
  "measurements": {
    "temperature_c": 27.4,
    "humidity_pct": 48.2
  }
}
```

The example is illustrative. The backend must derive tenant ownership from the authenticated device/topic registry, not trust a `tenant_id` field in the payload. The ingestion service adds `received_at` and the resolved tenant/device context.

Contract requirements:

- Use UTC timestamps in a defined format.
- Include a stable event ID or batch ID.
- Include a monotonically increasing sequence where the device can support it.
- Document units and data types.
- Version payload schemas and define backward/forward compatibility rules.
- Bound payload size, nesting depth, array length, and measurement count.
- Use Protobuf or another compact schema for high-volume/high-constrained links if JSON becomes a material bandwidth or CPU cost.

---

## 10. Device ingestion (MQTT and HTTPS), NATS JetStream and event processing

### 10.1 Chosen integration: MQTT broker -> ThingsVU adapter -> NATS JetStream (v2.2)

The broker is used only as an MQTT transport. ThingsVU owns a small **MQTT ingestion adapter** that moves device events into NATS JetStream. Do not model this as a transparent broker bridge or rely on a broker data-integration feature.

Adapter responsibilities:

- Connect to the broker using a dedicated internal service identity and TLS.
- Subscribe only to the telemetry/event topics required by the ingestion pipeline, using shared subscriptions (`$share/ingest/tenants/+/devices/+/telemetry` and equivalents) to spread work across replicas.
- Treat shared subscriptions as load balancing, not as a durable queue. When every adapter instance is down, QoS 1 messages for the shared group are not guaranteed to be retained; device-side spooling and the application-level ACK cover that window.
- Validate topic structure, payload size, schema version, event ID, device sequence, and the device's registered status.
- Resolve `tenant_id` and `device_id` from the authenticated broker identity and the registry (§6.4). Reject a topic or payload tenant ID that conflicts with this mapping.
- Normalize the event envelope and add server-side `received_at`, `ownership_epoch`, source, and trace context.
- Publish to JetStream using a stable message ID derived from `event_id` (the NATS `Nats-Msg-Id` header) and wait for the JetStream publish acknowledgement.
- Send a ThingsVU application-level ingest acknowledgement on `ingest/ack` only after the event is accepted by the configured JetStream durability policy.
- Re-issue the same acknowledgement when a duplicate event ID is received.
- Enforce per-device and per-tenant message quotas, since the selected broker has no per-tenant rate limiting.
- Send invalid or unprocessable messages to a bounded quarantine stream with reason codes and safe payload retention rules.

The adapter is a separate process role in the NestJS/Node monorepo. Keep it free of business workflows: validation, identity resolution, normalization, durable hand-off, and acknowledgement only. The HTTP ingestion adapter (§10.6) shares the same validation, normalization and JetStream publishing library.

### 10.2 End-to-end delivery and recovery contract

MQTT QoS 1 confirms delivery between the publishing device and the MQTT broker. It does **not** confirm that JetStream or TimescaleDB has persisted the event. The ingestion adapter's MQTT subscription also does not by itself guarantee durability while all subscribers are offline.

For devices that require reliable telemetry delivery, define this explicit store-and-forward protocol:

1. Device assigns each event/batch a stable `event_id` and monotonically increasing `sequence_no` where practical.
2. Device writes the event to a bounded local persistent spool before publishing. On small MCUs, use an append-only/ring-buffer design with flash-wear management and a documented maximum backlog.
3. Device publishes the event to its own telemetry topic at the configured QoS.
4. The broker accepts the MQTT publish. The device does **not** delete the event from its local spool based only on MQTT PUBACK.
5. The ThingsVU adapter receives the message, validates it, and publishes it to JetStream with a stable message ID.
6. The adapter waits for JetStream's durable publish acknowledgement under the configured replica/storage policy.
7. The adapter publishes an application-level ACK on the device's `ingest/ack` topic. The ACK identifies the event ID or a contiguous sequence watermark.
8. The device deletes acknowledged records from its spool. If the ACK is lost, it retransmits the same event ID; JetStream deduplication and downstream idempotency make the retry safe.
9. The TimescaleDB consumer uses a durable deduplication ledger or equivalent idempotent insert strategy and acknowledges the JetStream event only after the database transaction commits.

The phrase **durably accepted** must state its failure boundary. On a single JetStream node with one copy, a successful publish ACK means the configured local persistence accepted the event; it does not protect against total loss of that node/disk. Replication, snapshots, backup cadence, and the device's retained resend window determine protection against larger failures.

For devices that cannot implement persistent local buffering and application-level ACKs, document a weaker loss guarantee. **(v2.2)** The EMQX-specific alternatives below are kept for reference only; they need EMQX data integrations and are not available with the selected open-source broker (§9.1):

- **EMQX Kafka Sink:** EMQX documents a built-in Kafka sink via its Rule Engine. Choose Kafka as the event backbone (or as a deliberate durable ingestion tier) and consume from Kafka downstream. Validate connector queue, retry, batching, authentication, edition/license, and failure semantics for the exact EMQX version. Avoid adding Kafka and NATS for the same pipeline unless a separate use case justifies both.
- **EMQX direct TimescaleDB/PostgreSQL sink:** appropriate for a simpler pipeline where broker-to-database ingestion is the main requirement and NATS replay/fan-out is not required. This bypasses the NATS event backbone and must be evaluated against the need for rules, real-time fan-out, and multiple consumers.
- **EMQX durable storage/shared durable subscriptions:** where the selected EMQX version and edition provides durable sessions/storage, test the exact persistence, shared-consumer, retention, and recovery semantics. Do not assume the feature exists in the chosen license or version.

A Webhook can be useful for lower-rate integrations or control events, but do not treat an HTTP 200 response as an end-to-end durable guarantee unless retry/buffering behavior, request idempotency, EMQX connector persistence, and adapter commit semantics are explicitly tested.

#### Consumer idempotency

- Use stable `event_id` values across all retries.
- Set the NATS message ID to the stable event ID so JetStream's duplicate suppression can help within its configured duplicate window.
- Keep consumer idempotency independently; broker deduplication is not a substitute for database uniqueness.
- A telemetry consumer must commit the telemetry row(s) and its dedupe marker atomically before acknowledging the JetStream message.
- If TimescaleDB hypertable uniqueness rules make a global unique index on `event_id` unsuitable, use a normal PostgreSQL `telemetry_ingest_dedupe` table keyed by `(tenant_id, event_id)` and update it in the same transaction as the hypertable insert.
- If a consumer crashes after database commit but before JetStream ACK, redelivery must detect the existing event and ACK without inserting a duplicate.

### 10.3 JetStream design

Use NATS JetStream when replay, multiple durable consumers, and asynchronous decoupling justify the operational cost.

Recommended production behavior:

- Three JetStream nodes with persistent storage and stream replica count 3 for critical streams.
- Durable pull consumers for independently scalable telemetry, rules, notification, and real-time fan-out workers.
- Explicit consumer acknowledgements after successful processing.
- Bounded redelivery and backoff.
- Dead-letter/quarantine handling for poison events.
- Subject and stream retention limits by age and size.
- Publish deduplication using a stable event ID/message ID, plus consumer/database idempotency.
- Separate streams or retention policies for raw telemetry, commands, device lifecycle events, and audit-related events where operationally useful.
- Per-tenant quotas and fair processing so one noisy tenant cannot exhaust all stream capacity.
- Monitoring of storage usage, replicas, stream leader changes, consumer lag, oldest unprocessed event, redeliveries, and publish failures.

Example subject conventions:

```text
iot.telemetry.v1.{tenant_id}.{device_id}
iot.device-event.v1.{tenant_id}.{device_id}
iot.command-ack.v1.{tenant_id}.{device_id}
iot.lifecycle.v1.{tenant_id}.{device_id}
```

NATS subjects are internal service contracts. Only trusted services receive NATS credentials. Do not expose the NATS client port to public devices or browsers.

### 10.4 Processing consumers

Recommended consumer roles:

- Telemetry validator/normalizer.
- Time-series persistence.
- Device state and presence updater.
- Rules and alert evaluator.
- Notification dispatcher.
- Real-time WebSocket fan-out.
- Usage metering and quota aggregation.
- Archive/export pipeline.

Consumers must be independently scalable and idempotent. Separate critical command processing from bulk telemetry processing so telemetry backlog does not block actuation.

### 10.5 Backpressure and failure handling

Define behavior for:

- TimescaleDB unavailable or slow.
- NATS storage nearing capacity.
- Ingestion adapter restart.
- Malformed or oversized messages.
- A single tenant flooding the broker.
- Device reconnect storms.
- Worker crashes after database commit but before acknowledgement.
- Repeated redelivery and poison events.

Use queue/stream limits, admission control, retry/backoff, dead-letter handling, and device-side buffering. When a downstream dependency is degraded, the platform must apply an explicit load-shedding policy instead of allowing unbounded memory or disk growth.

### 10.6 HTTPS device ingestion (v2.2)

Some devices cannot run MQTT (third-party loggers, PLC gateways with only an HTTP client, cellular modules with HTTP-only firmware). They use a dedicated HTTPS API on `device.iotcloud.com`, served by the `http-ingestion-adapter` process role. It is a device-plane component: it is not part of the user-facing `api`, does not accept user sessions or JWTs, and has its own rate limits and scaling.

#### Contract

| Method and path | Purpose | Notes |
|---|---|---|
| `POST /v1/telemetry` | One event or a batch (max N events, max size per §21 plan) | Same envelope as MQTT §9.8. Response is the ingest ACK |
| `POST /v1/events` | Device events (boot, sleep, alarms) | Same semantics |
| `PUT /v1/state/reported` | Reported state with `state_version` | Optimistic version check |
| `GET /v1/state/desired` | Desired state, supports `If-None-Match` | ETag = desired version |
| `GET /v1/commands?wait=25` | Long-poll pending commands, still within `expires_at` | Returns 204 on timeout. Polling interval set per device profile |
| `POST /v1/commands/{command_id}/ack` | Receipt and execution result | Same ACK types as MQTT §12.5 |
| `GET /v1/ota/manifest` | Current signed manifest for this device | Download via short-lived signed URL |

Paths contain no tenant or device identifier. The device is known only from its credential (§6.4).

#### Device authentication tiers

| Tier | Mechanism | Where TLS terminates | Use for |
|---|---|---|---|
| A (preferred) | mTLS client certificate from the ThingsVU device CA | ThingsVU ingress on a **DNS-only** hostname. The ingress verifies the certificate and passes only the verified fingerprint in an internal header that it overwrites on every request. The adapter trusts that header only from the ingress peer address | ThingsVU hardware and any device that can hold a key |
| B | Per-request HMAC-SHA-256 signature with a per-device secret: `key_id`, `timestamp`, `nonce`, SHA-256 of the body, method and path. Reject outside ±5 min skew and reject reused nonces within the window (Redis `SET NX` with TTL) | May be proxied by Cloudflare (WAF and rate limits apply) | Third-party devices that cannot do mTLS but can compute HMAC |
| C (legacy, time-boxed) | Static bearer token, stored as a keyed hash | Either | Migration from Phase 1.1 only. Every credential has an expiry; UI flags these devices; tier removed once no active device uses it |

All tiers resolve through the same registry and `DeviceContext` chain (§6.4). Tier A and B credentials support rotation with an overlap window (§9.4).

#### Delivery semantics

- The adapter validates, normalizes and publishes to JetStream with `Nats-Msg-Id = event_id`, then responds. **The HTTP response is the ingest ACK.**
- `202 Accepted` with `{ "accepted": [event_ids], "duplicates": [event_ids], "acked_through_seq": n }`. Duplicates return the same success so device retries are safe.
- `400`/`422` with per-event reason codes for invalid events; valid events in the same batch are still accepted and listed.
- `413` for oversized bodies; `429` with `Retry-After` when the device or tenant exceeds its quota; `503` with `Retry-After` when JetStream is unavailable or above its admission threshold (backpressure). Devices keep spooling on 429/503/timeout and retry with the same `event_id`.
- Device clocks: accept `event_time` within the configured skew window (default −30 days to +5 minutes); otherwise set `quality = clock_suspect` and use `received_at` for ordering.
- Telemetry from both adapters lands in the same JetStream subjects (§10.3) and is indistinguishable downstream except for a `transport` field.

#### Security controls

- Separate hostname, ingress route and Kubernetes `Service`; the user-facing `api` never routes `/v1/telemetry`.
- Body size limit at ingress and adapter; JSON depth and key-count limits.
- No cookies, no CORS, no browser access.
- Per-credential and per-IP rate limits at the ingress; per-tenant quotas in the adapter.
- Authentication failures are logged with the credential id (never the secret) and counted in metrics; repeated failures trigger temporary lockout of that key id.

---

## 11. Device registry, provisioning and lifecycle

### 11.1 Device model

A device record should include:

- Immutable `device_id` and `tenant_id`.
- Site/zone/gateway relationship.
- Product model and hardware revision.
- Firmware version and capabilities.
- Serial number or manufacturing identifier, where available.
- Certificate fingerprint/serial or credential reference, never raw private keys.
- Provisioning and lifecycle status.
- Last connection, last telemetry, last reported state, and health metadata.
- Created/claimed/retired timestamps and actor references.

A gateway and a child device are distinct identities. A gateway must not implicitly become the owner of every downstream device's identity or authorization boundary.

### 11.2 Device lifecycle states

Use explicit states and authorized transitions. A suggested model is:

```text
manufactured
  -> pending_claim
  -> claimed
  -> provisioning
  -> active

active -> suspended -> active
active -> quarantined -> provisioning/active (after recovery)
active -> transfer_pending -> quarantined -> pending_claim -> claimed
active -> retired
quarantined -> retired
```

Use a separate credential state (`pending`, `active`, `renewing`, `revoked`, `expired`) so a credential can be rotated or revoked without losing the device's historical identity. Define which transitions require a tenant admin, platform operator, physical device action, or dual approval.

The device record should distinguish `last_connected_at`, `last_seen_at`, `last_telemetry_at`, and `last_healthy_at`. A connected MQTT session does not prove that telemetry is current or that the physical device is healthy.

### 11.3 Zero-touch provisioning

For home automation:

- Generate a high-entropy, single-use claim code or QR onboarding token.
- Store only a hash of the claim secret; set a short expiry, attempt limit, and rate limit.
- Require an authenticated tenant user with permission to claim devices.
- Bind the device to a tenant/site through a server-side transaction with a unique claim operation ID.
- Use the factory/bootstrap identity to authenticate the physical device independently of the human claim flow.
- After the claim is authorized, complete CSR/certificate issuance or activate a unique per-device credential. Never issue one shared fleet password.

For industrial devices:

- Use a manufacturing/bootstrap certificate or equivalent strong device identity.
- Verify product model, serial, ownership, and provisioning policy.
- Allow customer-controlled approval or dual control for high-value deployments.
- Support gateway enrollment separately from the enrollment of devices behind the gateway.

For ESP32-class devices, design the firmware provisioning process to support secure key storage where the selected hardware permits it. If a hardware secure element is not fitted, document the actual protections provided by Secure Boot, Flash Encryption, encrypted NVS, and physical/debug access controls rather than describing the device as hardware-rooted.

The provisioning API must be idempotent: repeating the same successful claim/provision operation must not create a second device identity or issue uncontrolled extra active certificates.

### 11.4 Device transfer and recovery

A tenant-to-tenant transfer is a security workflow, not a simple `UPDATE devices SET tenant_id = ...` operation.

Recommended sequence:

1. Mark the device `transfer_pending`; block new command issuance and OTA campaign assignment.
2. Require the old tenant's authorized release or a platform-admin recovery workflow with a documented reason and evidence.
3. Cancel or expire pending commands and revoke old tenant integrations/credentials that can act on the device.
4. Move the device to `quarantined`; disconnect the current MQTT session where supported.
5. Revoke the old operational certificate/token and clear old tenant-bound Wi-Fi, broker, automation, and configuration secrets from the device where the firmware supports it.
6. Require a new claim by the new tenant, using physical presence, a factory reset, or another approved proof-of-possession step.
7. Issue a new credential and bind the current device to the new tenant/site.
8. Reinitialize desired state and subscriptions; do not replay old tenant commands or retained private configuration.
9. Write an immutable audit event linking the old and new tenant bindings.

Preserve the immutable physical/device lineage, but preserve historical telemetry ownership. Recommended model: store the tenant binding/ownership epoch at event ingestion time. Historical rows remain associated with the tenant that owned the device when the event was produced/accepted; they must not become visible to the new tenant automatically. If the business later supports historical-data transfer, implement it as an explicit export/import or legally approved transfer with audit records.

Support lost-device quarantine, credential revocation/re-provisioning, replacement hardware with lineage, and tenant-internal site moves. All operations must be idempotent and audited.

## 12. Device twins, state and command execution

### 12.1 Desired and reported state

Maintain a durable device shadow/twin with separate `desired` and `reported` documents.

- `desired`: target state requested by the cloud/user/automation.
- `reported`: state last confirmed by the device.
- Each document should include a version/revision and update timestamp.
- The UI must distinguish desired state from confirmed physical state.
- Conflicts and stale reports must not silently overwrite newer desired state.

For safety-sensitive industrial operations, define device capability and command authorization separately from generic switch actuation.

### 12.2 Command API

Example:

```http
POST /v1/devices/{deviceId}/commands
Authorization: Bearer <access-token>
Idempotency-Key: 8b2c...
Content-Type: application/json
```

```json
{
  "command_type": "set_state",
  "parameters": {
    "relay_1": true
  },
  "expires_at": "2026-12-06T05:31:00.000Z",
  "expected_state_version": 42
}
```

The API must:

1. Authenticate the caller and establish the verified tenant context.
2. Verify device ownership and resource-level command permission.
3. Validate the device capability, parameter schema, command safety policy, and requested expiry. Enforce a server-side maximum TTL per command type; never allow the caller to create an indefinitely queued command.
4. Enforce tenant/device command rate and concurrency quotas.
5. Apply idempotency using the `Idempotency-Key` and a canonical request hash. Scope the key to tenant + authenticated actor/client + operation. If the same key is reused with a different request body, return `409 Conflict`; if the request is identical, return the original command record.
6. In one PostgreSQL transaction, create the durable command record, update the desired shadow where applicable using optimistic version checking, and insert an outbox record.
7. Return `202 Accepted` with `command_id`, status, and status URL. Do not wait for the physical device to execute before returning from the HTTP request.
8. Let the command dispatcher publish the command to the MQTT broker.
9. Update command status from device receipt ACK and execution result events.
10. Publish status changes to authorized WebSocket subscribers.

### 12.3 Command envelope and correlation

Use a versioned envelope similar to:

```json
{
  "schema_version": 1,
  "command_id": "uuid",
  "correlation_id": "uuid",
  "device_id": "device-uuid",
  "command_type": "set_state",
  "parameters": { "relay_1": true },
  "issued_at": "2026-12-06T05:30:00.000Z",
  "expires_at": "2026-12-06T05:31:00.000Z",
  "expected_state_version": 42
}
```

- `command_id` identifies one durable command and is the device-side idempotency key.
- `correlation_id` joins the API request, outbox record, MQTT publish, device ACK, worker processing, logs, and traces.
- `device_id` is checked against the authenticated connection/topic; the device must reject commands not addressed to itself.
- `issued_at` and `expires_at` use UTC timestamps. The cloud and device both enforce expiry, allowing documented clock skew.
- `expected_state_version` prevents an older desired-state command from overwriting a newer state revision.
- Tenant and device topic routing is constructed by the backend from the trusted registry. Do not construct topics from arbitrary request-body values.

### 12.4 Transactional outbox and dispatch

Do not update a command row and publish to MQTT as two uncoordinated operations. A process crash between the database commit and broker publish can create a recorded-but-never-published command, or a duplicate send after a retry.

Use a transactional outbox:

- Insert the command row and outbox row in the same PostgreSQL transaction.
- Include `tenant_id`, `command_id`, `correlation_id`, topic target, payload version, expiry, attempt count, `next_attempt_at`, and dispatch status.
- The dispatcher claims eligible rows with a bounded lease/claim timeout, publishes to the MQTT broker with QoS 1, and records the broker publish result.
- If the process crashes after the MQTT broker accepts the publish but before the DB update, retry with the same `command_id`; the device must deduplicate it.
- Stop retrying when the command expires or is cancelled/superseded. Apply bounded exponential backoff with jitter.
- After broker PUBACK, mark the command `published`, not `executed`.

### 12.5 Command lifecycle, ACKs and device idempotency

Use explicit lifecycle states, for example:

```text
accepted -> queued -> published -> received -> executing -> succeeded
    |          |          |          |             |
    |          |          |          +-----------> rejected
    |          |          +---------------------> expired/timed_out
    |          +-------------------------------> cancelled/superseded
    +------------------------------------------> rejected

executing -> failed / timed_out
```

Persist at least:

- `tenant_id`, `device_id`, `command_id`, `correlation_id`.
- Authenticated actor/service and authorization decision metadata.
- Idempotency key and request hash.
- Command type, versioned payload or payload reference.
- Created, published, received, executed, expiry, and terminal timestamps.
- Attempt count, last error, device result, and resulting state revision.

Distinguish the following acknowledgements:

1. **API acceptance:** ThingsVU has stored the command and outbox record.
2. **Broker publish acknowledgement:** the MQTT broker accepted the MQTT publish.
3. **Device receipt acknowledgement:** the device application received and validated the command.
4. **Execution result:** the device reports success/failure and resulting state.

An MQTT PUBACK is not a device receipt or physical execution acknowledgement. Device ACK messages must include `command_id`, `correlation_id`, ACK type, result, timestamp, optional error code, and resulting state revision.

The device firmware must persist a bounded set/window of recently processed command IDs (or a monotonic command sequence) so a duplicate QoS 1 delivery or cloud retry does not execute a non-idempotent action twice. For a duplicate, the device should return the previous result without repeating the physical action. If durable command-ID storage is impossible for a device class, restrict it to idempotent desired-state commands or explicitly document duplicate-actuation risk.

### 12.6 Offline and stale command behavior

- Set an expiry/deadline for every command; the cloud dispatcher and device firmware both enforce it.
- Do not queue non-idempotent commands indefinitely for an offline device.
- For desired-state operations, the latest state revision may supersede older queued revisions.
- For imperative actions (pulse, reset, unlock, dispense, etc.), require strict expiry, a unique command ID, replay protection, and explicit authorization.
- When a device reconnects, deliver only commands that remain valid and authorized. Do not blindly replay every old retained command.
- Return clear UI states for queued/offline, published, received, executing, expired, rejected, succeeded, and failed.
- Reconcile desired/reported state after reconnect; never infer physical execution solely from a successful MQTT publish.

### 12.7 Latency targets

Do not promise a universal end-to-end actuation target such as sub-200 ms over the public Internet. Measure and publish separate metrics:

- API request to command record creation.
- API request to broker publish acknowledgement.
- Broker publish to device receipt.
- Device receipt to physical execution acknowledgement.
- Device acknowledgement to UI update.

Set p50/p95/p99 targets by device network, region, and service tier. The platform controls only part of the total device-to-cloud path.

---

## 13. Rules, alerts, notifications and integrations

### 13.1 Rules engine

Start with a platform-defined, declarative rules engine rather than arbitrary code execution.

Support:

- Metric threshold and range conditions.
- Duration/window conditions (for example, temperature above a threshold for a configured period).
- Hysteresis and debounce to prevent alert flapping.
- Device/site scope.
- Severity, acknowledgement, escalation, and quiet-hour policy.
- Rule versioning and enable/disable lifecycle.
- Per-tenant rule limits and evaluation quotas.

For stateful windowing, decide whether the state lives in a stream processor, a dedicated state store, or Timescale continuous aggregates. Do not implement long-running evaluation with unbounded in-memory state in a stateless worker.

### 13.2 Notification delivery

Support email, push notification (FCM/APNs), and SMS through pluggable providers.

- Use a durable notification/outbox record.
- Retry transient provider errors with bounded backoff.
- Record provider response and delivery state.
- Enforce tenant notification quotas.
- Deduplicate notifications using a rule/event key.
- Keep notification templates tenant-aware and safely escaped.

### 13.3 Outbound webhooks

- Sign webhook requests with per-endpoint secrets (HMAC).
- Include event ID, timestamp, and delivery attempt metadata.
- Provide idempotency guidance to customers.
- Use connect/read timeouts, retry policy, and dead-letter handling.
- Prevent SSRF: block loopback, link-local, private metadata, and disallowed internal destinations; validate DNS/IP at connection time to resist rebinding.
- Support secret rotation and endpoint verification.
- Allow tenant administrators to inspect and replay failed deliveries within authorization limits.

---

## 14. OTA firmware management

### 14.1 Artifact and manifest model

Store firmware binaries in private object storage. Each release should have an immutable manifest containing:

- Product family and hardware revision compatibility.
- Firmware version and release channel.
- Artifact object key and size.
- Cryptographic hash (for example, SHA-256).
- Digital signature and signing-key identifier.
- Minimum bootloader version and dependency constraints.
- Release notes and approval metadata.
- Creation time and rollout policy.

TLS protects transport, but is not a replacement for firmware authenticity verification. The device must verify the manifest/signature and artifact hash using a public key pinned or otherwise trusted by its boot chain before installation.

### 14.2 Rollout lifecycle

Support:

```text
created -> validated -> approved -> scheduled -> running -> completed
                                          |          |
                                          v          v
                                       paused      aborted
```

- Canary rollout followed by configurable percentage waves.
- Device/site/tenant targeting.
- Per-hardware and current-firmware compatibility checks.
- Concurrency limits and bandwidth windows.
- Failure thresholds that pause or abort the campaign.
- Device download/install/reboot/report status.
- Retry and rollback policy.
- Immutable release history and audit trail.

Where hardware supports it, use secure boot, flash encryption, A/B image slots, rollback after failed boot, and anti-rollback counters. These capabilities depend on the device hardware and bootloader design and must be specified per product family.

### 14.3 Firmware security

- Protect signing keys in a KMS/HSM or an access-controlled signing service.
- Separate firmware build and release approval permissions.
- Produce build provenance/SBOM where practical.
- Scan artifacts before approval.
- Use short-lived signed download URLs or device-scoped download authorization.
- Never expose a public bucket containing all tenant firmware artifacts.
- Audit signing, approval, campaign creation, pause, abort, and rollback actions.

---

## 15. Web, mobile and real-time interface

### 15.1 Web frontend (v2.2)

**Decision:** the console is rebuilt from scratch. The Phase 1.1 Angular application is retired and is used only as a reference for API behaviour. A separate UI design specification (visual design, tokens, component inventory) will be written; §15.5 is the proposed information architecture for review.

Stack:

- React + TypeScript + Vite, single-page application served as static assets by the ThingsVU ingress for every tenant host (§5.2).
- Tailwind CSS v4 for styling and design tokens (CSS variables for tenant branding: primary colour, logo, radius).
- shadcn/ui components on **Base UI** primitives. shadcn/ui made Base UI its default primitive library in July 2026 ([shadcn changelog](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default)); generate components with the Base UI option and own the code in `packages/ui`.
- TanStack Router (type-safe routes, search-param state for filters and time ranges) and TanStack Query for server state, caching and WebSocket-driven invalidation.
- TanStack Table for large device and event lists (server-side pagination, sorting, filtering).
- Forms: React Hook Form with Zod schemas generated from, or shared with, `packages/contracts`.
- Charts: Apache ECharts for dashboards; uPlot for dense high-rate time series if ECharts is too heavy at the data volume tested.
- Maps: MapLibre GL with an open tile source, for site and device location views.
- Zustand only for transient client state that needs sharing (for example, the live-stream subscription registry).
- Testing: Vitest + Testing Library for components, Playwright for end-to-end flows, axe checks in CI for accessibility.

Rules carried from v2.1:

- The browser talks only to the BFF over HTTPS with the session cookie, and to the real-time gateway over an authenticated WebSocket. No access tokens in the browser, no NATS or MQTT credentials.
- The hostname may be used to fetch public bootstrap metadata (`GET /api/v1/public/tenant-bootstrap`) for branding and login options. It never decides authorization.
- Every screen distinguishes desired from reported state, and broker-published from device-acknowledged commands (§12).
- Accessibility target: WCAG 2.2 AA. Keyboard-complete, visible focus, 4.5:1 text contrast, no colour-only status (always icon + text).
- Responsive from 360 px phones to wide operator monitors; dense tables collapse to cards below 768 px.

### 15.2 Mobile

React Native/Expo is a reasonable candidate if the device features, background behavior, Bluetooth provisioning, push notification, and native SDK requirements fit. Validate the required BLE, secure-storage, background execution, and OTA-support needs before committing to Expo-managed workflows.

### 15.3 Real-time gateway

- Authenticate the WebSocket handshake using the BFF session or a short-lived token obtained through a protected flow.
- Validate origin and session state.
- Resolve tenant/site permissions server-side.
- Assign connection rooms from verified authorization, never directly from untrusted client-supplied room names.
- Apply per-connection and per-tenant subscription limits.
- Throttle/coalesce high-frequency telemetry for dashboard rendering.
- Implement backpressure and disconnect slow clients rather than allowing unbounded buffering.
- Use a Redis/Valkey adapter or another supported shared fan-out mechanism when multiple gateway replicas are deployed.
- Keep live UI state distinct from authoritative persisted state.

Suggested room naming is internal only, for example:

```text
tenant:{tenant_id}:site:{site_id}
tenant:{tenant_id}:device:{device_id}
```

The server must verify every requested subscription against authorization before joining a room.

### 15.4 UI data frequency

Do not send every raw sensor sample to every browser by default. Define separate rates for:

- Durable raw telemetry ingestion.
- Dashboard live display.
- Alarm evaluation.
- Device state updates.

Coalesce or downsample dashboard updates based on chart resolution and user-visible needs. Keep the full-resolution history in the telemetry store where the plan allows it.

### 15.5 Console layout and screens (v2.2, proposal for review)

#### Application shell

```text
+---------------------------------------------------------------------------+
| [Tenant logo] Tenant name v | Site switcher v | Search (Ctrl+K) | Alerts(3) | User v |
+-------------+-------------------------------------------------------------+
| Overview    |  Breadcrumb: Sites / Pune Plant / Boiler room               |
| Sites       |  Page title                         [Primary action]        |
| Devices     |  ---------------------------------------------------------  |
| Dashboards  |  Content                                                    |
| Alerts      |                                                             |
| Rules       |                                                             |
| Commands    |                                                             |
| Firmware    |                                                             |
| Integrations|                                                             |
| Settings    |                                                             |
| ----------- |                                                             |
| Platform*   |  * platform-admin only                                      |
+-------------+-------------------------------------------------------------+
```

- Left navigation collapses to icons on tablets and to a drawer on phones.
- Tenant switcher appears only when the user has more than one active membership; switching changes host (`acme.iotcloud.com` to `beta.iotcloud.com`) rather than a client-side flag.
- Site switcher scopes lists, dashboards and alerts to the user's assigned sites (§7.4).
- Command palette (Ctrl+K) searches devices, sites, dashboards and recent commands.
- Global connection banner shows real-time gateway status ("Live", "Reconnecting", "Paused").

#### Screen inventory

| Area | Screen | Key content | Roles |
|---|---|---|---|
| Auth | Tenant login | Tenant branding, login methods from bootstrap, SSO button where configured | Public |
| Auth | Tenant picker | Shown after login when user has several memberships | Any user |
| Overview | Home | Fleet health tiles (online, stale, offline, quarantined), open alerts by severity, recent commands, firmware compliance, ingest rate sparkline | Viewer+ |
| Sites | Site list / map | Tree (site, building, zone) + map; device counts and health per node | Viewer+ |
| Sites | Site detail | Zones, gateways, devices, site dashboard, site users | Viewer+, Site Admin edits |
| Devices | Device list | Server-paginated table: name, model, site, lifecycle state, connectivity (`connected`, `recently_seen`, `telemetry_stale`), firmware, last telemetry, credential tier; saved filters; bulk actions | Viewer+ |
| Devices | Device detail: Overview | Health, last values with units, lifecycle state, identity (serial, hw_rev, firmware), location | Viewer+ |
| Devices | Device detail: Telemetry | Metric picker, time range, aggregation (raw, 1 min, 1 h, 1 d), chart + table, CSV export | Viewer+ |
| Devices | Device detail: State | Desired vs reported side by side with versions and timestamps; pending changes highlighted; edit desired state | Operator+ |
| Devices | Device detail: Commands | Issue command from capability schema; history with lifecycle (accepted, published, received, executing, succeeded/failed/expired) | Operator+ |
| Devices | Device detail: Events | Boot, sleep, alarms, connectivity transitions | Viewer+ |
| Devices | Device detail: Credentials | Credential tier, validity, rotation history, rotate/revoke, quarantine | Tenant Admin |
| Devices | Device detail: Firmware | Current version, update history, campaign membership | Viewer+ |
| Devices | Claim device | Scan QR or enter claim code, choose site, confirm; shows provisioning progress until first ACKed telemetry | Site Admin+ |
| Devices | Device models | Capabilities, metric catalogue (name, unit, type, range), command schemas, default reporting interval | Tenant Admin |
| Dashboards | List / viewer | Grid of widgets bound to devices, sites or metrics; live updates coalesced to 1 to 2 Hz | Viewer+ |
| Dashboards | Editor | Drag-and-drop grid, widget library (line, gauge, value card, table, map, status), per-widget data source | Tenant Admin, Site Admin |
| Alerts | Alert inbox | Active, acknowledged, resolved; severity, source, duration; acknowledge with note | Operator+ |
| Rules | Rule list / editor | Condition builder (threshold, range, duration window, hysteresis), scope, severity, notification policy, test against history | Tenant Admin, Site Admin |
| Commands | Command log | Tenant-wide command history with filters and correlation IDs | Operator+ |
| Firmware | Releases | Uploaded artifacts, signature status, compatibility (model, hw_rev), approval state | Tenant Admin |
| Firmware | Campaigns | Create campaign (target, canary %, waves, failure threshold), live progress, pause/abort | Tenant Admin |
| Integrations | Webhooks | Endpoints, secret rotation, delivery log with replay | Integrator, Tenant Admin |
| Integrations | API credentials | Create, scope, rotate, revoke | Tenant Admin |
| Settings | Users and roles | Invite, role, site scope, suspend; membership history | Tenant Admin |
| Settings | Tenant | Branding, domains, login methods/SSO, data retention, notification channels | Tenant Owner |
| Settings | Usage and quotas | Devices, messages/day, storage, API calls vs plan limits | Tenant Owner |
| Settings | Audit log | Filterable, exportable, read-only | Tenant Admin |
| Platform | Tenants | Create, suspend, plan, domains, health per tenant | Platform admin |
| Platform | Support access | Time-bound, reason-coded access requests and approvals | Platform support |
| Platform | Operations | Links to Grafana dashboards, broker and pipeline health summary | Platform admin |

#### UX states every data screen must handle

Loading skeleton, empty state with next action, partial data (some devices stale), permission denied (explain which role is needed), offline/reconnecting real-time feed, and stale-data timestamp ("as of 13:42 IST").

#### Suggested build order

1. Shell, login, tenant bootstrap, tenant picker.
2. Device list, device detail (Overview, Telemetry), claim flow.
3. Home overview, alerts inbox.
4. State and commands tabs.
5. Dashboards viewer, then editor.
6. Firmware and campaigns, rules, integrations, settings, platform admin.

---

## 16. Backend application architecture

### 16.1 Start as a modular monolith

Use NestJS with clear domain modules. Build and maintain one principal codebase initially, but deploy different process roles where their resource and scaling profiles differ.

Recommended modules:

1. Tenant, domain, plan, and organization management.
2. Identity integration and authorization policy.
3. Site, zone, gateway, device registry, and provisioning.
4. Device models, capabilities, and protocol schemas.
5. Device twin/state management.
6. Command API and command outbox/dispatcher.
7. Telemetry query and export API.
8. Rules, alarms, and notification orchestration.
9. Firmware release and OTA campaign management.
10. Customer integrations, API credentials, and webhooks.
11. Usage metering and quota enforcement.
12. Audit and platform administration.

### 16.2 Separate deployment roles

| Deployment | Responsibility | Scaling driver |
|---|---|---|
| `api` | REST APIs, tenant context, authz, management workflows | API request rate and latency |
| `mqtt-ingestion-adapter` | Broker shared-subscription consumer and JetStream publisher | MQTT message rate and adapter lag |
| `http-ingestion-adapter` | (v2.2) HTTPS device API on `device.iotcloud.com`, JetStream publisher, command long-poll | Device HTTP request rate and JetStream ACK latency |
| `broker-sync` | (v2.2) Reconciles broker Dynamic Security clients/roles from PostgreSQL; may run inside `command-worker` initially | Device lifecycle event rate |
| `telemetry-worker` | Validation, normalization, persistence, aggregates | Telemetry throughput and DB write capacity |
| `command-worker` | Outbox dispatch, command state and retry | Command throughput and ACK latency |
| `rules-worker` | Rule evaluation and alert creation | Event rate and rule complexity |
| `notification-worker` | Email, push, SMS, webhook delivery | Delivery backlog and external provider limits |
| `realtime-gateway` | WebSocket connections and event fan-out | Concurrent clients and fan-out rate |
| `ota-worker` | Firmware campaign scheduling and progress | Concurrent campaigns and device download rate |

These roles may share packages and be deployed together for the pilot. They must not share unbounded queues or compete without resource limits once production traffic increases.

### 16.3 Internal contracts

- REST: OpenAPI specifications, versioned endpoints, consistent error format, pagination, and idempotency conventions.
- MQTT: documented topic and payload schemas.
- NATS: documented subject/event schemas and consumer acknowledgement semantics.
- WebSocket: documented event types, ordering expectations, and reconnect behavior.
- Use JSON Schema or Protobuf as the canonical event-contract format.
- Use contract tests to check compatibility between device firmware, adapter, workers, and API.
- Do not share persistence entities directly with the frontend. Share API DTOs and validation contracts instead.

### 16.4 Reliability patterns

Use the following selectively and consistently:

- Transactional outbox for database-to-message publication.
- Inbox/idempotency table or stable event IDs for message processing.
- Bounded retries with exponential backoff and jitter.
- Dead-letter/quarantine handling.
- Optimistic concurrency for device state.
- Timeouts and circuit breakers for external providers.
- Explicit request correlation and distributed tracing.
- Graceful shutdown that stops accepting new work and drains in-flight messages.

---

## 17. Monorepo structure

Use pnpm workspaces with Turborepo or an equivalent task runner. Keep shared contracts and libraries separate from application deployments.

```text
thingsvu-cloud/
├── apps/
│   ├── web/                       # React + Vite + Tailwind + shadcn/ui (Base UI) console
│   ├── mobile/                    # React Native / Expo app
│   ├── api/                       # NestJS management and REST API
│   ├── mqtt-ingestion-adapter/    # Broker shared-subscription consumer -> NATS
│   ├── http-ingestion-adapter/    # (v2.2) HTTPS device API -> NATS
│   ├── telemetry-worker/          # Validation, persistence and aggregates
│   ├── command-worker/            # Transactional outbox dispatcher and ACK handling
│   ├── rules-worker/              # Rules and alarm evaluation
│   ├── notification-worker/       # Email, push, SMS and webhook delivery
│   └── realtime-gateway/          # WebSocket fan-out
├── packages/
│   ├── contracts/                 # REST DTOs, event schemas, MQTT contracts
│   ├── authorization/             # Tenant/resource policy definitions
│   ├── device-protocols/          # Device model and capability contracts
│   ├── database/                  # Query helpers and migration support
│   ├── observability/             # Logging, metrics and tracing conventions
│   ├── ui/                        # Shared frontend components
│   ├── config/                    # Shared lint/build configuration
│   └── test-utils/                # Contract and integration test helpers
├── infra/
│   ├── cloudflare/                # DNS records, HTTP edge rules and origin configuration
│   ├── kubernetes/                # Helm charts and environment overlays
│   ├── database/                  # Migrations, policies and backup configuration
│   ├── mqtt-broker/               # Mosquitto config, Dynamic Security bootstrap, CA bundle/CRL refs
│   ├── nats/                      # Stream, consumer and account configuration
│   ├── identity/                  # Keycloak realm/org configuration as code
│   ├── terraform/                 # Infrastructure provisioning
│   └── scripts/                   # Provisioning, certificates and operations
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── device-protocols/
│   ├── security/
│   ├── runbooks/
│   └── decisions/                 # Architecture Decision Records (ADRs)
└── turbo.json
```

Do not put private CA keys, signing keys, production passwords, or customer secrets in this repository. Store only templates and non-secret configuration references.

---

## 18. Observability, audit and operations

### 18.1 Observability stack

Use the following stack as the standard ThingsVU observability baseline:

- **Prometheus:** scrape and store application, Kubernetes, the MQTT broker, NATS, PostgreSQL/TimescaleDB, and node metrics. Use `ServiceMonitor`/scrape configuration or explicit scrape jobs consistently.
- **Grafana:** dashboards, alert visualization, and operations views.
- **Grafana Loki:** centralized application, ingress, broker, and worker logs.
- **Grafana Alloy:** agent/collector for Kubernetes container logs, host logs, Prometheus scraping/forwarding where appropriate, and OpenTelemetry pipelines. Configure Alloy as a DaemonSet for node/container log collection; add a Deployment/sidecar only for a specific centralized receiver use case.
- **OpenTelemetry SDKs:** instrument NestJS API, ingestion adapter, workers, and real-time gateway with trace and metric context. Export traces to Tempo or another OpenTelemetry-compatible trace backend if distributed tracing is enabled.

Promtail must not be introduced for a new deployment. Use Grafana Alloy as the collection agent. Keep the application instrumentation independent of the collector so the export destination can be changed without changing domain code.

#### Logging and telemetry conventions

- Emit structured JSON logs with `timestamp`, `level`, `service`, `version`, `environment`, `trace_id`, `span_id`, and safe request/event correlation fields.
- Keep `tenant_id`, `device_id`, and `command_id` as structured log fields/metadata, not default high-cardinality Prometheus labels or Loki index labels.
- Scrape `/metrics` endpoints for service metrics; do not send business telemetry measurements through Prometheus.
- Use Prometheus for bounded operational metrics, TimescaleDB for device telemetry, and Loki for logs. These stores serve different purposes.
- Define log retention and deletion separately from telemetry retention, with access controls for cross-tenant support investigations.
- Never log credentials, JWTs, private keys, bootstrap secrets, or full device payloads that may contain customer-sensitive data.

### 18.2 Metrics

Track at least:

**API and application**
- Request rate, errors, latency p50/p95/p99.
- Authentication failures and authorization denials.
- DB pool saturation and query latency.
- Background job queue depth, retries, and oldest pending item.

**MQTT broker**
- Current connections and connection churn.
- Connect/authentication/authorization failures.
- Publish/subscribe rate by QoS.
- Message drops, inflight queue, persistent-session usage, and broker resource use.
- Per-tenant quota usage and throttling.

**Ingestion/NATS**
- Adapter receive/publish rate and error rate.
- JetStream publish acknowledgement latency.
- Stream storage, replica health, consumer lag, redelivery and DLQ rate.
- Oldest unprocessed message age.

**Database/TimescaleDB**
- CPU, memory, disk, IOPS, WAL growth, replication lag, connection count.
- Insert latency and batch size.
- Hypertable/chunk growth, compression status, retention job status.
- Slow queries and continuous aggregate refresh failures.

**Commands and OTA**
- Command accepted/published/executed/failed/expired rates.
- Device ACK latency percentiles.
- OTA campaign progress, download failures, install failures, rollback rate.

### 18.3 Cardinality and tenant labels

Do not automatically put `device_id`, user ID, request ID, or every tenant ID into Prometheus labels. Unbounded label cardinality can make the metrics system itself unstable and expensive.

Use:

- Low-cardinality metric labels for service, region, result, protocol, and bounded plan/tier.
- Structured log and trace attributes for tenant/device/request context.
- A separate per-tenant usage/analytics view for product reporting.
- Deliberate high-cardinality metrics only where the active set and monitoring cost are understood and bounded.

Do not make tenant/device identifiers indexed Loki labels by default. Keep them as structured metadata or parsed fields unless a tested cardinality budget supports indexing.

### 18.4 Audit trail

Audit at least:

- Tenant creation, suspension, deletion, and domain changes.
- User invitation, role/membership changes, SSO changes, and support access.
- Device claim, transfer, quarantine, certificate issuance/revocation, and retirement.
- Command issuance and privileged command execution.
- Rule changes and alert acknowledgement where required.
- Firmware signing/approval/campaign changes.
- API credential creation, use, rotation, and revocation.
- Data export, retention changes, and administrative cross-tenant access.

Audit events should be append-only from the application perspective, protected from tenant administrators, retained according to policy, and exported/backed up independently as required.

### 18.5 Security logging

- Never log access tokens, refresh tokens, passwords, private keys, full MQTT credentials, or firmware signing secrets.
- Redact personal data and sensitive payload fields.
- Restrict log access by operational role.
- Define retention and deletion rules that are consistent with customer contracts and incident-response requirements.

---

## 19. Backup, disaster recovery and business continuity

### 19.1 Backup scope

Back up and restore-test:

- PostgreSQL/TimescaleDB using point-in-time recovery (base backups plus WAL archiving) where supported.
- Keycloak database and realm/organization configuration.
- the MQTT broker configuration, authentication/authorization data, and any persistent broker state required by the chosen design.
- NATS configuration and JetStream data according to stream durability requirements.
- Firmware artifacts, manifests, and object metadata.
- CA and certificate authority metadata, protected signing keys, encryption keys, and recovery material.
- Kubernetes/Helm/Terraform configuration and application release references.
- Audit data and tenant export metadata.

A `pg_dump` alone is not a complete point-in-time recovery strategy for a live production database. Use an appropriate backup/PITR design and regularly test it.

### 19.2 Backup policy

- Encrypt backups in transit and at rest.
- Store backups outside the primary compute failure domain and preferably in a separate account/project.
- Use immutable/object-lock controls where required by the threat model and storage provider.
- Define daily/weekly/monthly retention and legal hold behavior.
- Monitor backup freshness and backup-job failures.
- Test full restore and point-in-time restore on a schedule.
- Document key recovery; a backup encrypted by an unavailable key is not a usable backup.

### 19.3 RPO and RTO

RPO and RTO are explicit product/operations requirements, not values to infer from the presence of backups.

- **RPO (Recovery Point Objective):** maximum acceptable amount of committed data that may be lost after a failure.
- **RTO (Recovery Time Objective):** maximum acceptable time to restore the service to the agreed operating level.

Use the following as initial engineering targets for planning and testing. They are not customer SLAs until achieved in repeatable restore exercises:

| Data/service | Initial pilot target | Required mechanism / qualification |
|---|---|---|
| Tenant, identity mapping, memberships, devices, configuration | RPO <= 15 minutes; RTO <= 4 hours | PostgreSQL base backup plus continuous WAL archiving to independent object storage; restore test measures actual RTO |
| Commands and device shadows | RPO <= 15 minutes; RTO <= 4 hours | Stored in PostgreSQL with command outbox; after restore, expire stale commands and reconcile desired/reported state before dispatch resumes |
| Audit trail | RPO <= 15 minutes; RTO <= 4 hours | Same DB PITR protection or a separately replicated append-only audit sink if the customer requires stronger retention |
| Telemetry accepted by JetStream | RPO determined by JetStream persistence/backup policy; target <= 15 minutes only when independent snapshots/replication meet that bound | A JetStream publish ACK on a single local disk does not protect against total loss of that node/disk. For reliable device delivery, keep device-side spool/retry and define when events may be deleted |
| Firmware binaries and signed release manifests | RPO 0 for an immutable release after a second verified copy exists; RTO <= 4 hours | Immutable versioned objects, checksums/signatures, and independent copy/backup; release metadata remains subject to PostgreSQL RPO |

For a pilot using daily logical dumps only, the database RPO is up to 24 hours, not 15 minutes. To target a 15-minute RPO, configure continuous WAL archiving or another tested point-in-time recovery mechanism and monitor archive lag. State the actual achieved RPO in the runbook.

RTO must be measured with a timed restore that includes database recovery, broker/event-store recovery, application deployment, secret/certificate availability, DNS/ingress checks, and device reconnect behavior. A backup job completing successfully does not prove that the platform can be restored.

Test full restore and point-in-time restore at least monthly for the initial environment; perform a broader disaster-recovery exercise at least quarterly once customer data is hosted. Record the restore point, elapsed time, missing data, and corrective actions. Adjust cadence to customer contracts and data criticality.

### 19.4 Disaster recovery modes

Start with a documented backup-and-restore or warm-standby strategy. Active-active multi-region is a later architecture decision because command ordering, device regional affinity, data ownership, and duplicate event processing require explicit design.

Assign each tenant a home region when data residency or latency requirements justify regional placement. Keep device DNS/endpoint failover behavior and command replay semantics explicit.

---

## 20. Security baseline and threat controls

| Threat | Required control |
|---|---|
| Cross-tenant API access | Verified tenant membership, resource authorization, tenant-aware RLS, negative tests |
| Cross-tenant MQTT access | Unique device identity, broker-side ACL, strict identifier validation, no anonymous access |
| Stolen device credential | Unique credentials, expiry/rotation, revocation, quarantine, secure key storage where supported |
| Token theft | BFF and secure cookies for web, PKCE, short access-token lifetime, refresh rotation, revocation |
| SQL injection | Parameterized queries, input validation, least-privilege DB role, RLS as defense in depth |
| Noisy-neighbor tenant | Connection/message/API/storage/queue quotas and fair scheduling |
| Command replay | Stable command ID, expiry, device-side idempotency, sequence/revision validation |
| Firmware tampering | Signed manifest/artifact, device signature verification, secure boot where available |
| Compromised service | Separate workload identities, least privilege, network policies, secret rotation, audit |
| Data exfiltration | Private object storage, scoped credentials, export authorization, audit, egress controls |
| Webhook SSRF | Destination validation, private-address blocking, DNS rebinding protection, timeouts |
| Backup compromise | Separate account, encryption, least privilege, immutable copies, restore tests |
| Operational misuse | JIT support access, approval, reason capture, audit and expiry |

Also implement dependency scanning, container image scanning, SBOM generation, vulnerability remediation SLAs, secure build pipelines, signed release artifacts, and periodic penetration testing.

---

## 21. Tenant quotas, fairness and service plans

An enterprise multi-tenant system must protect itself from one tenant consuming disproportionate resources.

Define plan limits for:

- Registered devices and concurrent MQTT connections.
- Connection attempts/reconnect rate.
- Messages per second and daily message volume.
- Maximum payload and batch size.
- Retained messages and offline queue size.
- Telemetry retention and aggregate history.
- API requests and concurrent requests.
- WebSocket sessions and live subscriptions.
- Rules, notification recipients, and webhook endpoints.
- Firmware storage and concurrent OTA downloads.
- Exports and report generation.

Enforce limits at the closest practical boundary: the MQTT broker for connection/topic/message controls, API gateway for HTTP, workers for queues/processing, and database/object storage for retention/quota enforcement.

Use soft-warning thresholds before hard throttling where the commercial plan allows it. Document behavior when a tenant exceeds quota; do not silently drop or delay safety-critical traffic without a defined policy.

---

## 22. Performance and capacity validation

### 22.1 Workload model

Before sizing production infrastructure, collect these inputs:

- Registered devices and peak concurrent connections.
- Average and peak telemetry messages per device per second.
- Average and p99 payload size.
- Batch size and compression ratio.
- QoS mix and percentage of retained messages.
- Reconnect storms after network/power outages.
- Number of subscribers per device/site and real-time fan-out.
- Historical query patterns and dashboard concurrency.
- Raw retention, aggregate retention, and archive retention.
- Rule evaluation rate and notification rate.
- Command rate and required device acknowledgement latency.
- OTA campaign size and concurrent download count.

### 22.2 Required performance tests

- Sustained telemetry ingest at forecast peak.
- At least 2x forecast peak throughput for a defined soak period.
- Short burst test above normal peak.
- Mass reconnect test after simulated broker/network outage.
- MQTT broker restart (single node) with mass reconnect; node failure and recovery once clustered.
- One NATS node failure and recovery.
- One application worker failure while consumers are processing.
- PostgreSQL failover or controlled DB restart.
- TimescaleDB retention/compression/aggregate jobs during ingest.
- High-cardinality tenant/device query workload.
- WebSocket fan-out with representative dashboards.
- Firmware rollout with the expected number of concurrent devices.
- Tenant noisy-neighbor test.

### 22.3 Acceptance measurements

Record throughput, p50/p95/p99 latency, error rate, dropped events, duplicate rate, backlog growth, recovery time, CPU/memory, disk IOPS, storage growth, and cost per million messages.

Capacity increases must be triggered by measured SLO degradation or forecasted resource saturation, not arbitrary thresholds such as “2,500 devices”.

---

## 23. API surface (initial proposal)

All endpoints are versioned under `/v1` and enforce tenant context and resource authorization.

| Area | Example endpoints |
|---|---|
| Tenant bootstrap | `GET /v1/public/tenants/{slug}/bootstrap` |
| Tenant administration | `GET /v1/tenants/current`, `PATCH /v1/tenants/current` |
| Membership | `GET /v1/users/me/tenants`, `POST /v1/tenants/{tenantId}/invitations` |
| Sites/zones | `GET /v1/sites`, `POST /v1/sites`, `GET /v1/sites/{siteId}` |
| Devices | `GET /v1/devices`, `POST /v1/devices`, `GET /v1/devices/{deviceId}` |
| Provisioning | `POST /v1/devices/claim`, `POST /v1/devices/{deviceId}/credentials/rotate` |
| Device state | `GET /v1/devices/{deviceId}/state`, `PATCH /v1/devices/{deviceId}/desired-state` |
| Commands | `POST /v1/devices/{deviceId}/commands`, `GET /v1/commands/{commandId}` |
| Telemetry | `GET /v1/devices/{deviceId}/telemetry`, `POST /v1/exports` |
| Rules/alerts | `GET /v1/rules`, `POST /v1/rules`, `GET /v1/alerts` |
| OTA | `POST /v1/firmware/releases`, `POST /v1/ota/campaigns`, `GET /v1/ota/campaigns/{campaignId}` |
| Integrations | `POST /v1/webhooks`, `POST /v1/api-credentials` |
| Audit | `GET /v1/audit-events` |

The public tenant bootstrap endpoint must return only non-sensitive display/bootstrap metadata. It must not reveal internal tenant IDs unnecessarily, Keycloak secrets, private configuration, user membership, or device inventory.

---

## 24. Rollout plan

### Phase 0: Foundation

- (v2.2) Migrate the Phase 1.1 code to pooled PostgreSQL + RLS, least-privilege roles and the v2.2 guard chains before adding any new domain module (§8.8).
- (v2.2) Retire HTTP ingestion on the user-facing API; stand up `http-ingestion-adapter` on `device.iotcloud.com` with tiers A to C (§10.6).
- (v2.2) Start the React console scaffold (shell, login, bootstrap, tenant picker) against the BFF once the UI design spec is approved.
- Finalize tenant and device identity model.
- Define MQTT topics, payload schemas, command envelope, and device event IDs.
- Implement Keycloak integration, `user_identities`, tenant-domain lookup, server-side membership checks, and a tested NestJS TenantContextGuard.
- Implement PostgreSQL schema, tenant constraints, RLS, migration process, and tests.
- Implement device claim/provisioning, certificate issuance/renewal/revocation, broker cache invalidation, and ownership transfer.
- Deploy Mosquitto 2.1 (single node) with `broker-sync`, anonymous access disabled, and strict per-device Dynamic Security roles (§9.1).
- Define observability conventions and security logging.

### Phase 1: Functional pilot

- Deploy a controlled non-HA environment.
- Implement device registry, MQTT ingestion, telemetry storage, dashboards, device status, and command ACK lifecycle.
- Validate the NATS ingestion adapter with device-side persistent spool, JetStream publish ACK, application-level ingest ACK, restart tests, and duplicate-event tests; and validate the HTTP ingestion adapter with the same duplicate, restart and backpressure tests.
- Test reconnect behavior, duplicates, offline devices, and database restart.
- Implement PostgreSQL PITR/WAL archiving and independent backups; set pilot RPO/RTO targets and perform a timed restore.
- Onboard a small number of real devices and measure actual payload/rate patterns.

### Phase 2: Production readiness

- Scale process replicas and stateful dependencies when measured workload or availability requirements justify it; keep this as a deployment change, not a domain-model redesign.
- Implement quota enforcement and noisy-neighbor controls.
- Complete RLS, MQTT ACL, WebSocket and object-storage isolation tests.
- Implement certificate renewal/revocation, signed OTA, audit, and tenant lifecycle.
- Confirm achieved RPO/RTO and SLOs through timed restore/DR drills; do not convert targets into customer SLAs before validation.
- Complete security review and independent penetration testing.

### Phase 3: Scale and enterprise expansion

- Separate ingestion, telemetry, command, rules, and real-time capacity based on load.
- Add dedicated tenant cells where workload or isolation requires them.
- Add enterprise SSO/SCIM, customer-managed domain, regional placement, and advanced audit/export controls as product requirements dictate.
- Add multi-region DR or active-active only after device affinity and data consistency requirements are settled.

---

## 25. Production readiness acceptance checklist

### Tenant isolation

- [ ] Tenant identity is resolved from the canonical host/domain registry or a validated tenant selector; selector headers never grant authorization.
- [ ] JWT `(iss, sub)` maps to an internal user identity; email is not used as the identity key.
- [ ] Every protected request verifies active tenant membership and resource/site scope.
- [ ] Tenant membership revocation has a documented cache invalidation/maximum-effective-time.
- [ ] Cross-tenant API tests cover list, read, create, update, delete, export, and background jobs.
- [ ] RLS is enabled and tested on all tenant-owned tables with both `USING` and `WITH CHECK`.
- [ ] Tenant tables use `FORCE ROW LEVEL SECURITY`; runtime roles are not table owners, superusers, or `BYPASSRLS`.
- [ ] Tenant context is set transaction-locally with `set_config(..., true)` and every repository call uses the transaction manager.
- [ ] Tests prove unset tenant context fails closed and cross-tenant reads/writes are rejected.
- [ ] Redis, NATS, the MQTT broker, WebSocket, object-storage and log access are tenant-scoped.

### Device security

- [ ] Every device has a unique identity and credential.
- [ ] MQTT anonymous access is disabled.
- [ ] Device ACL tests prove a device cannot read or write another device's topics.
- [ ] Certificate bootstrap, CSR issuance, renewal overlap, key rotation, revocation, active-session disconnect, and ownership-transfer flows are operational and tested.
- [ ] Device claim codes are single-use, expiring, hashed, and rate-limited.
- [ ] Device-side persistent telemetry spool and application-level ingest ACK are implemented for device classes requiring reliable telemetry.
- [ ] Device-side command ID deduplication/replay behavior is implemented or duplicate-actuation limitations are documented.

### Data and messaging

- [ ] Ingestion adapter delivery semantics distinguish MQTT PUBACK, JetStream durable ACK, application-level device ACK, and TimescaleDB commit.
- [ ] Shared subscriptions are not treated as a durable queue unless the selected broker's durable shared-session feature has been validated.
- [ ] Duplicate messages are safe at every consumer and database write.
- [ ] NATS stream retention, replication, storage and DLQ are configured.
- [ ] Backpressure and poison-message handling are tested.
- [ ] Telemetry schema compatibility is tested across firmware and backend releases.
- [ ] Retention and tenant export/deletion behavior are defined.

### Commands and OTA

- [ ] Command records and outbox records are written transactionally.
- [ ] Command receipt and execution acknowledgements are distinct.
- [ ] Non-idempotent command expiry/replay behavior is tested.
- [ ] Firmware signatures are verified by devices before installation.
- [ ] OTA canary, pause, abort, failure thresholds and rollback are tested.

### Operations

- [ ] The active deployment topology and recovery procedure meet the availability/RPO/RTO objectives approved for that environment; a single-node pilot is explicitly documented as such.
- [ ] Database PITR and full restore are demonstrated.
- [ ] NATS/MQTT broker recovery behavior is demonstrated.
- [ ] Pilot RPO/RTO targets are documented and measured with a timed restore; customer SLOs are approved separately.
- [ ] Grafana Alloy collects logs/telemetry; Prometheus stores operational metrics; Grafana Loki stores logs.
- [ ] Dashboards and alerts cover capacity, lag, errors, and tenant quotas.
- [ ] Runbooks exist for broker failure, DB failover, cert compromise, tenant suspension, queue backlog, and restore.
- [ ] Security review, dependency scanning, image scanning, and penetration test are completed.

---

## 26. Decisions to finalize before implementation

The following items require product, engineering, and commercial confirmation:

1. **Initial hosting profile:** Confirm the single-Contabo-VPS/single-node-k3s deployment profile and document its operational recovery characteristics. Keep deployment topology out of the domain model and application contracts.
2. **MQTT edge:** For the low-cost initial profile, use DNS-only native MQTT/TLS on 8883; confirm whether MQTT over WSS is needed. Revisit Spectrum only if the cost/benefit justifies a paid TCP proxy.
3. **(v2.2: decided)** Mosquitto 2.1 single node, 100% open source, with Apache BifroMQ as the scale/HA path; a licensed EMQX is a paid alternative only. *Original question:* **EMQX edition and license:** Which exact EMQX version/edition is selected, and which authentication, authorization, clustering, audit, and data-integration features are licensed?
4. **Event backbone:** Is NATS JetStream required from day one? If yes, will ThingsVU own the MQTT ingestion adapter and application-level ACK protocol? If not, should the initial telemetry path use a supported EMQX sink?
5. **Database model:** Which TimescaleDB distribution/version and hosting model will be supported? What are the telemetry raw/aggregate retention plans?
6. **Tenant identity:** Confirm tenant subdomains under `iotcloud.com` with server-side host lookup. Decide whether customer vanity domains are a first-release requirement or a later Cloudflare for SaaS capability.
7. **(v2.2: Standard tier decided; pooled + RLS)** **Tenant isolation tiers:** Which customer requirements trigger dedicated broker/database/deployment cells?
8. **Device PKI:** Will the first hardware generation support mTLS and secure key storage? Which provisioning process will be used for ESP32 and industrial gateways?
9. **Device protocol:** What MQTT library/firmware capabilities exist for MQTT 5, TLS, session expiry, application-level ACK, local buffering, and OTA signature verification?
10. **Service objectives:** What availability, telemetry freshness, command ACK latency, RPO, and RTO will be offered for each plan?
11. **Regulatory/data residency:** Which countries/regions, customer audit requirements, and data deletion obligations must be supported?
12. **Enterprise identity:** Are SAML/OIDC SSO and SCIM required in the first enterprise release?
13. **(v2.2) UI design specification:** visual design, tokens and component inventory for the React console, building on §15.5.
14. **(v2.2) HTTP device tiers:** which device classes may use tier B (HMAC) and the sunset date for tier C legacy tokens.
15. **(v2.2) Broker scale trigger:** the measured load or availability requirement that triggers moving from single-node Mosquitto to BifroMQ or a licensed cluster.

---

## 27. Summary of material changes from versions 1.0 and 2.0

| Original proposal | Revised direction |
|---|---|
| Single Contabo VPS treated as an architecture constraint | Keep one VPS/single-node k3s as an accepted low-cost deployment choice; preserve infrastructure-independent application contracts and scale process roles later |
| `*.iotcloud.com` routed directly to Cloudflare Pages | Use Cloudflare wildcard DNS/proxy to ThingsVU ingress; serve the same SPA bundle and resolve tenant hostnames in ThingsVU. No Worker is required for initial routing |
| `X-Tenant-Slug` compared with a JWT claim as tenant guard | Treat host/header as a selector only; resolve exact domain/tenant in the registry, map JWT `(iss, sub)` to an internal user, verify active membership and site/resource scopes, then create immutable TenantContext |
| Keycloak Organizations treated as tenant modeling strategy | Use Keycloak for identity/organization brokering; keep the ThingsVU tenant registry and authorization model authoritative |
| Site IDs embedded in JWT claims | Avoid unbounded scope lists; resolve fine-grained resource permissions server-side or through bounded cache |
| RLS described without role/transaction caveats | Require transaction-local tenant context, least-privilege DB roles, `FORCE RLS` where appropriate, and explicit limitation statement |
| EMQX assumed to bridge directly into NATS JetStream | Keep NATS with a ThingsVU MQTT ingestion adapter and device-side store-and-forward/application ACK; alternatively use a documented EMQX Kafka/TimescaleDB sink. Shared subscriptions are not treated as durable queues |
| Device mTLS described without lifecycle | Define manufacturing/bootstrap identity, CSR issuance, certificate renewal overlap, key rotation, broker revocation enforcement, quarantine, and audited ownership transfer |
| Fixed 1-day Timescale chunks and compression after 7 days | Select chunking/compression/retention from measured workload and query patterns |
| Command API directly publishes after DB update | Use transactional outbox, durable command states, expiry, correlation, and device execution ACK |
| Sub-200 ms command target | Measure the cloud and device portions separately; do not promise Internet-wide end-to-end latency |
| OTA uses checksum verification | Require signed manifests/artifacts and device-side signature verification; add rollback and staged rollout controls |
| Promtail in observability stack | Replace with Grafana Alloy |
| Device-count-based scale thresholds | Use message rate, payload size, connection churn, query load, retention, and load-test results |
| Backup plan mainly describes daily dumps | Define PITR/WAL archiving, independent copies, key recovery, provisional RPO/RTO targets, timed restore tests, and DR drills |
| Tenant isolation described mainly at API/database/topic level | Extend isolation to cache, NATS, WebSockets, object storage, exports, quotas, logs, and support access |
| Tenant resolution described conceptually | Add server-side tenant-domain registry, `iss` + `sub` user mapping, membership checks, NestJS guard contract, and transaction-scoped DB context example |
| Shared subscription used as adapter scaling mechanism without durability qualification | Document its load-balancing role, device persistent spool/retry requirement, JetStream durable ACK, and EMQX Kafka/direct-sink alternatives |
| Cloudflare positioned as tenant frontend router | Use Cloudflare Free DNS/HTTP edge capabilities while ThingsVU ingress and NestJS own host resolution and authorization |

---

## 28. Reference documentation

Vendor behavior, product limits, and licensing can change. Revalidate these pages against the exact versions and Cloudflare plans selected for implementation.

### Cloudflare

- [Cloudflare wildcard DNS records](https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/): wildcard DNS behavior and availability on all plans.
- [Cloudflare Universal SSL](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/enable-universal-ssl/): edge certificate coverage for the zone apex and first-level subdomains.
- [Cloudflare Pages known issues](https://developers.cloudflare.com/pages/platform/known-issues/): wildcard custom domains are not supported by Pages.
- [Cloudflare Free plan features](https://www.cloudflare.com/plans/) and [WAF feature availability](https://developers.cloudflare.com/waf/): DNS, SSL, DDoS, WAF, custom-rule and rate-limit plan details.
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/): Free plan request and CPU limits; Worker use is optional in the recommended design.
- [Cloudflare for SaaS plans](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/): custom hostname allowances, pricing, and plan-specific restrictions for future vanity-domain support.
- [Cloudflare Spectrum protocols per plan](https://developers.cloudflare.com/spectrum/protocols-per-plan/) and [Spectrum overview](https://developers.cloudflare.com/spectrum/): TCP application availability and Enterprise add-on requirements.
- [Cloudflare network ports](https://developers.cloudflare.com/fundamentals/reference/network-ports/): standard proxied HTTP/HTTPS ports.

### EMQX and messaging

- [EMQX Data Integration](https://docs.emqx.com/en/emqx/latest/develop/data-integration/data-bridges.html): supported data integration sources and sinks.
- [EMQX Webhook](https://docs.emqx.com/en/emqx/latest/develop/data-integration/webhook.html): HTTP event integration; delivery guarantees must be validated for the selected configuration.
- [EMQX Kafka Sink](https://docs.emqx.com/en/emqx/latest/develop/data-integration/data-bridge-kafka.html): built-in rule-engine integration to Kafka.
- [EMQX Shared Subscriptions](https://docs.emqx.com/en/cloud/latest/connect_to_deployments/shared_subscription.html): load-balancing semantics and notes on shared subscriptions/session behavior.
- [EMQX Durable Storage](https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html): durable sessions/storage capabilities and version considerations.
- [EMQX X.509 Certificate Authentication](https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/x509.html): mutual TLS and certificate identity mapping.
- [NATS JetStream in a Cluster](https://docs.nats.io/learn/topologies/jetstream-in-a-cluster): replicated stream and quorum design.

### Open-source MQTT brokers (v2.2)

- [Eclipse Mosquitto 2.1.0 release](https://mosquitto.org/blog/2026/01/version-2-1-0-released/) and [Mosquitto documentation](https://mosquitto.org/documentation/).
- [Apache BifroMQ](https://bifromq.apache.org/docs/get_started/intro/) (incubating).
- [EMQX licensing FAQ](https://www.emqx.com/en/content/license-faq): reason EMQX 5.9+ is not the default.
- [VerneMQ licences](https://vernemq.com/vernemq-licenses.html).

### Frontend (v2.2)

- [shadcn/ui: Base UI as default](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default).

### Identity and database

- [Keycloak Server Administration Guide](https://www.keycloak.org/docs/latest/server_admin/): Organizations, identity-provider brokering, and identity administration.
- [PostgreSQL Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html): RLS behavior, table-owner behavior, and `BYPASSRLS` caveats.
- [TimescaleDB documentation](https://docs.timescale.com/): hypertables, chunk sizing, compression/columnstore, continuous aggregates, and retention policies.

### Observability

- [Grafana Alloy documentation](https://grafana.com/docs/alloy/latest/): supported collector and telemetry pipeline.
- [Prometheus documentation](https://prometheus.io/docs/): scraping, metric labels, and operational metrics.
- [Grafana Loki documentation](https://grafana.com/docs/loki/latest/): log collection, labels, and structured metadata.
- [Promtail-to-Alloy migration](https://grafana.com/docs/alloy/latest/set-up/migrate/from-promtail/): migration guidance from Promtail.

### Deployment reference (kept separate from application architecture)

- [K3s High Availability with Embedded etcd](https://docs.k3s.io/installation/ha-embedded/): reference for a future multi-node deployment, if/when required.
- [Kubernetes Production Environment](https://kubernetes.io/docs/setup/production-environment/): general production deployment considerations.

---

**End of revised specification v2.2.**
