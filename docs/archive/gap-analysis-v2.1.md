# ThingsVU Cloud: Gap Analysis against Spec v2.1

**Date:** 7 December 2026
**Compared:** `docs/thingsvu-cloud-iot-platform-revised-spec-v2.1.md` (target) against `design.md` (2026-07-04), the Phase 1.1 plan (`docs/superpowers/plans/2026-07-04-phase-1-1-foundational-slice.md`), the code in `api/`, `web/`, `devops/`, `device/DeviceESPS3/`, and the ThingsVU Node main board spec (`hardware/mainboard-spec.md`, project files).
**Method:** read-only review. Nothing was run, built or tested. Line references are to the working tree on 7 Dec 2026.

---

## 1. Summary

The Phase 1.1 slice is clean, well-tested work, but it was built to `design.md`, and v2.1 reverses several of design.md's core decisions. The three that matter most:

1. **Tenancy model.** design.md is schema-per-tenant with a `tenant_id` claim check. v2.1 is pooled tables + PostgreSQL RLS + an authoritative membership table, and explicitly rejects schema-per-tenant as a default (v2.1 §1.2, §6.2). Every future module depends on this choice, and the migration is cheapest now (9 tables, one demo tenant).
2. **Device data path.** design.md and the code ingest device telemetry over the public NestJS REST API with a static bearer token. v2.1 says device traffic never goes through the public REST API (principle 2) and requires MQTT/TLS, per-device credentials with a lifecycle, an ingestion adapter, JetStream, and an application-level ingest ACK.
3. **Authorization source of truth.** The code trusts a `tenant_id` claim copied from a Keycloak user attribute and roles from the ID token, frozen into a rolling session. v2.1 requires `(iss, sub)` to internal user mapping and a live (or bounded-cache) membership check per request.

There are also two **urgent security items unrelated to v2.1** (section 2), and one **commercial item** v2.1 does not cover: EMQX licensing (section 3.1).

### Top 12 findings (priority order)

| # | Priority | Finding | Action |
|---|---|---|---|
| 1 | P0 now | Wi-Fi password and a device token are hard-coded in `device/DeviceESPS3/src/main.cpp` and pushed to `github.com/bkrajendra/thingsvu`, which is a **public** repo | Rotate both, move to a gitignored `secrets.h`, purge history |
| 2 | P0 now | `wrangler.json` publishes the whole `docs/` folder; `docs/.assetsignore` does not exclude `docs/secrets/` (contains `JLC-SecretKey.csv`), the v2.1 spec, or the PSD | Add `secrets/` (and anything internal) to `.assetsignore`; check whether the file is live; rotate the JLC key if it was ever deployed |
| 3 | P0 decide | EMQX 5.9+ is BSL 1.1: free for single-node production, but clustering needs a commercial licence and "offering EMQX as a hosted service to third parties" needs an agreement. A multi-tenant SaaS broker may fall in that clause | Get a written answer from EMQ before building on it, or pick an alternative (section 3.1) |
| 4 | P0 decide | Schema-per-tenant vs pooled + RLS | Recommend migrate to pooled + RLS now (section 4.1) |
| 5 | P0 | Tenant selector is the first DNS label (`tenant-resolution.middleware.ts:54`); v2.1 §5.2 item 6 forbids this | Exact-match `tenant_domains` registry |
| 6 | P0 | No `users`/`user_identities`/`tenant_memberships`; auth = `tenant_id` claim (`auth.service.ts:42`) + session snapshot; no revocation path | Implement v2.1 §6.4 chain |
| 7 | P0 | App connects as `postgres` superuser (`.env.example DB_USER=postgres`); v2.1 §8.3 requires non-owner, non-`BYPASSRLS` runtime role | Separate migrator and runtime roles |
| 8 | P1 | HTTP device ingestion has no idempotency, no payload bounds, trusts device `ts` without skew bounds, ignores device status | Envelope with `event_id`/`sequence_no`, dedupe ledger, limits (section 5.5) |
| 9 | P1 | Device credential = static, non-expiring bearer token over plain HTTP; rotation is instant cut-over | Per-device mTLS using ESP32-S3 DS peripheral, or short-lived signed MQTT tokens (section 6) |
| 10 | P1 | No outbox, commands, device twin, audit table, or OTA signing; OTA blobs on host-mounted PV | Build to v2.1 §12, §14 from the start, not design.md §9 |
| 11 | P1 | No backups, no PITR, single-instance compose, no observability beyond Nest logs | WAL archiving to off-box storage, Alloy + Prometheus + Loki baseline |
| 12 | P2 | Series query returns the *oldest* 1,000 rows of a window (`telemetry.repository.ts:44-45`), so long windows silently drop recent data | `time_bucket` aggregation, `ORDER BY ts DESC` + cursor |

