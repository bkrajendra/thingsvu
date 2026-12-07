# Feature: Tenant access control

Status: Ready (starts after tenancy-rls-migration T-5) · Phase: 0 · Source: spec v2.2 §6.4, §7 · Last reviewed: 2026-12-07

## Problem
Phase 1.1 takes the tenant from the first DNS label (`TenantResolutionMiddleware.extractSlug`) and trusts a `tenant_id` claim copied from a Keycloak user attribute (`AuthService`, `TenantGuard`). Membership changes need a Keycloak attribute edit and re-login, a user cannot belong to two tenants, and the host is used without an exact registry match. See [ADR-007](../../06-decisions/ADR-007-identity-keycloak-bff-membership.md).

## Goals
- Exact host lookup through `tenant_domains`; `X-Tenant-Slug` on the shared API host.
- Internal users keyed by verified `(iss, sub)`, not email.
- App-owned memberships and roles are the only source of product authorization.
- Immutable `TenantContext` set by one guard chain, feeding RLS.

## Non-goals
- SSO brokering, SCIM, vanity domains (Phase 3).
- Site/zone/device resource scopes beyond the data model; enforcement arrives with the modules that own those resources.
- Platform support access workflow (Phase 2).

## Requirements
| ID | Requirement |
|---|---|
| TAC-R1 | Tables: `users`, `user_identities (issuer, subject)` unique, `tenant_domains (domain)` unique normalised, `tenant_memberships`, `membership_role_assignments`, `resource_memberships` (schema only). Memberships and assignments are tenant-owned with RLS |
| TAC-R2 | Host canonicalisation: lowercase, strip port, reject malformed; trust `X-Forwarded-Host` only from the configured ingress peer |
| TAC-R3 | Guard order: session authentication → tenant selector → tenant status → membership (inside tenant transaction) → effective roles → frozen `TenantContext` |
| TAC-R4 | Unknown or inactive tenant → 404; no membership → 403; suspended membership → 403 |
| TAC-R5 | Membership cache (Redis) TTL ≤ 60 s keyed with `membership_version`; role removal or suspension invalidates it |
| TAC-R6 | `GET /api/v1/public/tenant-bootstrap` returns only public metadata (name, logo, colours, login methods) |
| TAC-R7 | `GET /api/v1/me/memberships` lists the user's active tenants for the tenant picker |
| TAC-R8 | Keycloak `tenant_id` attribute and protocol mapper removed after backfill |
| TAC-R9 | Audit entries for membership and role changes |

## Acceptance criteria
- [ ] AC1: `acme.iotcloud.com` resolves only if `tenant_domains` has an exact active row; `evil.acme.iotcloud.com` and `acme.iotcloud.com.evil.net` return 404.
- [ ] AC2: A user with a valid session but no membership in the resolved tenant gets 403 on every protected route.
- [ ] AC3: Suspending a membership takes effect within 60 s without logout.
- [ ] AC4: One user with memberships in two tenants can use both hosts with one Keycloak account.
- [ ] AC5: Request body or query `tenant_id` never changes `TenantContext`.
- [ ] AC6: A spoofed `X-Forwarded-Host` from a non-ingress peer is ignored.
- [ ] AC7: The bootstrap endpoint never returns internal ids, users or IdP secrets.
- [ ] AC8: No code reads `claims['tenant_id']`.

## Constraints
ADR-002, ADR-007; [API guidelines](../../02-engineering/api-guidelines.md); [security guidelines](../../02-engineering/security-guidelines.md).
