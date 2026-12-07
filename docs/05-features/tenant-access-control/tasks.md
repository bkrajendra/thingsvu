# Tasks: Tenant access control

Plan: [plan.md](plan.md)

### T-1: Identity and membership tables
- Status: Todo · Depends on: tenancy-rls-migration T-2
- Files: `api/src/database/migrations/0005-identity.ts`, `api/src/database/models/**`
- Done when: migration runs; tenant-owned tables have RLS. Tests: TC-10

### T-2: Map login to internal user
- Status: Todo · Depends on: T-1
- Files: `api/src/auth/auth.service.ts`, `auth.controller.ts`, `session.types.ts`
- Do: upsert by `(iss, sub)`; session holds `userId`; stop reading `tenant_id` claim.
- Done when: auth e2e passes. Tests: TC-8

### T-3: Tenant selector
- Status: Todo · Depends on: T-1
- Files: `api/src/tenancy/tenant-selector.service.ts`, `api/src/config/env.validation.ts` (`TRUSTED_PROXY_CIDRS`, `PLATFORM_API_HOSTS`)
- Tests: TC-1, TC-2, TC-3

### T-4: Guard chain and memberships module
- Status: Todo · Depends on: T-2, T-3
- Files: `api/src/tenancy/tenant-context.guard.ts`, `api/src/memberships/**`, `api/src/common/roles.guard.ts`
- Tests: TC-4, TC-5, TC-6, TC-7

### T-5: Backfill and remove Keycloak tenant attribute
- Status: Todo · Depends on: T-4
- Files: `api/src/database/scripts/backfill-memberships.ts`, `api/src/keycloak/bootstrap-realm.ts`

### T-6: Public bootstrap and membership list endpoints
- Status: Todo · Depends on: T-4
- Files: `api/src/tenancy/bootstrap.controller.ts`, `api/src/memberships/me.controller.ts`
- Tests: TC-9

### T-7: Remove Phase 1.1 tenant resolution
- Status: Todo · Depends on: T-4, T-5
- Files: delete `tenant-resolution.middleware*.ts`, `tenant.guard*.ts`
- Done when: no reference to `extractSlug` or `claims['tenant_id']`.
