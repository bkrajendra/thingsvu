# Domain model

Status: Accepted · Source: spec v2.2 §6, §11, §12 · Last reviewed: 2026-12-07

## Bounded contexts

```mermaid
flowchart LR
    TEN[Tenancy<br/>tenants, domains, plans]
    IAM[Identity and access<br/>users, identities, memberships, roles, scopes]
    SITE[Sites<br/>sites, zones]
    DEV[Devices<br/>registry, models, lifecycle, gateways]
    CRED[Device credentials<br/>credentials, claim codes, PKI]
    TEL[Telemetry<br/>events, metrics, aggregates]
    STATE[Device state and commands<br/>shadows, commands, outbox]
    RUL[Rules and alerts]
    NOT[Notifications and webhooks]
    FW[Firmware and OTA]
    USE[Usage and quotas]
    AUD[Audit]
    TEN --> IAM
    TEN --> SITE --> DEV
    DEV --> CRED
    DEV --> TEL
    DEV --> STATE
    TEL --> RUL --> NOT
    DEV --> FW
    TEL --> USE
    IAM -.-> AUD
    CRED -.-> AUD
    STATE -.-> AUD
    FW -.-> AUD
```

## Aggregates and invariants

| Aggregate | Root | Key invariants |
|---|---|---|
| Tenant | `tenants` | Immutable `id`; slug unique; status `pending → active ⇄ suspended → deleted`; suspended tenant gets no API, device or broker access |
| Tenant domain | `tenant_domains` | Normalised domain unique; only `verified` + `active` domains resolve |
| User | `users` | Identified by `(iss, sub)` via `user_identities`; email is an attribute |
| Membership | `tenant_memberships` | One per (tenant, user); `version` increments on any role/scope/status change |
| Site | `sites` | Belongs to one tenant; zones belong to one site in the same tenant |
| Device | `devices` | Immutable `id`; one tenant at a time; `ownership_epoch` increments on transfer; lifecycle transitions only along the allowed graph |
| Device credential | `device_credentials` | Belongs to one device; states `pending → active → renewing → active`, `→ revoked`, `→ expired`; at most one active credential per tier except during a bounded rotation overlap |
| Claim code | `claim_codes` | Hash only; single use; expiry; attempt limit |
| Device shadow | `device_shadows` | Separate `desired` and `reported` documents, each with version; stale writes rejected |
| Command | `commands` | Immutable `command_id`; expiry required (server max per type); lifecycle forward-only |
| Telemetry event | hypertable rows | Unique `(tenant_id, event_id)`; carries `ownership_epoch` |
| Rule / Alert | `rules`, `alerts` | Rule versioned; alert dedupe key per rule + scope |
| Firmware release / campaign | `firmware_releases`, `ota_campaigns` | Release immutable once approved; campaign state machine |

## Cross-context rules

- Contexts reference each other by id only and through service interfaces.
- Tenant ownership is checked at every context boundary, including background jobs.
- Lifecycle events (`iot.lifecycle.v1.*`) announce device, credential and tenant status changes; caches and broker-sync react to them.
