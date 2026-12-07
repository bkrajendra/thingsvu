# System context

Status: Accepted · Source: spec v2.2 §1, §3, §5 · Last reviewed: 2026-12-07

## Context diagram

```mermaid
flowchart LR
    U[Tenant users<br/>web console] -->|HTTPS, session cookie| TV
    M[Mobile app] -->|HTTPS, OAuth PKCE| TV
    I[Customer systems<br/>integrations] -->|REST API, webhooks| TV
    PA[Platform admin / support] -->|HTTPS, privileged path| TV
    D1[ThingsVU Node and<br/>MQTT devices] -->|MQTT/TLS 8883, mTLS| TV
    D2[HTTP-only devices] -->|HTTPS device.iotcloud.com| TV
    TV[ThingsVU Cloud]
    TV -->|OIDC| KC[Keycloak<br/>self-hosted]
    TV -->|DNS, TLS, WAF, CDN| CF[Cloudflare]
    TV -->|firmware, exports, backups| OS[Object storage<br/>R2 or S3-compatible]
    TV -->|email, push, SMS| NP[Notification providers]
    TV -->|signed webhooks| I
    KC -->|social / enterprise IdP| IDP[Google, customer IdPs]
```

## External actors and systems

| Actor / system | Interaction | Trust |
|---|---|---|
| Tenant users | Console via BFF; tenant chosen by hostname, authorised by membership | Authenticated, tenant-scoped |
| Mobile app | Shared `api.iotcloud.com` with `X-Tenant-Slug` selector | Authenticated, tenant-scoped |
| Integrations | API credentials scoped to resources; receive signed webhooks | Scoped machine identity |
| Devices (MQTT) | Native MQTT/TLS on DNS-only `mqtt.iotcloud.com` | Device credential, own topics only |
| Devices (HTTPS) | `device.iotcloud.com`, separate process role | Device credential, no tenant selector |
| Platform staff | Separate privileged path, JIT support access | Audited |
| Keycloak | Human identity provider, organizations, brokering | Trusted issuer, app DB authoritative for authz |
| Cloudflare | DNS, TLS edge, WAF, rate limiting for HTTP; DNS-only for MQTT and mTLS hosts | Edge only, never authorization |
| Object storage | Private buckets, signed URLs | Scoped credentials |
| Notification providers | Outbound only, retried via outbox | External |

## Hostnames

| Hostname | Purpose | Edge handling |
|---|---|---|
| `app.iotcloud.com` | Default console landing | Proxied |
| `*.iotcloud.com` | Tenant consoles (`acme.iotcloud.com`) | Proxied wildcard to ThingsVU ingress |
| `api.iotcloud.com` | Shared REST API for mobile and integrations | Proxied |
| `auth.iotcloud.com` | Keycloak | Proxied |
| `mqtt.iotcloud.com` | MQTT/TLS 8883 | DNS-only; TLS terminates at the broker |
| `mqtt-ws.iotcloud.com` | MQTT over WSS (only if a client needs it) | Proxied WebSocket |
| `device.iotcloud.com` | HTTPS device API | DNS-only for mTLS (tier A); may be proxied for HMAC tier B |
