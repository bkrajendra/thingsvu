# ADR-007: Human identity with Keycloak, a BFF and app-owned membership

## Status
Accepted (2026-12-07).

## Context
Phase 1.1 trusted a `tenant_id` claim in the Keycloak token and picked the tenant from the first DNS label. That ties authorization to token contents and hostnames, makes multi-tenant users awkward and makes revocation slow.

## Decision
- One Keycloak realm for the SaaS; Keycloak Organizations for org identity and SSO brokering where useful. Separate realms only when a customer contract requires it.
- Browser: Authorization Code + PKCE through a BFF. Tokens stay server-side; the browser holds only a `Secure`, `HttpOnly`, `SameSite` session cookie; CSRF on state-changing requests.
- Product authorization comes from ThingsVU tables: `tenant_domains` (host or `X-Tenant-Slug` selects a candidate tenant), `users` keyed by `(iss, sub)`, `tenant_memberships` with role and optional site scope. Result is a `TenantContext` that sets the RLS tenant.
- Tokens are validated for issuer, audience, expiry, `azp`; no unbounded permission lists in tokens.
- RBAC plus resource scope (site, zone, device). Platform support access is time-bound and audited.

## Alternatives considered
- Tenant claim in token as source of truth: stale on membership change, one token per tenant.
- Realm per tenant: heavy operations, needed only for strict identity isolation.
- Pure SPA with tokens in memory: acceptable fallback, weaker against XSS than BFF.

## Consequences
- Membership changes take effect on the next request without token refresh.
- The BFF is on the critical path for every console call and must scale horizontally (session store in Redis/Valkey).
- Mobile uses PKCE with system browser and secure storage; same membership model.

## References
- docs/03-domain/user-and-access-management.md, docs/01-architecture/security-architecture.md
- Spec v2.2 §6.4, §7
