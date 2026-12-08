# Deployment

Status: Target (no manifests in the repo yet) · Source: spec v2.2 §4, §5 · Last reviewed: 2026-12-07

## Environments
| Env | Where | Purpose |
|---|---|---|
| dev | Developer machine, Docker Compose | Feature work |
| pilot | One Contabo VPS, single-node k3s ([ADR-012](../06-decisions/ADR-012-hosting-and-edge.md)) | First customers and ThingsVU Node field trials |

The marketing site `thingsvu.com` is separate: Cloudflare Workers static assets from `site/` (`wrangler.json`). Docs under `docs/` are never deployed.

## Artifacts
- One image per process role, built from the monorepo, tagged with the git SHA, multi-stage, distroless or slim Node base, non-root user.
- SBOM and vulnerability scan in CI; deploy only scanned images (Phase 2 hardening adds signing).
- `apps/web` builds to static files served by ingress.

## Release order
1. Back up (see [backup-and-recovery](backup-and-recovery.md)) if the release has migrations.
2. Run the migration Job with the migrator role. Migrations must be backward compatible with the running version (expand, then contract in a later release).
3. Roll out stateless roles (`api`, adapters, workers, gateway). Readiness probes gate traffic.
4. Smoke test: `/health/ready` on each role, login, one device publish with ACK.
5. Watch error rate and ingest lag for 15 minutes.

## Rollback
Re-deploy the previous image tag. Never roll back a migration by hand; ship a forward fix. Contract migrations ship only after the previous release no longer needs the old shape.

## Edge and DNS
| Host | Cloudflare | Target |
|---|---|---|
| `*.iotcloud.com`, `app`, `api` | Proxied | k3s ingress 443 |
| `device.iotcloud.com` | DNS-only (mTLS ends at ingress) | ingress 443 |
| `mqtt.iotcloud.com` | DNS-only | Mosquitto 8883 |

Host firewall allows only 443, 8883 and SSH from admin IPs.
