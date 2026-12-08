# Tasks: Tenant access control

Plan: [plan.md](plan.md)

### T-1: Identity and membership tables
- Status: Done · Depends on: tenancy-rls-migration T-2
- Files: `api/src/database/migrations/0004-identity.ts`, `api/src/database/models/**`
- Done when: migration runs; tenant-owned tables have RLS. Tests: TC-10

### T-2: Map login to internal user
- Status: Done · Depends on: T-1
- Files: `api/src/auth/auth.service.ts`, `auth.controller.ts`, `session.types.ts`
- Do: upsert by `(iss, sub)`; session holds `userId`; stop reading `tenant_id` claim.
- Done when: auth e2e passes. Tests: TC-8

### T-3: Tenant selector
- Status: Done · Depends on: T-1
- Files: `api/src/tenancy/tenant-selector.service.ts`, `api/src/config/env.validation.ts` (`TRUSTED_PROXIES`, `PLATFORM_API_HOSTS`, `TENANT_BASE_DOMAIN`)
- Tests: TC-1, TC-2, TC-3

### T-4: Guard chain and memberships module
- Status: Done · Depends on: T-2, T-3
- Files: `api/src/tenancy/tenant-context.middleware.ts`, `tenant-member.guard.ts`, `api/src/memberships/**`, `api/src/common/roles.guard.ts`
- Tests: TC-4, TC-5, TC-6, TC-7

### T-5: Backfill and remove Keycloak tenant attribute
- Status: Done · Depends on: T-4
- Files: backfill inside migration `0004-identity.ts`, `api/src/keycloak/bootstrap-realm.ts`

### T-6: Public bootstrap and membership list endpoints
- Status: Done · Depends on: T-4
- Files: `api/src/tenancy/bootstrap.controller.ts`, `api/src/memberships/me.controller.ts`
- Tests: TC-9

### T-7: Remove Phase 1.1 tenant resolution
- Status: Done · Depends on: T-4, T-5
- Files: delete `tenant-resolution.middleware*.ts`, `tenant.guard*.ts`
- Done when: no reference to `extractSlug` or `claims['tenant_id']`.

## Notes (2026-12-08)
- Verified with a real Keycloak login on `demo.localhost`: `/auth/me` has `userId` and no tenant, `/me/memberships` lists demo, `/devices` 200, unknown host 404.
- Keycloak accounts created by the API now get first and last name, so the first login does not stop at the profile prompt.
- Not done here: audit events for membership changes (needs the audit writer from the backlog).
