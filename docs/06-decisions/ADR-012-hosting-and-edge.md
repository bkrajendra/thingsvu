# ADR-012: Single VPS with k3s for the first release; Cloudflare Free as edge only

## Status
Accepted (2026-12-07). WSS for MQTT and vanity domains are open (spec v2.2 §26 items 2, 6).

## Context
Cost control matters for the first release. Workloads are small. The code must not assume co-location so the deployment can grow later.

## Decision
- One Contabo VPS, single-node k3s. Separate process roles from day one; state only in PostgreSQL/TimescaleDB, JetStream, Redis/Valkey and object storage.
- Backups go off the VPS (S3-compatible object storage) and restores are tested.
- Cloudflare Free for DNS, TLS and WAF on web hosts (`*.iotcloud.com`, `api`, `app`). MQTT on 8883 and HTTPS tier A on `device.iotcloud.com` are DNS-only (no proxy), because Free does not proxy arbitrary TCP and mTLS must end at ThingsVU ingress.
- Marketing site `thingsvu.com` stays a static Cloudflare deployment from `site/`.
- Infrastructure config in Kustomize/Helm under `infrastructure/` (today `devops/`); no topology in domain code.

## Alternatives considered
- Managed Kubernetes: higher fixed cost before it is needed.
- Docker Compose: no path to multi-node without a rewrite of deployment.
- Cloudflare Spectrum for MQTT: paid; revisit if DDoS exposure on 8883 becomes a problem.

## Consequences
- The VPS is a single point of failure; RPO/RTO in docs/07-operations/backup-and-recovery.md reflect that.
- DNS-only hosts expose the origin IP; host firewall and connection-rate limits are required.

## References
- docs/01-architecture/deployment-architecture.md
- Spec v2.2 §4, §5
