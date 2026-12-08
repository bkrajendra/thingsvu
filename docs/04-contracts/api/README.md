# REST API surface v1

Status: Accepted (initial proposal) · Source: spec v2.2 §23 · Last reviewed: 2026-12-07

Base `/api/v1`. Conventions in [api-guidelines](../../02-engineering/api-guidelines.md). The generated `openapi.json` is committed here on each release and is authoritative for request/response shapes.

| Area | Endpoints |
|---|---|
| Public bootstrap | `GET /public/tenant-bootstrap` (host-based); `GET /public/tenants/{slug}/bootstrap` (mobile) |
| Auth (BFF) | `GET /auth/login`, `GET /auth/callback`, `POST /auth/logout`, `GET /auth/me` |
| Tenant | `GET /tenants/current`, `PATCH /tenants/current` |
| Membership | `GET /users/me/tenants`, `GET/POST /invitations`, `GET/PATCH /members/{userId}` |
| Sites | `GET/POST /sites`, `GET/PATCH/DELETE /sites/{siteId}`, `GET/POST /sites/{siteId}/zones` |
| Device models | `GET/POST /device-models`, `GET/PATCH /device-models/{id}` |
| Devices | `GET/POST /devices`, `GET/PATCH /devices/{deviceId}`, `POST /devices/{deviceId}/lifecycle` (suspend, quarantine, retire) |
| Provisioning | `POST /devices/claim`, `GET /devices/{deviceId}/credentials`, `POST /devices/{deviceId}/credentials/rotate`, `POST /devices/{deviceId}/credentials/{credentialId}/revoke` |
| State | `GET /devices/{deviceId}/state`, `PATCH /devices/{deviceId}/desired-state` |
| Commands | `POST /devices/{deviceId}/commands`, `GET /devices/{deviceId}/commands`, `GET /commands/{commandId}`, `POST /commands/{commandId}/cancel` |
| Telemetry | `GET /devices/{deviceId}/telemetry/latest`, `GET /devices/{deviceId}/telemetry`, `POST /exports`, `GET /exports/{id}` |
| Rules and alerts | `GET/POST /rules`, `GET/PATCH /rules/{id}`, `GET /alerts`, `POST /alerts/{id}/acknowledge` |
| Firmware and OTA | `POST /firmware/releases`, `GET /firmware/releases`, `POST /ota/campaigns`, `GET /ota/campaigns/{id}`, `POST /ota/campaigns/{id}/{pause,resume,abort}` |
| Integrations | `GET/POST /webhooks`, `GET /webhooks/{id}/deliveries`, `POST /webhooks/{id}/deliveries/{deliveryId}/replay`, `GET/POST /api-credentials` |
| Usage | `GET /usage` |
| Audit | `GET /audit-events` |
| Platform | `/platform/tenants`, `/platform/tenants/{id}/{suspend,reactivate}`, `/platform/support-access` |

Device-facing HTTP endpoints are not part of this API; see [http-device-api](../device-protocols/http-device-api.md).
