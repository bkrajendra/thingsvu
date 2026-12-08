# Device provisioning and credentials

Status: Accepted (tiers), Proposed (ThingsVU Node key protection, ADR-009) · Source: spec v2.2 §9.3, §9.4, §10.6, §11.3, §6.4 · Last reviewed: 2026-12-07

## Credential tiers

| Tier | Mechanism | Transport | Lifetime | Use |
|---|---|---|---|---|
| A | X.509 client certificate from ThingsVU device CA, device-generated key + CSR | MQTT mTLS, HTTPS mTLS (DNS-only host) | Configurable per device class (for example 1 year), renew at 30% remaining | ThingsVU hardware and capable devices |
| B | HMAC-SHA-256 per-request signature, per-device secret | HTTPS (can be proxied) | Secret rotated at least yearly, overlap window | HTTP devices that cannot do mTLS |
| C | Static token (MQTT username/password or `Authorization: Bearer`) | MQTT legacy listener, HTTPS | Mandatory expiry; tier retired after migration | Phase 1.1 devices only |

## Credential registry

`device_credentials`: `id`, `tenant_id`, `device_id`, `type`, `lookup_key` (cert SHA-256 fingerprint, HMAC key id, or keyed hash of token), `status` (`pending`, `active`, `renewing`, `revoked`, `expired`), `not_before`, `not_after`, `serial`, `issuer`, `rotation_parent_id`, `created_by`. Platform-level table, read only through the device-credentials module and the ingest DB role.

## CA model

- Offline root; issuing intermediates per environment (dev, staging, production). Per-tenant intermediates are not default.
- Certificate CN or URI SAN = opaque `device_id`; never tenant names. Authorization comes from the registry, not from parsing the certificate.
- CRL published for the broker and ingress; registry state + broker-sync disable is the fast path.

## Provisioning flows

### Home and small-site devices (claim code)

```mermaid
sequenceDiagram
    participant F as Factory
    participant D as Device
    participant U as User (console)
    participant API as api
    participant BR as Broker
    F->>D: bootstrap identity (unique, limited to provision topics)
    F->>API: register device (manufactured), claim code hash
    U->>API: POST /devices/claim {claim_code, site_id} + Idempotency-Key
    API->>API: verify hash, expiry, attempts; bind tenant/site; state claimed
    D->>BR: connect with bootstrap identity
    D->>BR: publish CSR on provision topic
    BR->>API: (via adapter) CSR
    API->>API: policy checks, issue cert, registry row active
    API->>BR: return certificate on device provision topic
    D->>BR: reconnect with operational cert
    API->>API: state active after first authenticated connect
```

### Industrial devices

Manufacturing/bootstrap certificate verified against product model and serial; customer approval or dual control for high-value deployments; gateway enrolment separate from child enrolment.

### Rules

- Claim codes: ≥ 128-bit entropy, hash only, single use, short expiry, attempt limit, rate limit, audited actor.
- Provisioning is idempotent: repeating a successful claim returns the same device and does not issue extra active credentials.
- Bootstrap identity can only reach provisioning topics/endpoints and is revocable.

## Renewal, rotation, revocation

- Renewal before expiry with overlap; old credential disabled only after the new one has connected successfully.
- Key rotation (new key, not just new cert) on compromise or policy.
- Revocation: registry `revoked` → lifecycle event → broker-sync disables client (live session kicked) → caches invalidated → CRL updated. Must be verified to block both reconnect and the live session.
- Expired-device recovery path per device class (re-claim with physical proof).

## ThingsVU Node specifics (ADR-009, Proposed)

ESP32-S3 without secure element: Digital Signature peripheral (RSA key encrypted with eFuse HMAC key), Secure Boot v2, Flash Encryption, JTAG disabled by eFuse, `esp_secure_cert_mgr`. Document protections honestly: not equivalent to a secure element.
