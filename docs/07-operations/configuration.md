# Configuration and secrets

Status: Current + target · Last reviewed: 2026-12-08

## Rules
- All config through environment variables validated at boot (Joi in `api/src/config/env.validation.ts`). The process refuses to start on missing or invalid values.
- Secrets never in git, images, logs or docs. Dev values live in `api/.env` (gitignored). Production uses Kubernetes `Secret` objects (target: Sealed Secrets or SOPS in `infrastructure/`).
- Add a variable in three places together: validation schema, `.env.example` with a safe placeholder, and the table below.
- Every secret has an owner and a rotation procedure.

## Current variables (api)
| Variable | Purpose | Secret |
|---|---|---|
| `NODE_ENV`, `PORT` | Runtime mode and port | No |
| `APP_BASE_URL`, `WEB_BASE_URL` | Public URLs; tenant host in dev | No |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL runtime role `thingsvu_app` | Password |
| `DB_MIGRATOR_USER`, `DB_MIGRATOR_PASSWORD` | Migration role, `migrate` script / Job only | Password |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Superuser, `db:bootstrap` only; never in the app's runtime Secret | Password |
| `REDIS_HOST`, `REDIS_PORT` | Sessions and caches | No |
| `SESSION_SECRET`, `SESSION_COOKIE_NAME`, `SESSION_TTL_SECONDS` | BFF session cookie | Secret |
| `KEYCLOAK_REALM`, `KEYCLOAK_ISSUER`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_CLIENT_SECRET` | OIDC client | Client secret |
| `KEYCLOAK_ADMIN_BASE_URL`, `KEYCLOAK_ADMIN_USERNAME`, `KEYCLOAK_ADMIN_PASSWORD` | One-off scripts only, never the running app | Password |
| `DEVICE_TOKEN_HASH_SECRET` | Pepper for hashing device tokens | Secret |
| `TENANT_BASE_DOMAIN` | New tenants get primary domain `<slug>.<base>` (dev `localhost`, prod `iotcloud.com`) | No |
| `PLATFORM_API_HOSTS` | Comma-separated hosts where `X-Tenant-Slug` may pick the tenant (shared API host); empty = header ignored everywhere | No |
| `TRUSTED_PROXIES` | Comma-separated proxy IPs/CIDRs for Express `trust proxy`; only these may set `X-Forwarded-*`. Empty = trust none | No |

## Planned variables
| Variable | Feature |
|---|---|
| `NATS_URL`, `NATS_CREDS_FILE` | telemetry-ingestion |
| `MQTT_URL`, `MQTT_CLIENT_CERT`, `MQTT_CLIENT_KEY`, `MQTT_CA` | telemetry-ingestion, device-provisioning |
| `DEVICE_HMAC_KEK` | device-provisioning (encrypts tier B secrets) |

## Rotation
| Secret | How | Effect |
|---|---|---|
| `SESSION_SECRET` | Support two secrets (current, previous) during rollout | Old sessions valid until TTL |
| `DEVICE_TOKEN_HASH_SECRET` | Cannot rotate without re-issuing tier C tokens; tier C is being retired | Re-issue tokens |
| DB passwords | `ALTER ROLE`, update Secret, rolling restart | Brief reconnect |
| Keycloak client secret | Regenerate in Keycloak, update Secret, restart | Logins fail between the two steps |
