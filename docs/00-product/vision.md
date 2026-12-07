# Vision

Status: Accepted · Source: spec v2.2 §1 · Last reviewed: 2026-12-07

## Purpose

ThingsVU Cloud is a multi-tenant IoT platform that connects devices (first of all ThingsVU Node hardware, then third-party devices and industrial gateways), stores their telemetry, lets people monitor and control them, and keeps their firmware current. It is sold as SaaS to industrial, building and smart-home customers.

## Goals

1. **Trustworthy data.** Telemetry accepted by the platform is not lost or duplicated silently. Delivery is at-least-once with idempotent processing everywhere.
2. **Hard tenant isolation by default.** Every boundary (API, database, broker, event stream, cache, storage, logs, support tooling) enforces the tenant.
3. **Safe remote control.** Commands and firmware updates are authorised, auditable, expire, and never report "done" before the device confirms.
4. **Low running cost early, no redesign later.** Start on one VPS with single-node k3s; scale by adding replicas and separating stateful services, without changing domain contracts.
5. **Open source infrastructure.** No component whose licence restricts hosted multi-tenant use or node count (see ADR-004).

## Boundaries

In scope: tenant onboarding and branding, users and SSO, sites and devices, provisioning and device credentials, MQTT and HTTPS device connectivity, telemetry storage and query, device state and commands, rules and alerts, notifications and webhooks, signed OTA, web console, mobile API, quotas and usage metering.

Not in the first release:
- Active-active multi-region command execution.
- A general-purpose SCADA replacement.
- Customer-authored code running inside the platform.
- Full billing and subscriptions (usage metering comes first).
- One schema, Kubernetes namespace or Keycloak realm per tenant by default.
- Browser-to-MQTT as the normal web pattern.

## Long-term direction

- Dedicated isolation tiers (own database, broker, or deployment cell) for regulated customers.
- Clustered broker (BifroMQ path) and replicated JetStream once measured load or availability needs it.
- Enterprise identity: SAML/OIDC brokering, SCIM, customer vanity domains.
- Regional placement and data residency.
