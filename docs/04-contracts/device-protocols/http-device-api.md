# HTTPS device API v1

Status: Accepted · Source: spec v2.2 §10.6, ADR-006 · Last reviewed: 2026-12-07

Host `device.iotcloud.com`, served by `http-ingestion-adapter`. No cookies, no CORS, no user tokens. Paths contain no tenant or device id; the device is identified by its credential.

## Endpoints

| Method and path | Body / response | Schema |
|---|---|---|
| `POST /v1/telemetry` | One event or `{ "events": [...] }` (max 100) → 202 ingest ACK | telemetry-event.v1, ingest-ack.v1 |
| `POST /v1/events` | Device events → 202 | device-event.v1 |
| `PUT /v1/state/reported` | Reported state with `state_version` → 200 / 409 | reported-state.v1 |
| `GET /v1/state/desired` | `If-None-Match` → 200 / 304 | desired-state.v1 |
| `GET /v1/commands?wait=25` | Long-poll; 200 with commands or 204 | command.v1 |
| `POST /v1/commands/{command_id}/ack` | Receipt or result → 202 | command-ack.v1 |
| `GET /v1/ota/manifest` | Current manifest or 204 | manifest |

## Authentication

| Tier | Headers |
|---|---|
| A (mTLS) | None extra. Ingress verifies cert on DNS-only host and forwards `X-Client-Cert-Fingerprint` (overwritten by ingress on every request; adapter trusts it only from the ingress peer) |
| B (HMAC) | `Authorization: TVU-HMAC-SHA256 key_id=<id>, ts=<unix_ms>, nonce=<base64url 16 bytes>, sig=<base64url>`; signature over `METHOD\nPATH\nts\nnonce\nsha256(body)` |
| C (legacy) | `Authorization: Bearer <token>`; time-boxed |

## Responses

| Status | Meaning | Device action |
|---|---|---|
| 202 | `{ "accepted": [ids], "duplicates": [ids], "rejected": [{ "event_id", "code" }], "acked_through_seq": n }` | Delete accepted and duplicate ids from spool; drop or log rejected |
| 400 / 422 | Invalid request / events | Do not retry unchanged |
| 401 | Credential invalid or expired | Stop; enter recovery |
| 403 | Device not active (suspended, quarantined) | Back off long; report locally |
| 413 | Too large | Split batch |
| 429 | Quota, `Retry-After` | Wait, keep spooling |
| 503 | Backpressure or dependency down, `Retry-After` | Wait with jitter, keep spooling |

Retries always reuse `event_id`.
