# Plan: Tenant access control

Status: Approved · Design: [design.md](design.md) · Last reviewed: 2026-12-07

| # | Step | Depends on | Verification |
|---|---|---|---|
| 1 | Migrations for identity, domain and membership tables with RLS | tenancy-rls-migration T-2 | Policy check passes |
| 2 | `users`/`user_identities` upsert on login; session stores `userId` | 1 | Auth e2e |
| 3 | `TenantSelectorService` with host canonicalisation and trusted-proxy config | 1 | TC-1 to TC-3 |
| 4 | `TenantContextGuard` + memberships module + cache | 2, 3 | TC-4 to TC-7 |
| 5 | Backfill memberships from `user_profiles` and Keycloak attribute; remove mapper | 4 | TC-8 |
| 6 | Bootstrap and `me/memberships` endpoints | 3, 4 | TC-9 |
| 7 | Delete old middleware and guard | 4, 5 | grep clean |

Rollback: steps 1 to 4 are additive. Step 5 removes the mapper; keep the realm export from before the change.
