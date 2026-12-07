# Security guidelines

Status: Accepted · Source: spec v2.2 §6.4, §7, §20 · Last reviewed: 2026-12-07

Architecture-level controls are in [security-architecture](../01-architecture/security-architecture.md). This file is the checklist for code.

## Every change

- [ ] Tenant id comes from `TenantContext` or `DeviceContext`, never from request input.
- [ ] Data access runs inside `withTenantTransaction`.
- [ ] Resource-level check: the resource belongs to the tenant and is inside the caller's scope.
- [ ] Input validated with DTO/Zod schemas: types, lengths, ranges, array sizes, nesting depth.
- [ ] Identifiers that reach MQTT topics, NATS subjects, object keys or SQL identifiers are validated against `^[0-9a-f-]{36}$` (UUID) or an explicit allow-list; reject `+`, `#`, `/`, `.`, `*`, `>`.
- [ ] SQL is parameterised. Dynamic identifiers come only from code constants.
- [ ] Secrets never logged, never returned after creation, stored hashed (tokens: HMAC-SHA-256 with pepper; passwords: argon2id).
- [ ] Security-sensitive action writes an audit event in the same transaction.
- [ ] New endpoint has authorization tests: other tenant, missing role, out-of-scope resource, unauthenticated.

## Authentication code

- Use the shared guards; do not write new auth checks in controllers.
- JWT validation: issuer, audience, `azp`, `exp`, `nbf`, signature via cached JWKS with rotation support.
- Cookies: `HttpOnly`, `Secure` (prod), `SameSite=Lax`, scoped host. CSRF token on state-changing cookie requests; compare with `timingSafeEqual`.
- Session: regenerate on login; idle and absolute timeouts; logout ends the Keycloak session.

## Devices

- Credentials: generated with `crypto.randomBytes` (≥ 32 bytes); shown once; rotation with overlap; revocation triggers lifecycle event (broker-sync disconnects, caches invalidated).
- Claim codes: ≥ 128-bit entropy, hashed, single-use, expiring, attempt-limited, rate-limited per user and IP.
- HMAC tier: verify signature over method, path, timestamp, nonce, body hash; ±5 min; nonce stored with TTL; constant-time compare.

## Outbound calls

- Webhooks: block private, loopback, link-local and metadata ranges; resolve DNS and check IP at connect time; timeouts; no redirects to blocked ranges.
- All outbound HTTP through a shared client with timeouts and the SSRF guard.

## Supply chain

- Lockfile committed; `pnpm install --frozen-lockfile` in CI.
- Dependency and image scanning (Trivy or Grype) block on critical issues with a fix available.
- SBOM (Syft) and image signing (cosign) on release; deploy by digest.
- Secret scanning (gitleaks) in CI and pre-commit. No secrets in repo, including firmware (`secrets.h` is gitignored).
- Containers: distroless or minimal base, non-root, read-only root filesystem, dropped capabilities.
