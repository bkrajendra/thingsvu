# Security architecture

Status: Accepted · Source: spec v2.2 §6.4, §7, §8.3, §9, §14.3, §18.4, §20 · Last reviewed: 2026-12-07

## Trust boundaries

```mermaid
flowchart LR
    subgraph Untrusted
        B[Browser]
        M[Mobile]
        D[Device]
        X[Integration client]
    end
    subgraph Edge
        CF[Cloudflare: TLS, WAF]
        IG[Ingress: overwrites forwarded headers]
    end
    subgraph Trusted[Cluster]
        API[api]
        AD[ingestion adapters]
        W[workers]
        BR[broker]
    end
    subgraph Data
        PG[(PostgreSQL RLS)]
        N[(NATS)]
    end
    B --> CF --> IG --> API
    M --> CF
    X --> CF
    D -->|mTLS, DNS-only| BR
    D -->|mTLS or HMAC| IG --> AD
    BR --> AD --> N --> W --> PG
    API --> PG
```

## Human request chain (users)

```text
Host or X-Tenant-Slug (selector only)
 -> exact tenant_domains / tenants lookup, tenant active
 -> BFF session or Bearer JWT validated (issuer, audience, azp, exp, nbf, signature via JWKS)
 -> (iss, sub) -> users (active)
 -> tenant_memberships active (queried inside a tenant-scoped transaction)
 -> roles + resource scopes
 -> frozen TenantContext on the request
 -> every unit of work: withTenantTransaction(tenantId)
 -> resource-level check (resource belongs to tenant and is in scope)
```

- Forwarded headers trusted only from the ingress address; ingress overwrites them.
- Never accept `tenant_id` from a body, query or claim as authority. Email is never an identity key.
- Membership/permission cache: max 60 s or keyed by `membership_version`; sensitive operations do a live lookup.

## Device request chain

```text
Credential (cert fingerprint | HMAC key id | token keyed-hash)
 -> device_credentials (active, in validity)
 -> devices (lifecycle active) -> tenants (active)
 -> frozen DeviceContext {tenantId, deviceId, credentialId, ownershipEpoch}
 -> topic/path identifiers must match DeviceContext, payload tenant ignored
 -> quota check -> withTenantTransaction(tenantId)
```

No tenant selector exists for devices. Same chain for MQTT connect/ACL, HTTP ingestion, command polling, OTA authorisation and certificate renewal. Gateways may act for children only through an active `gateway_children` relation in the same tenant.

## Authentication summary

| Principal | Mechanism |
|---|---|
| Web user | OIDC Authorization Code + PKCE via BFF; tokens stored server-side (encrypted in Valkey); `HttpOnly`, `Secure`, `SameSite=Lax` session cookie; CSRF double-submit on state-changing routes; absolute and idle session limits; refresh and end-session handled by BFF |
| Mobile | Authorization Code + PKCE in system browser; refresh token in Keychain/Keystore; rotation and revocation |
| Integration | Scoped API credentials, rotatable, audited |
| Device tier A | X.509 client certificate from ThingsVU device CA (mTLS); ThingsVU Node key protected by ESP32-S3 DS peripheral + Secure Boot + Flash Encryption (ADR-009) |
| Device tier B | Per-request HMAC-SHA-256 with timestamp + nonce, ±5 min window, nonce replay cache |
| Device tier C | Legacy static token, keyed hash at rest, mandatory expiry, migration only |
| Workloads | Distinct service identity per role; scoped DB role, NATS user, broker identity, object-storage key |

## Isolation controls by boundary

| Boundary | Control |
|---|---|
| API | Guard chain + resource checks |
| PostgreSQL | RLS `FORCE`, fail-closed `NULLIF`, non-owner runtime roles |
| Broker | Per-tenant Dynamic Security roles, per-device clients, anonymous off, identifiers validated (no `+`, `#`, `/`) |
| NATS | Tenant in subject; only trusted services have credentials; no public port |
| Cache | Tenant-prefixed keys |
| Object storage | Private buckets, opaque tenant prefixes, short-lived signed URLs |
| WebSocket | Rooms assigned server-side from verified authz |
| Logs | Tenant/device as fields, access by operational role |
| Support | JIT, approved, reason-coded, expiring, audited |

## Threat to control map

| Threat | Control |
|---|---|
| Cross-tenant API access | Membership + resource checks + RLS + negative tests |
| Cross-tenant MQTT | Per-device identity, broker ACL, identifier validation |
| Stolen device credential | Expiry/rotation, revocation with live disconnect, quarantine |
| Token theft | BFF cookies, PKCE, short access tokens, refresh rotation |
| SQL injection | Parameterised queries only, least-privilege roles, RLS |
| Noisy neighbour | Quotas at broker/ingress/adapter/API/workers |
| Command replay | `command_id`, expiry, device dedupe, state version |
| Firmware tampering | Signed manifests, device verification, Secure Boot |
| Compromised service | Separate identities, network policies, secret rotation |
| Webhook SSRF | Private range blocking, connect-time DNS check, timeouts |
| Backup compromise | Separate account, encryption, immutable copies |
| Operator misuse | JIT access, approvals, audit |

## Audit

Append-only `audit_events` written in the same transaction as the action: tenant lifecycle and domains, membership and role changes, SSO changes, support access, device claim/transfer/quarantine/credential issue/revoke/retire, command issuance, rule changes and alert acknowledgements, firmware sign/approve/campaign actions, API credential lifecycle, exports and retention changes. Tenant admins cannot modify audit rows.

## Secrets

No secrets in git (`.gitignore` + secret scanning in CI). Kubernetes Secrets now, external secret manager later. Private CA root offline; issuing intermediates per environment. Firmware signing keys in KMS or an offline signing service.
