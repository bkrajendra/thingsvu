# Database contract

Status: Accepted (target) · Source: spec v2.2 §8 · Last reviewed: 2026-12-07

Schema `app`. Migrations in `packages/database/migrations` are authoritative; this file lists tables and their isolation class.

## Platform-level (no RLS; access only via dedicated modules and DB roles)

`tenants`, `tenant_domains`, `plans`, `users`, `user_identities`, `device_credentials` (credential registry), `claim_codes`, `platform_admins`, `support_access_grants`.

## Tenant-owned (RLS + FORCE, policy template below)

`tenant_memberships`, `membership_role_assignments`, `resource_memberships`, `invitations`, `sites`, `zones`, `device_models`, `devices`, `gateway_children`, `device_shadows`, `commands`, `command_outbox`, `idempotency_keys`, `telemetry` (hypertable), `telemetry_latest`, `telemetry_ingest_dedupe`, `processed_events`, `rules`, `alerts`, `notification_outbox`, `webhook_endpoints`, `webhook_deliveries`, `firmware_releases`, `ota_campaigns`, `ota_device_status`, `api_credentials`, `usage_hourly`, `audit_events`, `exports`.

`devices` also has a platform-visible projection used by the credential registry join (`device_id → tenant_id, lifecycle_state, ownership_epoch`) exposed through a `SECURITY DEFINER` function owned by the migrator role with a fixed `search_path`.

## RLS policy template

See [rls-policy-template.sql](rls-policy-template.sql). CI check: every table in `app` with a `tenant_id` column must have RLS enabled, forced, and a policy with both `USING` and `WITH CHECK`.
