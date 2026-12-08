# Features

One folder per feature. A feature moves through:

| Status | Files that must exist |
|---|---|
| Draft | `spec.md` |
| Ready | `spec.md`, `design.md`, `plan.md`, `tasks.md`, `test-cases.md` |
| In progress / Done | Same, with task status kept current |

Acceptance criteria live in `spec.md`; executable scenarios that prove them live in `test-cases.md`. Templates: [`docs/templates`](../templates/). Create a folder when work is planned, not for every future idea.

## Task board

This table is the single place to see progress. Per-task status lives in each feature's `tasks.md` (Todo, In progress, Blocked, Done); update both in the same commit.

| Feature | Phase | Status | Tasks done | Next task |
|---|---|---|---|---|
| [tenancy-rls-migration](tenancy-rls-migration/tasks.md) | 0 | In progress | 7 / 9 | T-8 drop old schemas on dev machines, T-9 benchmark |
| [tenant-access-control](tenant-access-control/tasks.md) | 0 | Done | 7 / 7 | Membership audit events wait on the audit writer |
| [device-provisioning](device-provisioning/spec.md) | 0 | Draft | n/a | Write design, plan, tasks |
| [web-console](web-console/spec.md) | 0 to 3 | Draft, awaiting UI design spec | n/a | UI design spec |
| [telemetry-ingestion](telemetry-ingestion/spec.md) | 1 | Draft | n/a | Confirm ADR-005, then design |

### Cross-cutting backlog (no feature folder yet)
| Item | Phase | Status |
|---|---|---|
| CI pipeline (lint, type check, unit + integration tests with Postgres service); fix 22 pre-existing lint errors first | 0 | Done (GitHub Actions `api-ci.yml`, lint clean) |
| Secret scanning (gitleaks) in CI | 0 | Todo, after history purge |
| Audit table and audit writer | 0 | Todo |
| Structured JSON logs, `/metrics`, health probes | 0 | Todo |
| WAL archiving off-box | 0 | Todo |
| Purge leaked secrets from git history (needs owner approval for force-push) | 0 | Todo |
| Re-issue demo device token | 0 | Todo (owner) |
| Diagnose Cloudflare Workers build failure | 0 | Blocked on build log |

Next to be specified (no folder yet): device state and commands, firmware OTA campaigns, rules and notifications, real-time gateway. Domain rules for them already exist in [`03-domain`](../03-domain/).
