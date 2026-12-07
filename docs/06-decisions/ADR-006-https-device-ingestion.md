# ADR-006: HTTPS device ingestion as a separate device-plane role

## Status
Accepted (2026-12-07). Tier B scope and tier C sunset date are open (spec v2.2 §26 item 14).

## Context
Some devices cannot run MQTT (third-party loggers, PLC gateways, HTTP-only cellular firmware). Phase 1.1 already ingests over HTTP with a static device token through the user-facing API, which mixes device and user planes and lets a request choose its tenant.

## Decision
- A dedicated `http-ingestion-adapter` process role on `device.iotcloud.com`. The user `api` never routes device paths; the adapter never accepts sessions or JWTs.
- Paths carry no tenant or device id. The device and tenant come only from the credential registry (ADR-002 RLS context set from it).
- Auth tiers: A mTLS (DNS-only hostname, ingress verifies, passes fingerprint in an overwritten internal header); B HMAC-SHA-256 over method, path, body hash, timestamp, nonce (±5 min, nonce replay check in Redis); C legacy hashed bearer token, every credential with an expiry, removed once unused.
- Same envelope, `event_id` idempotency and JetStream publish as MQTT. `202` is the ingest ACK; duplicates return success; `429`/`503` with `Retry-After` for quota and backpressure.
- Commands by long-poll `GET /v1/commands?wait=25`.

## Alternatives considered
- Keep ingest inside the user `api`: shared rate limits and blast radius, mixed auth models.
- MQTT only: excludes devices the product needs to support.
- CoAP/LwM2M: not needed by known devices; revisit on demand.

## Consequences
- Two adapters share one validation/normalisation/publish library (`packages/ingest-core`).
- HTTP polling adds command latency; documented per device profile.
- Tier C is a known weakness and must carry a sunset date before GA.

## References
- docs/04-contracts/device-protocols/http-device-api.md, docs/01-architecture/security-architecture.md
- Spec v2.2 §6.4, §10.6
