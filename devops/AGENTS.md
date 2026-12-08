# devops/AGENTS.md

Local development Compose files (Postgres + TimescaleDB, Redis, Keycloak). Becomes `infrastructure/` when the second process role is created (`docs/02-engineering/repository-structure.md`).

- Dev credentials here are for local use only; never reuse them anywhere else.
- No production manifests here. Kubernetes config goes in `infrastructure/kubernetes/` per `docs/07-operations/deployment.md`.
- New services (Mosquitto, NATS, MinIO) are added only when the feature that needs them starts.
