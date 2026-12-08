# Troubleshooting

Last reviewed: 2026-12-08. Add an entry whenever an issue takes more than 30 minutes to diagnose.

## Dev environment (Phase 1.1)

### "OAuth state mismatch" on login
`APP_BASE_URL`/`WEB_BASE_URL` use plain `localhost`. Use `demo.localhost` for both and open the console on `http://demo.localhost:4200`.

### `*.localhost` does not resolve on Windows outside the browser
Browsers resolve `*.localhost` to 127.0.0.1; the OS resolver may not. Node scripts and `curl` fail with `ENOTFOUND`. Use `curl --resolve demo.localhost:3000:127.0.0.1 ...` or add `127.0.0.1 demo.localhost` to the hosts file. The Angular dev server binds to `localhost` and allows the host via `allowedHosts`.

### 404 on every tenant route
The request host has no row in `app.tenant_domains` (exact match, lowercase, no port). Seed or add the domain; for a shared API host, list it in `PLATFORM_API_HOSTS` and send `X-Tenant-Slug`. Domain lookups are cached in Redis for 60 s.

### 403 after login, or `/api/v1/me/memberships` is empty
The user has no active membership in the tenant of that host. Tenant access comes only from `app.tenant_memberships`, never from Keycloak attributes. Role or status changes apply within 60 s (membership cache).

### First login stops at "Update account information" in Keycloak
Keycloak's default user profile requires first and last name. Accounts created by the API set them from `displayName` or the email; older accounts ask once.

### Platform admin endpoints return 403
Grant the Keycloak realm role `platform_admin` (created by `keycloak:bootstrap`). Only realm roles starting with `platform_` reach the session; the BFF reads the ID token, which `keycloak:bootstrap` configures to carry realm roles.

### "ERR_PNPM_BROKEN_LOCKFILE ... found more" on install
The lockfile is written by pnpm 11 (two YAML documents). Install pnpm 11: `npm i -g pnpm@11`.

### A query returns no rows, or an update silently changes nothing
The query ran outside `TenantDb.run` / `withTenantTransaction`, or without `{ transaction }`. With no tenant set, RLS returns nothing and blocks writes by design. Also check that a model loaded inside one transaction is not saved after it closed.

### "new row violates row-level security policy" or "violates check option for view telemetry"
The row's `tenant_id` differs from the transaction's tenant. Take `tenantId` from the callback argument, never from the request.

### Many test timeouts that pass on rerun
Too many parallel Jest workers for the local Postgres. Run `npx jest --runInBand` from `api/`.

## Production (target)

### Devices stop sending ACKed telemetry
1. JetStream storage near limit? Adapters return 503 / withhold ACK by design. Check consumer lag and the telemetry worker.
2. Broker up? Check connections panel and Mosquitto logs.
3. Auth failures rising? Check `broker-sync` last reconcile and credential state.

### A revoked device is still connected
Check `broker-sync` logs for the lifecycle event and the Dynamic Security client state; force a full reconcile.

### RLS query returns zero rows unexpectedly
The query ran outside `withTenantTransaction` or without `{ transaction }`. This fails closed by design; fix the call site.
