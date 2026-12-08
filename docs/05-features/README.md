# Features

One folder per feature. A feature moves through:

| Status | Files that must exist |
|---|---|
| Draft | `spec.md` |
| Ready | `spec.md`, `design.md`, `plan.md`, `tasks.md`, `test-cases.md` |
| In progress / Done | Same, with task status kept current |

Acceptance criteria live in `spec.md`; executable scenarios that prove them live in `test-cases.md`. Templates: [`docs/templates`](../templates/). Create a folder when work is planned, not for every future idea.

| Feature | Phase | Status |
|---|---|---|
| [tenancy-rls-migration](tenancy-rls-migration/spec.md) | 0 | Ready |
| [tenant-access-control](tenant-access-control/spec.md) | 0 | Ready |
| [device-provisioning](device-provisioning/spec.md) | 0 | Draft |
| [web-console](web-console/spec.md) | 0 to 3 | Draft, awaiting UI design spec |
| [telemetry-ingestion](telemetry-ingestion/spec.md) | 1 | Draft |

Next to be specified (no folder yet): device state and commands, firmware OTA campaigns, rules and notifications, real-time gateway. Domain rules for them already exist in [`03-domain`](../03-domain/).
