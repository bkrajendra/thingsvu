# Design: Tenant access control

Status: Accepted · Spec: [spec.md](spec.md) · Last reviewed: 2026-12-07

## Components affected
| Component / file | Change |
|---|---|
| `api/src/tenancy/tenant-resolution.middleware.ts` | Replaced by `TenantSelectorService` (host canonicalisation + `tenant_domains` / slug lookup) |
| `api/src/tenancy/tenant.guard.ts` | Replaced by `TenantContextGuard` (spec v2.2 §6.4 contract) |
| `api/src/auth/auth.service.ts` | On callback: upsert `users` + `user_identities` from `(iss, sub)`; session stores `userId`, not `tenantId` |
| `api/src/auth/session.types.ts` | `SessionUser { userId, iss, sub, email }` |
| `api/src/memberships/` (new module) | Membership lookup, role resolution, cache, admin endpoints |
| `api/src/keycloak/bootstrap-realm.ts` | Remove `tenant_id` attribute mapper |
| `api/src/common/roles.guard.ts` | Reads roles from `TenantContext`, not realm roles |

## Data model
Platform (no RLS, module-restricted): `users`, `user_identities`, `tenant_domains`.
Tenant-owned (RLS): `tenant_memberships (tenant_id, id, user_id, status, membership_version)`, `membership_role_assignments (tenant_id, membership_id, role)`, `resource_memberships`.
Roles enum per [personas-and-roles](../../00-product/personas-and-roles.md).

## Guard chain
```mermaid
sequenceDiagram
  participant B as Browser
  participant G as Guards
  participant R as Redis
  participant PG as PostgreSQL
  B->>G: request + session cookie
  G->>G: SessionAuthGuard (userId from session)
  G->>PG: tenant_domains exact match (or slug on api host)
  G->>G: tenant.status = active else 404
  G->>R: membership cache (userId, tenantId, version)
  alt miss
    G->>PG: withTenantTransaction: membership + roles
    G->>R: set TTL 60 s
  end
  G->>G: freeze TenantContext {tenantId, userId, membershipId, roles, version}
```

## Cache invalidation
Membership or role change increments `membership_version` and deletes `membership:{tenantId}:{userId}` in the same request after commit. Tenant suspension deletes `tenant:*` entries for that tenant.

## Failure modes
| Failure | Behaviour |
|---|---|
| Redis down | Fall through to PostgreSQL; log warning |
| Keycloak down | Existing sessions keep working until token refresh is needed; login fails with 503 |
| Domain row missing | 404, no hint whether the tenant exists |

## Security
Non-enumerating 404 for unknown tenants. CSRF middleware stays. Session regenerated on login (already done). Audit membership changes with actor and reason.
