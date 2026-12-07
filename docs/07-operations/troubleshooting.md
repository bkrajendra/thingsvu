# Troubleshooting

Last reviewed: 2026-12-07. Add an entry whenever an issue takes more than 30 minutes to diagnose.

## Dev environment (Phase 1.1)

### "OAuth state mismatch" on login
`APP_BASE_URL`/`WEB_BASE_URL` use plain `localhost`. Use `demo.localhost` for both and open the console on `http://demo.localhost:4200`.

### `*.localhost` does not resolve on Windows outside the browser
Browsers resolve `*.localhost` to 127.0.0.1; the OS resolver may not. Node scripts and `curl` fail with `ENOTFOUND`. Use `curl --resolve demo.localhost:3000:127.0.0.1 ...` or add `127.0.0.1 demo.localhost` to the hosts file. The Angular dev server binds to `localhost` and allows the host via `allowedHosts`.

### Logged-in user has empty `tenantId` or `roles` in `/api/v1/auth/me`
Two Keycloak behaviours, both handled by `keycloak:bootstrap`:
1. User Profile drops undeclared attributes silently (`PUT` returns 204 but `tenant_id` is discarded).
2. The built-in roles mapper puts `realm_access.roles` only in the access token; the BFF reads the ID token.
Re-run `keycloak:bootstrap` after manual edits in the admin console. This whole path goes away with tenant-access-control.

### Tests fail with duplicate key on an unknown slug
An interrupted test run left rows or schemas behind. Check `SELECT slug, schema_name FROM control.tenants;` and drop leftovers. Goes away with tenancy-rls-migration.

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