---

## 2. Urgent findings outside v2.1

### 2.1 Secrets in a public repository (P0)

- `device/DeviceESPS3/src/main.cpp` lines 6-10 contain the Wi-Fi SSID/password and a live device access token. Committed in `867b220`, present on `main` of the public repo `bkrajendra/thingsvu`.
- Fix: rotate the Wi-Fi password and re-issue the device token (the API already supports rotation), move the values to `include/secrets.h` listed in `.gitignore` with a committed `secrets.example.h`, and rewrite history (`git filter-repo`) if the repo stays public. Rewriting history alone is not enough because clones and caches may already hold the values; rotation is the real fix.
- Also consider whether `design.md` and the Phase 1.1 plan should be public. They are not secrets, but they describe internal endpoints and the threat model.

### 2.2 Static-site deploy can publish secrets (P0)

- `wrangler.json` sets `assets.directory = ./docs`. `docs/.assetsignore` lists only `superpowers` and `.assetsignore`.
- `docs/secrets/JLC-SecretKey.csv` is gitignored (not on GitHub, verified via API: 404), but `wrangler deploy` uploads from the local folder, so it would be served at `/secrets/JLC-SecretKey.csv`. The new v2.1 spec and `thingsvu-signboard.psd` would also be published.
- Fix: move secrets out of `docs/`, add `secrets`, `*.md`, `*.psd` to `.assetsignore`, and check the live site for `/secrets/JLC-SecretKey.csv`. If it was ever served, rotate the JLC API key. Longer term, move the marketing site to its own folder (for example `site/`) so internal docs never sit inside the asset root.

---

## 3. Gaps and corrections in v2.1 itself

v2.1 is strong. These are places to amend before treating it as final.

### 3.1 EMQX licence and clustering (missing from v2.1 §9.1 and §26 item 3)

