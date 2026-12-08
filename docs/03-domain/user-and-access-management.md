# User and access management

Status: Accepted · Source: spec v2.2 §6.4, §7, ADR-007 · Last reviewed: 2026-12-07

## Records

| Table | Fields | Notes |
|---|---|---|
| `users` | `id`, `status`, `display_name`, `email` (attribute only) | Platform-level |
| `user_identities` | `user_id`, `issuer`, `subject`, `provider` | Unique `(issuer, subject)` |
| `tenant_memberships` | `tenant_id`, `user_id`, `status` (`invited`, `active`, `suspended`, `removed`), `version` | Tenant-owned (RLS) |
| `membership_role_assignments` | `tenant_id`, `user_id`, `role` | Tenant-level roles |
| `resource_memberships` | `tenant_id`, `user_id`, `resource_type`, `resource_id`, `role` | Site/zone/gateway/device scope |
| `invitations` | `tenant_id`, `email`, `role`, token hash, expiry | Single use |

## Rules

1. Keycloak authenticates; ThingsVU tables authorise. Keycloak user attributes and group membership are never used for tenant authorization (the Phase 1.1 `tenant_id` attribute is removed).
2. A user may belong to several tenants. Tenant is chosen by host or selector, then membership is verified.
3. Membership check per request; cache at most 60 s or by `membership_version`. Role removal, suspension and tenant suspension take effect within that bound. Sensitive operations (credential issue, command to safety-relevant capabilities, role changes) use a live lookup.
4. Deny and suspend states are applied before grants.
5. Account linking across identity providers is an explicit, audited workflow; never automatic by email.
6. Platform support access: request with reason, approval, time limit, audit; no standing access.

## Permission matrix (initial)

| Action | Owner | Admin | Site Admin | Operator | Viewer | Integrator |
|---|---|---|---|---|---|---|
| Manage plan, SSO, delete tenant | ✓ | | | | | |
| Manage users and roles | ✓ | ✓ (not owners) | site users only | | | |
| Manage sites | ✓ | ✓ | own sites | | | |
| Claim, edit, retire devices | ✓ | ✓ | own sites | | | grant |
| Rotate/revoke credentials, quarantine | ✓ | ✓ | own sites | | | |
| Issue commands / change desired state | ✓ | ✓ | own sites | allowed capabilities in scope | | grant |
| Manage rules | ✓ | ✓ | own sites | | | |
| Acknowledge alerts | ✓ | ✓ | ✓ | ✓ | | |
| View telemetry, dashboards | ✓ | ✓ | scope | scope | scope | grant |
| Firmware releases and campaigns | ✓ | ✓ | | | | |
| Webhooks, API credentials | ✓ | ✓ | | | | |
| View audit log | ✓ | ✓ | | | | |

"grant" = only resources and operations explicitly granted to the integration credential. Policies live in `packages/authorization` and are unit-tested per cell of this table.

## Sessions

Web: BFF session with server-side tokens, idle timeout and absolute lifetime, refresh near expiry, Keycloak end-session on logout, back-channel logout support. Mobile: PKCE, refresh rotation, device logout and revocation.
