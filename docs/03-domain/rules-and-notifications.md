# Rules, alerts and notifications

Status: Accepted (Phase 2 scope) · Source: spec v2.2 §13 · Last reviewed: 2026-12-07

## Rules

- Declarative, platform-defined; no customer code.
- Conditions: threshold, range, duration window ("above X for N minutes"), rate of change (later), device offline/stale.
- Hysteresis and debounce to avoid flapping.
- Scope: tenant, site, zone, device model, device.
- Severity (`critical`, `major`, `minor`, `info`), acknowledgement, escalation, quiet hours.
- Versioned, enable/disable, per-tenant rule and evaluation quotas.
- Windowed state stored durably (state table or continuous aggregates), never only in worker memory.

## Alerts

`alerts (tenant_id, id, rule_id, rule_version, scope, severity, status [open, acknowledged, resolved], dedupe_key, opened_at, acknowledged_by, resolved_at)`. One open alert per dedupe key.

## Notifications

- Channels: email, push (FCM/APNs), SMS, webhook, behind provider interfaces.
- Durable notification outbox; bounded retries; provider response stored; dedupe by rule/event key; tenant quotas; templates escaped and tenant-branded.

## Webhooks

HMAC signature per endpoint secret; event id, timestamp, attempt headers; timeouts; retries then dead letter; replay from console; secret rotation; SSRF protection (see security-guidelines).