Per the [EMQX Licensing FAQ](https://www.emqx.com/en/content/license-faq) and the [BSL announcement](https://www.emqx.com/en/blog/adopting-business-source-license-to-accelerate-mqtt-and-ai-innovation): from 5.9.0 EMQX is BSL 1.1. Single-node production is free, but multi-node clustering requires a commercial licence, and offering EMQX to third parties as a hosted service needs a commercial agreement.

Implications:
- v2.1 §3 diagram and §22.2 ("One EMQX node failure and recovery") assume an EMQX **cluster**. That is a paid feature now.
- Whether a multi-tenant IoT SaaS counts as "offering EMQX as a hosted service" is a legal question. Get EMQ's answer in writing.

| Option | Cost | Trade-off |
|---|---|---|
| EMQX 5.9+ single node, licence use confirmed by EMQ | ₹0 if EMQ agrees | No clustering; HA means a paid licence later |
| EMQX 5.8.x (last Apache 2.0 open-source line) | ₹0 | Frozen; check EOL on the [EMQX lifecycle page](https://docs.emqx.com/en/emqx/latest/changes/eol-ee.html) first |
| VerneMQ / NanoMQ / Mosquitto + external auth plugin | ₹0 | Fewer built-in features; your HTTP authn/authz hook and adapter do most of the work anyway |
| EMQX commercial / EMQX Cloud | Paid | Cleanest legally; budget item |

Recommendation: keep the platform broker-agnostic. Use only standard MQTT 5 features plus HTTP authn/authz hooks and your own ingestion adapter (which v2.1 already mandates). The broker then stays replaceable and the licence decision stays reversible.

### 3.2 Frontend stack (v2.1 §15.1 says React + Vite + TanStack)

The working console is Angular 22 + Tailwind 4 + Spartan UI (shadcn-style), with ~150 UI primitive files in `web/libs/ui`. Nothing in v2.1's requirements (BFF session, WebSocket gateway, coalesced live data, no tokens in browser) needs React. Switching costs weeks and buys nothing measurable.

Recommendation: amend v2.1 §15.1 and §17 to Angular. Keep the requirements, change the stack names. If mobile is React Native (v2.1 §15.2), the shared piece is `packages/contracts` (DTOs, event schemas), not UI code.

### 3.3 ORM example (v2.1 §8.3 uses TypeORM)

The code uses Sequelize. The pattern v2.1 needs (one transaction, `set_config('app.current_tenant_id', $1, true)`, all queries via that transaction) works in Sequelize with CLS-bound transactions or explicit `{ transaction }` passing. Amend the example; do not switch ORMs.

### 3.4 Device identity guidance for ESP32-S3 (v2.1 §9.3, §11.3)

v2.1 treats "no secure element" as a weaker tier. The ESP32-S3 has a [Digital Signature (DS) peripheral](https://docs.espressif.com/projects/esp-idf/en/v5.3.6/esp32s3/api-reference/peripherals/ds.html): the RSA private key is stored encrypted under an eFuse HMAC key, and software never sees the plaintext key. With Secure Boot v2, Flash Encryption and JTAG disabled by eFuse, this gives hardware-backed mTLS without adding an ATECC608. Add this to §9.3 as the default ESP32-S3 profile. Caveat: DS is RSA, so CSRs and client certs are RSA (2048 or 3072); handshakes cost more CPU and energy than ECDSA, which matters for the battery variant.

### 3.5 Deep-sleep devices and presence (v2.1 §9.7, §11.2)

ThingsVU Node is a battery logger that turns off `3V3_SW` (W5500, RS485) in deep sleep. Each wake is a fresh link + TCP + TLS + MQTT connect. v2.1's presence states assume mostly-connected devices. Add a "sleepy device" class:
- Expected reporting interval in the device profile; `telemetry_stale` = no data for N × interval, not "MQTT disconnected".
- LWT is noise for sleepy devices; publish an `events` message "sleeping, next wake at T" instead.
- MQTT 5 session expiry so desired state and commands queued during sleep arrive on wake, filtered by `expires_at` (v2.1 §12.6 already says this).
- TLS session resumption to cut reconnect energy; measure on the bench.

### 3.6 Single-VPS JetStream (v2.1 §10.3)

v2.1 recommends 3 JetStream nodes, R3. On the accepted single-VPS pilot, R1 file storage is the reality. Add explicitly: in the pilot, **device spool retention must exceed the JetStream snapshot/backup interval**. Otherwise a disk loss between snapshots loses events that were ACKed and already deleted on the device.

### 3.7 Smaller spec clarifications

- §23 lists `/v1/...`; code uses `/api/v1/...`. Pick one; `/api/v1` is already in use.
- §5.2 bootstrap is `GET /api/v1/public/tenant-bootstrap`; §23 says `GET /v1/public/tenants/{slug}/bootstrap`. Keep host-based for subdomains, slug variant only for mobile.
- §9.8 envelope: add `boot_id` (random per boot) next to `sequence_no`. A counter reset after flash wipe or NVS corruption otherwise looks like replay. `(device_id, boot_id, sequence_no)` is unambiguous.
- §12.2: give idempotency keys a retention period (for example 24 h) or the table grows forever.
- §21 quotas: add "telemetry keys per device" and "distinct metric names per tenant". Free-form JSON keys are the usual cardinality blow-up in IoT platforms.

---

## 4. Contradictions: design.md and code vs v2.1

| Area | design.md / code today | v2.1 requires | Recommendation |
|---|---|---|---|
| Tenancy | Schema-per-tenant `tenant_{slug}` | Pooled tables + RLS by default | **Adopt v2.1** (4.1) |
| Tenant selection | First DNS label, Redis cache 60 s | Exact `tenant_domains` lookup, trusted forwarded host only | Adopt v2.1 |
| Tenant authz | `tenant_id` user attribute in Keycloak compared to subdomain | `(iss, sub)` → `users` → `tenant_memberships` | Adopt v2.1 |
| Keycloak model | Group per tenant + user attribute | One realm, Organizations optional, app DB authoritative | Adopt v2.1; drop per-tenant groups |
| Roles | 3 realm roles in ID token, frozen in session | 7 tenant-scoped roles + site/device scopes, server-side | Adopt v2.1, phase roles in |
| BFF tokens | Tokens discarded after callback; claims only in session | Tokens stored server-side, refresh, revocation | Adopt v2.1 (5.2) |
| Device ingress | HTTP `POST /api/v1/device/telemetry` on the public API | MQTT only; no device traffic via public REST | Adopt v2.1; keep HTTP as a dev shim, then remove |
| Device credential | Static access token / MQTT basic | Unique per-device mTLS preferred, or short-lived tokens, with lifecycle | Adopt v2.1 (section 6) |
| EMQX → backend | EMQX rule → HTTP webhook `/internal/ingest` | Own adapter → JetStream, app-level ingest ACK | Adopt v2.1 |
| Topics | `.../telemetry`, `.../attributes`, `.../commands` | Adds `state/reported`, `state/desired`, `commands/ack`, `events`, `ingest/ack`, `ota/*` | Adopt v2.1; map "attributes" to `state/reported` |
| Telemetry schema | Narrow key/value rows, no `tenant_id`, no `event_id` | `tenant_id`, `event_id`, `sequence_no`, `schema_version`, `received_at`, `quality` | Adopt v2.1; keep narrow typed-metric model (v2.1 §8.5 allows it) |
| Timescale policy | Fixed 1-day chunks, compress at 7 d, retain 1 y, per tenant | Chosen from measured load; retention by plan | Adopt v2.1; one hypertable |
| OTA | SHA-256, signature optional, blobs on host PV | Signed manifest, device-side verification, private R2, staged campaigns | Adopt v2.1 |
| Commands | Not built; design.md publishes directly | Outbox, lifecycle states, device dedupe, expiry | Adopt v2.1 |
| Realtime | Redis pub/sub fan-out from ingest | JetStream consumer → gateway, rooms from verified authz | Adopt v2.1 |
| Frontend | Angular 22 | React | **Amend v2.1** (3.2) |
| ORM | Sequelize | TypeORM example | **Amend v2.1** (3.3) |
| Repo layout | `api/`, `web/`, `devops/` | `apps/*`, `packages/*`, `infra/*`, Turborepo | Adopt when the second process role (adapter) is created |
| Observability | Nest logger; OTel "in Phase 1.3" | Alloy, Prometheus, Loki, OTel, cardinality rules | Adopt v2.1 |
| Backup | Not addressed | PITR, off-box, timed restore, RPO 15 min | Adopt v2.1 |

### 4.1 Tenancy: why migrate to pooled + RLS now

For:
- v2.1 rejects schema-per-tenant as default, and every later module (adapter, workers, outbox, audit, quotas) is specified against `tenant_id` columns.
- Schema-per-tenant multiplies Timescale background jobs (compression + retention per tenant hypertable), migrations (N runs per release) and dynamic SQL identifiers (`"${schema}".telemetry` throughout `ingestion.service.ts` and `telemetry.repository.ts`). All grow linearly with tenants.
- Cross-tenant platform work (metering, fleet-wide OTA stats, support tooling) is awkward across schemas.
- Today there are 9 tenant tables, one control index table and demo data. It will never be cheaper.

Caveats:
- RLS is defence in depth, not a hard boundary against a compromised app role (v2.1 §8.3 says so). Schema-per-tenant with a shared role has the same weakness, so nothing is lost.
- The `control.device_token_index` workaround (plan deviation 6) goes away: devices resolve through a global credential registry.
- Keep the Enhanced/Regulated tier option (v2.1 §6.2) for a dedicated database later.

Migration outline: add `tenant_id uuid NOT NULL` to each table, composite PK/FK `(tenant_id, id)`, one shared `telemetry` hypertable with `tenant_id`, RLS `USING` + `WITH CHECK` + `FORCE`, a `withTenantTransaction()` helper for Sequelize, then remove the per-tenant migration loop. Add negative tests (unset context fails closed, cross-tenant read/write rejected, pooled connection reuse).

---

## 5. Gap register by area

**P0** blocks Phase 0 exit or is a live risk; **P1** needed for the functional pilot (v2.1 Phase 1); **P2** production readiness (Phase 2).

### 5.1 Tenant resolution and authorization

| Pri | Gap | Evidence | Fix |
|---|---|---|---|
| P0 | Slug = first DNS label; any host with ≥2 labels becomes a selector | `tenant-resolution.middleware.ts:49-54` | Canonicalize host, exact match in `tenant_domains (domain unique, status, verified_at)`, reject unknown |
| P0 | `trust proxy` = 1 hop in prod only; no rule that ingress strips client `X-Forwarded-*` | `main.ts:24` | Trust only the ingress CIDR; configure Traefik to overwrite forwarded headers |
| P0 | No `users`, `user_identities`, `tenant_memberships`, role assignments | migrations | Add per v2.1 §6.4; `user_profiles` becomes `users` + memberships |
| P0 | Tenant membership = Keycloak user attribute (one tenant per user) | `auth.service.ts:42`, `keycloak-admin.service.ts:165-188` | Users may belong to several tenants; derive from DB |
| P1 | Roles and tenant frozen in a rolling 24 h session; role removal or suspension never takes effect while the user stays active | `main.ts:34`, `roles.guard.ts:20` | Per-request membership check with ≤60 s cache keyed on `membership_version`; absolute session lifetime |
| P1 | Suspended tenant still served up to 60 s from Redis cache | `tenant-resolution.middleware.ts:45` | Document max effective time; invalidate on status change |
| P1 | No resource-level (site/device) authorization; no site model | n/a | Add `sites`, `resource_memberships` |
| P1 | No public tenant bootstrap endpoint | n/a | Return name/logo/theme/login methods only |
| P2 | Single-origin CORS | `main.ts:47` | Same-origin per tenant host makes CORS unnecessary; drop it or allowlist from `tenant_domains` |

### 5.2 Web session and identity (BFF)

| Pri | Gap | Evidence | Fix |
|---|---|---|---|
| P1 | Access/refresh tokens discarded; session holds claims only. No refresh, no Keycloak end-session, no back-channel logout | `auth.controller.ts:56-62` | Store token set server-side (encrypted in Redis), refresh near expiry, end-session on logout, back-channel logout |
| P1 | No absolute session lifetime (`rolling: true` only) | `main.ts:34` | Absolute max (for example 12 h) |
| P2 | CSRF exempts all of `/api/v1/auth/*` (logout is CSRF-able); compare uses `!==` | `csrf.middleware.ts:5,18` | Exempt only `login`/`callback`; `timingSafeEqual` |
| P2 | `openid-client@5` pinned for CJS | plan deviation 3 | Fine now; move to v6 when `api` goes ESM |
| P2 | No SSO brokering, MFA policy, SCIM | n/a | v2.1 Phase 3 |

### 5.3 Database and persistence

| Pri | Gap | Evidence | Fix |
|---|---|---|---|
| P0 | Runtime uses `postgres` superuser | `api/.env.example` | Roles: `thingsvu_migrator` (owner, DDL), `thingsvu_app` (DML, no BYPASSRLS), per-worker roles later |
| P0 | No RLS, no `tenant_id` columns | tenant migration | See 4.1 |
| P1 | Confirm Keycloak DB is separate with its own credentials | `devops/keycloak/docker-compose.yml` | Separate DB and user |
| P1 | Telemetry lacks `tenant_id`, `event_id`, `received_at`, `sequence_no`, `schema_version`, `quality` | tenant migration | New hypertable + `telemetry_ingest_dedupe (tenant_id, event_id)` |
| P1 | No `audit_events` table | n/a | Append-only, written in the same transaction as the action |
| P2 | Fixed chunk/compression/retention per tenant | tenant migration | One hypertable; retention per plan |
| P2 | No continuous aggregates | n/a | 1 min / 1 h / 1 d once data shape is known |

### 5.4 Device identity, provisioning and lifecycle

| Pri | Gap | Evidence | Fix |
|---|---|---|---|
| P1 | Device credential is a static bearer token that never expires | `device-credentials.service.ts` | Per-device X.509 (section 6); credential states `pending/active/renewing/revoked/expired` |
| P1 | Rotation deletes the old token immediately; an offline device is stranded | `device-credentials.service.ts:39-43` | Overlap window until the new credential is proven |
| P1 | Device `status` not checked at ingest | `device-token.guard.ts:32` | Check device + credential state |
| P1 | No lifecycle states (`manufactured → pending_claim → claimed → provisioning → active ...`) | `devices.status` | v2.1 §11.2 state machine with audited transitions |
| P1 | No claim flow | n/a | Hashed single-use claim codes, expiry, attempt limit |
| P1 | Only `last_seen_at` | migration | `last_connected_at`, `last_seen_at`, `last_telemetry_at`, `last_healthy_at` |
| P2 | No transfer/quarantine workflow | n/a | v2.1 §11.4 |
| P2 | `device_tags.name` unique per schema | migration | `(tenant_id, name)` after pooling |

### 5.5 Ingestion and messaging

| Pri | Gap | Evidence | Fix |
|---|---|---|---|
| P1 | No `event_id`; HTTP retries insert duplicates | `ingestion.service.ts` | Envelope v1 (v2.1 §9.8 + `boot_id`), dedupe ledger in the same transaction |
| P1 | Device `ts` trusted blindly; one future timestamp pins `telemetry_latest` forever (`WHERE latest.ts <= EXCLUDED.ts`) | `ingestion.service.ts:22` | Accept within a skew window (for example −30 d / +5 min), else `quality=clock_suspect` and use `received_at` |
| P1 | No payload bounds (key count, nesting, string length) | `telemetry-payload.dto.ts` | Limits with reason codes |
| P1 | Row-by-row inserts in a loop | `ingestion.service.ts:29` | Multi-row insert via `unnest` |
| P1 | No MQTT path, adapter, JetStream, ingest ACK | n/a | `mqtt-ingestion-adapter` as its own process role |
| P1 | No DLQ/quarantine, no backpressure policy | n/a | `max_deliver` + advisory → quarantine stream; bounded adapter in-flight |
| P2 | Per-tenant fairness / quotas | n/a | Broker per-client limits + adapter per-tenant token bucket |

**Queue semantics to lock in (adapter and workers):**
- **Delivery:** at-least-once end to end. Never claim exactly-once.
- **Idempotency:** JetStream `Nats-Msg-Id = event_id` (dedupe window, for example 2 min) plus the DB dedupe ledger, which is authoritative. Command dedupe on device by `command_id`.
- **Ordering:** per device only. Subject `iot.telemetry.v1.{tenant}.{device}`. Telemetry inserts are order-independent; `state/reported` uses version checks, not arrival order.
- **Poison messages:** `max_deliver` 5 with backoff, then `iot.quarantine.v1` with a reason code; alert on quarantine rate.
- **Backpressure chain:** slow Timescale → consumer lag grows in JetStream (bounded by `max_bytes`) → near limit, adapter stops sending ingest ACKs → devices keep spooling. This is the explicit load-shedding policy v2.1 §10.5 asks for.

### 5.6 Commands, twin, rules, notifications

All absent. Build directly to v2.1 §12-13; skip design.md's "publish on `.../commands`" shortcut.

| Pri | Item |
|---|---|
| P1 | `commands`, `command_outbox`, `idempotency_keys`, `device_shadows (desired, reported, version)` |
| P1 | `command-worker`: lease-based outbox claim (`FOR UPDATE SKIP LOCKED`), QoS 1 publish, expiry |
| P1 | `commands/ack` handling with `received` and `result` distinct |
| P2 | Declarative rules with hysteresis/duration windows; notification outbox; signed webhooks with SSRF guard |

### 5.7 OTA

| Pri | Gap | Fix |
|---|---|---|
| P1 | Checksum only, signature optional | Mandatory signed manifest (Ed25519 or ECDSA P-256), public key pinned in firmware, verified before switching boot partition |
| P1 | Blobs on host-mounted PV | Private R2 bucket, short-lived presigned URLs, versioning |
| P1 | No rollback | ESP-IDF app rollback; mark valid only after cloud reconnect + ingest ACK; anti-rollback counter for security releases |
| P2 | No campaign model | Canary → waves, auto-pause on failure threshold, compatibility by `hw_rev` |
| P2 | Signing key handling | KMS/offline signing; CI SBOM + provenance; separate build and approve permissions |

### 5.8 Realtime gateway

| Pri | Gap | Fix |
|---|---|---|
| P2 | Not built; design.md lets the client choose `{deviceId, key}` subscriptions | Server assigns rooms from verified authz; coalesce to 1-2 Hz per widget; per-connection subscription cap; drop slow clients |

### 5.9 Observability, audit, operations

| Pri | Gap | Fix |
|---|---|---|
| P1 | No `/metrics`, no health/readiness probes | `prom-client`; `/health` (liveness), `/ready` (DB, Redis, NATS) |
| P1 | Text logs | JSON logs (pino) with `trace_id`, `tenant_id`, `device_id` as fields, never Loki labels |
| P1 | No OTel | OTel SDK in api, adapter, workers |
| P1 | Alloy/Prometheus/Loki/Grafana not deployed | On k3s: Alloy DaemonSet, Prometheus 15 d, Loki 7-14 d, Grafana |
| P2 | Dashboards/alerts | Consumer lag, oldest unacked age, quarantine rate, broker auth failures, ingest-ACK p95, WAL archive lag, backup age |

Cardinality rule: Prometheus labels limited to `service`, `route`, `result`, `plan`. Per-tenant usage comes from Timescale, not Prometheus.

### 5.10 Backup and DR

| Pri | Gap | Fix |
|---|---|---|
| P1 | No backups; volumes on the VPS disk | pgBackRest or WAL-G to off-box object storage in a separate account; continuous WAL archiving, `archive_timeout` 15 min |
| P1 | No restore test | Monthly timed restore into a scratch namespace; record achieved RPO/RTO |
| P1 | Keycloak realm not in code | `kc.sh export` into `infra/identity/` (secrets excluded) |
| P2 | JetStream, broker config, CA material | Daily stream snapshots; offline CA root with documented recovery |

### 5.11 CI/CD and supply chain

v2.1 §20 asks for it; design.md is silent. For Jenkins + pnpm:
- Multi-stage distroless images (`gcr.io/distroless/nodejs22-debian12`), non-root, read-only root FS.
- `pnpm install --frozen-lockfile`; pnpm store cache keyed on lockfile hash.
- Trivy or Grype scan with a fail threshold; Syft SBOM; cosign signing; tag by Git SHA, deploy by digest.
- Migrations as a Kubernetes Job using the migrator role, before rollout.
- Firmware CI: build, sign OTA image, SBOM, upload to R2 as a `created` release; approval is a separate step.

---

## 6. Device-cloud interface: ThingsVU Node alignment

The current sketch (`device/DeviceESPS3/src/main.cpp`) is a Wi-Fi HTTP poster to a LAN IP with no TLS. It is a bring-up toy and should not shape the protocol.

| v2.1 requirement | ThingsVU Node capability | Gap / design note |
|---|---|---|
| MQTT 5 over TLS 1.2+ | ESP32-S3, 2 MB PSRAM, W5500 or Wi-Fi | Use ESP-IDF `esp-mqtt` + mbedTLS. With the ESP-IDF W5500 Ethernet driver, TLS runs in lwIP on the ESP32, not in W5500 hardware sockets; confirm in firmware design |
| Unique identity, mTLS preferred | No secure element | DS peripheral + eFuse HMAC key + Secure Boot v2 + Flash Encryption (section 3.4). Key generated on device at factory; CSR over a bootstrap channel |
| Bootstrap identity separate from operational | n/a | Factory bootstrap cert with rights only on `provision/*` topics; operational cert after claim |
| `event_id`, `sequence_no`, `event_time` | DS3231M RTC with CR2032 | Good: valid `event_time` while offline. Keep `sequence_no` + `boot_id` in NVS; SNTP sync writes back to RTC |
| Persistent spool + app-level ACK | 16 MB flash | Dedicated partition (4-8 MB). At ~200 B/record that is 20,000-40,000 records. Append-only ring, sector-level erase, small head/tail journal. Document max backlog in days per logging interval |
| `ingest/ack` | n/a | Prefer a contiguous watermark (`acked_through_seq`) over per-event ACKs; one ACK per batch saves airtime and energy |
| Command dedupe by `command_id` | NVS | Last 32-64 command IDs + results in an NVS ring; restrict imperative commands on battery devices |
| Signed OTA with rollback | 16 MB flash fits two app slots | ESP-IDF OTA, two app partitions, rollback enabled, signature check before switching |
| Presence for sleepy devices | Deep sleep, `3V3_SW` off | See 3.5. Each wake pays W5500 link-up plus TLS; batch telemetry per wake |
| Provisioning UX | Native USB, RS485, Ethernet | Claim code as QR on the enclosure label. Network config over USB CDC console or a local web page over Ethernet; BLE optional |
| `firmware_version`, `hw_rev` | Board revision | Write `hw_rev` at factory (eFuse user block or NVS); OTA compatibility keys off it |

Firmware stack recommendation: ESP-IDF (PlatformIO `framework = espidf`, or Arduino as an IDF component if Arduino libraries are needed), `esp-mqtt`, `esp_secure_cert_mgr` for the DS-protected key, `esp_https_ota`, LittleFS or a raw ring partition for the spool. The current `framework = arduino` setup will hit limits on DS, MQTT 5 and Secure Boot/Flash Encryption configuration.

---

## 7. Enhancements worth adding

1. **Contract-first device protocol.** `packages/contracts/device-protocol/v1` with JSON Schemas per topic, used by the adapter (validation), API (OpenAPI) and firmware tests.
2. **Device simulator in CI.** N virtual devices with spool, ACK and command dedupe. Runs the kill-adapter, restart-Postgres and duplicate-publish tests from v2.1 Phase 1; doubles as the load-test client for §22.
3. **Typed metric catalogue per device model.** Profile declares metrics (name, type, unit, range). Gives validation, units in the UI and bounded cardinality. design.md's `telemetry_keys` jsonb is the seed.
4. **Gateway/child model early.** RS485 Modbus devices behind a ThingsVU Node are child devices. v2.1 §11.1 says a gateway must not own child identity; decide whether children get their own `device_id`, with the gateway publishing on their behalf under an explicit gateway-child relation.
5. **Usage metering from day one.** Messages and bytes per tenant per hour, counted by the telemetry worker. Cheap now, painful to backfill.
6. **ADRs.** Record section 8 decisions in `docs/decisions/` so design.md stops being the "all decisions are final" document.

---

## 8. Decisions needed

| # | Decision | Recommendation |
|---|---|---|
| 1 | Broker and licence | Ask EMQ in writing about multi-tenant SaaS on single-node 5.9+; build broker-agnostic meanwhile |
| 2 | Tenancy model | Pooled + RLS now; dedicated DB only for an Enhanced tier |
| 3 | Pilot event backbone | NATS JetStream R1 (file storage) behind the adapter. Kafka is not worth it at 100-1,000 devices. Keep the sink behind an interface so direct-to-Postgres stays possible |
| 4 | Frontend | Keep Angular; amend v2.1 §15 |
| 5 | Gen 1 device identity | mTLS with DS peripheral + Secure Boot v2 + Flash Encryption; RSA-2048 |
| 6 | HTTP device ingestion | Dev shim behind a flag until the MQTT path passes Phase 1 tests, then remove |
| 7 | Repo layout | Move to `apps/` + `packages/` when the adapter is created; pnpm `--filter` is enough, Turborepo optional |
| 8 | Pilot RPO/RTO | Accept v2.1 targets only once WAL archiving is live; until then the honest RPO is "since last manual dump" |

---

## 9. Suggested sequence

**This week:** section 2 secret fixes; send the EMQ licence query.

**Phase 0 (foundation, before more features):**
1. Pooled schema + RLS + DB roles + `withTenantTransaction()` + negative tests.
2. `tenant_domains`, `users`, `user_identities`, `tenant_memberships`; replace `TenantGuard` with the v2.1 guard chain; drop the Keycloak `tenant_id` attribute.
3. BFF token storage, refresh, logout, absolute session lifetime.
4. Device protocol v1 contracts (topics, envelope, ACK, command envelope).
5. Device lifecycle + credential state machine; claim codes.
6. Audit table, JSON logs, `/metrics`, health probes.
7. WAL archiving off-box.

**Phase 1 (functional pilot):**
1. Broker with HTTP authn/authz to the API, anonymous off, mTLS listener.
2. `mqtt-ingestion-adapter` → JetStream → `telemetry-worker` with dedupe ledger.
3. ThingsVU Node firmware: ESP-IDF, DS-backed mTLS, spool + watermark ACK, OTA with rollback.
4. Command outbox + worker + device ACKs; device shadow.
5. Device simulator; restart, duplicate and offline tests; timed restore.
6. Alloy, Prometheus, Loki, Grafana on the VPS.

**Phase 2:** signed OTA campaigns, rules/alerts/notifications, realtime gateway, quotas, CI supply-chain hardening, pen test.

---

## References

- ThingsVU v2.1 spec: `docs/thingsvu-cloud-iot-platform-revised-spec-v2.1.md`
- [EMQX Licensing FAQ](https://www.emqx.com/en/content/license-faq)
- [EMQX adopts Business Source License](https://www.emqx.com/en/blog/adopting-business-source-license-to-accelerate-mqtt-and-ai-innovation)
- [EMQX version lifecycle and EOL](https://docs.emqx.com/en/emqx/latest/changes/eol-ee.html)
- [ESP32-S3 Digital Signature (DS) peripheral, ESP-IDF](https://docs.espressif.com/projects/esp-idf/en/v5.3.6/esp32s3/api-reference/peripherals/ds.html)
- Vendor references in v2.1 §28 were not re-verified in this review, except EMQX licensing.
