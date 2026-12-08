# Integration architecture

Status: Accepted · Source: spec v2.2 §5, §9, §10.6, §13.3, §14 · Last reviewed: 2026-12-07

## Device integrations

| Integration | Protocol | Contract | Notes |
|---|---|---|---|
| MQTT devices and gateways | MQTT 5 (3.1.1 allowed) over TLS 1.2+ on 8883 | [device-protocols/mqtt](../04-contracts/device-protocols/mqtt-topics.md) | QoS 1 default; spool + ingest ACK for reliable classes |
| HTTP-only devices | HTTPS on `device.iotcloud.com` | [device-protocols/http-device-api](../04-contracts/device-protocols/http-device-api.md) | HTTP 202 = ingest ACK; command long-poll |
| Sleepy (battery) devices | MQTT or HTTPS per wake | Same contracts | Presence from expected interval, not LWT; batch per wake; session expiry for queued commands |
| Gateways with child devices (RS485/Modbus behind ThingsVU Node) | MQTT/HTTPS | Child topics authorised by `gateway_children` | Child keeps own `device_id` |
| OTA | Manifest over MQTT/HTTPS, binary via signed URL | [firmware-ota](../03-domain/firmware-ota.md) | Device verifies signature before switching partition |

## Platform internal integrations

| From | To | Mechanism |
|---|---|---|
| api | command-worker | Transactional outbox in PostgreSQL |
| adapters | workers | NATS JetStream subjects |
| broker-sync | Mosquitto | `$CONTROL/dynamic-security/v1` over internal TLS listener |
| workers | realtime-gateway | NATS subjects (coalesced) |
| api | Keycloak | OIDC + admin API (only for user lifecycle helpers) |

## Customer integrations

- **REST API** on `api.iotcloud.com` with API credentials scoped to resources; OpenAPI published.
- **Outbound webhooks:** HMAC-signed per endpoint secret, event id + timestamp + attempt headers, timeouts, bounded retries, dead-letter with replay in console, SSRF protection (block loopback, link-local, private, metadata ranges; resolve and check at connect time).
- **Exports:** asynchronous jobs to private object storage, delivered via short-lived signed URLs.

## Notification providers

Email, push (FCM/APNs), SMS behind a provider interface; durable notification outbox; dedupe by rule/event key; provider response recorded.

## Cloudflare edge

Free plan: DNS, wildcard proxied records, Universal SSL, WAF managed ruleset, basic rate limiting, CDN for static assets only. Full (strict) TLS to origin. No Worker for tenant routing. MQTT and mTLS device hosts are DNS-only because Cloudflare's HTTP proxy cannot pass native MQTT or the device certificate to the origin; their protection is the broker, ingress and host firewall.
