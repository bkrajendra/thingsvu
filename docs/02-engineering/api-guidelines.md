# API guidelines

Status: Accepted · Source: spec v2.2 §12.2, §16.3, §23 · Last reviewed: 2026-12-07 · Applies to: `api` (user/integration REST). Device HTTP API follows [http-device-api](../04-contracts/device-protocols/http-device-api.md)

## Basics

- Base path `/api/v1` (URI versioning). Breaking change = new major (`/api/v2`) with overlap period.
- OpenAPI 3.1 generated from controllers and DTOs (`@nestjs/swagger`), published at `/api/openapi.json`; the generated spec is committed under `docs/04-contracts/api/` on release.
- JSON only, `snake_case` fields, UTC ISO 8601 timestamps with `Z`.
- Plural nouns, nested only one level (`/devices/{id}/commands`). Actions that are not CRUD use a sub-resource noun (`/devices/{id}/credentials/rotate` is allowed for explicit workflows).
- Tenant is never in the path for tenant-scoped resources: it comes from the host or `X-Tenant-Slug` selector plus membership. Platform admin routes live under `/api/v1/platform/*`.
- Public, unauthenticated endpoints only under `/api/v1/public/*` (tenant bootstrap). They return non-sensitive metadata only.

## Status codes

| Code | Use |
|---|---|
| 200 | Read or synchronous update |
| 201 | Created (with `Location`) |
| 202 | Accepted for async processing (commands, exports, deletions) with status URL |
| 204 | Success, no body |
| 400 | Malformed request |
| 401 | Not authenticated |
| 403 | Authenticated, not allowed (or 404 where disclosure policy prefers non-enumeration) |
| 404 | Not found in this tenant |
| 409 | Conflict: version mismatch, idempotency key reused with different body, invalid lifecycle transition |
| 422 | Valid JSON, failed business validation |
| 429 | Quota or rate limit, with `Retry-After` |
| 503 | Dependency unavailable, with `Retry-After` |

## Error format

```json
{
  "error": {
    "code": "DEVICE_NOT_ACTIVE",
    "message": "Device is quarantined and cannot receive commands.",
    "details": [{ "field": "device_id", "issue": "state=quarantined" }],
    "correlation_id": "01J..."
  }
}
```

`code` is stable and documented per endpoint; `message` is human-readable and safe to show; never include stack traces, SQL or internal hostnames.

## Pagination, filtering, sorting

- Cursor pagination: `?limit=50&cursor=<opaque>`; response `{ "data": [...], "next_cursor": "..." | null }`. Max `limit` 200.
- Filters as query params with explicit names (`?site_id=&lifecycle_state=active`). Free-text `q` where useful.
- Sorting `?sort=-last_telemetry_at,name` against an allow-list per endpoint.
- Time-series endpoints take `from`, `to`, `interval` (`raw`, `1m`, `1h`, `1d`), `agg` (`avg`, `min`, `max`, `last`, `count`) and enforce point limits; results are always ordered and never silently truncated (return `next_cursor` or `truncated: true`).

## Idempotency

- Required on commands, claims, exports, credential rotation and any POST with side effects: `Idempotency-Key` header (UUID).
- Key scope: tenant + authenticated principal + operation. Stored with a canonical request hash for 24 h.
- Same key + same body: return the original response. Same key + different body: `409 IDEMPOTENCY_KEY_REUSED`.

## Concurrency

- Mutable resources expose `version`. Updates take `If-Match` or `expected_version`; mismatch returns 409.

## Security

- Cookie-authenticated state-changing requests require `X-CSRF-Token` matching the CSRF cookie.
- Bearer requests (mobile, integrations): validate issuer, audience, `azp`, expiry, not-before, signature; then the same membership chain.
- No CORS on tenant hosts (same-origin). `api.iotcloud.com` CORS allow-list for known origins only.
- Rate limits per principal and per tenant; responses include `RateLimit-*` headers.

## Async operations

202 responses return `{ "id": "...", "status": "accepted", "status_url": "/api/v1/commands/{id}" }`. Status reflects real milestones (for commands: accepted, queued, published, received, executing, succeeded, failed, rejected, expired, cancelled).
