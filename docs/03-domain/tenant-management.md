# Tenant management

Status: Accepted · Source: spec v2.2 §5.2, §6.1, §6.2, §6.5, §21 · Last reviewed: 2026-12-07

## Tenant record

`id` (immutable UUID), `slug` (mutable only via rename workflow), `display_name`, `status` (`pending`, `active`, `suspended`, `deleted`), `plan_id`, `region_id`, branding (logo, primary colour), `created_at`, `updated_at`.

## Isolation tier

Standard tier only for the first release: pooled PostgreSQL + RLS, shared broker and NATS with tenant-scoped identities, ACLs and subjects (ADR-002). Enhanced and regulated tiers (dedicated DB, broker, or cell) are introduced per contract and must reuse the same `withTenantTransaction` contract.

## Domains and tenant resolution

- `tenant_domains (domain, tenant_id, status, verified_at, is_primary)`; domain normalised (lowercase, no port, no trailing dot), unique.
- Console host `acme.iotcloud.com` resolves by exact match. No first-label parsing, no substring match.
- Shared API host uses `X-Tenant-Slug` as selector.
- Unknown, unverified, suspended or deleted domains are rejected.
- Public bootstrap `GET /api/v1/public/tenant-bootstrap` returns display name, logo, theme and enabled login methods only.
- Customer vanity domains are a later capability (Cloudflare for SaaS), not in the first release.

## Lifecycle workflows

| Workflow | Rules |
|---|---|
| Create | Platform admin; creates tenant (`pending`), primary domain, owner invitation; `active` after owner accepts. Idempotent by request key |
| Rename slug | New domain added and verified before old one is retired; old host redirects for a grace period |
| Suspend | Blocks API, console, device connections (broker-sync disables clients), commands and OTA; data retained |
| Reactivate | Reverses suspend; devices reconnect |
| Delete | Asynchronous job: export offer, then delete telemetry, objects, firmware, credentials, memberships; audit and legal-hold respected; idempotent and resumable |
| Transfer ownership | Change of tenant owner; audited |
| Region assignment | Recorded now; migration between regions is a later capability |

## Plans, quotas and usage

Plans define limits listed in [product-requirements](../00-product/product-requirements.md#quotas-defined-per-plan). Usage counters (messages, bytes, devices, storage, API calls) are recorded per tenant per hour by the usage module. Soft-warning thresholds notify tenant owners before hard throttling.
