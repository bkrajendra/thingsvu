# Versioning and release

Status: Accepted · Last reviewed: 2026-12-07

## Versions

| Artifact | Scheme |
|---|---|
| Platform release | SemVer tag `vMAJOR.MINOR.PATCH` on `main` |
| REST API | URI major (`/api/v1`); additive changes within a major |
| Event subjects | Major in subject (`iot.telemetry.v1`); `schema_version` in payload for minor changes |
| Device protocol | Topic set stable; payload `schema_version`; adapters accept current and previous major during migration |
| Firmware | SemVer + build metadata; anti-rollback counter bumped only for security releases |
| Container images | Tag = git SHA; deploy by digest; release tag added on promotion |

## Compatibility rules

- Additive changes (new optional field, new endpoint, new event type) are minor.
- Removing or renaming fields, changing meaning or units, tightening validation are breaking: new major, overlap window, migration notes in the PR.
- Consumers ignore unknown fields. Producers never remove a field within a major.
- Old and new event schema versions must coexist during rolling upgrades.

## Branching and commits

- Trunk-based: short-lived branches, PR into `main`, squash merge.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`), scope = module (`feat(devices): ...`).
- Every PR: linked feature/task, tests, docs updated, migration notes if any.

## Pipeline (Jenkins)

1. Install (`pnpm install --frozen-lockfile`, store cache keyed on lockfile hash).
2. Lint, type-check, unit tests.
3. Integration and isolation tests (Testcontainers).
4. Secret scan, dependency scan.
5. Build images (multi-stage, distroless, non-root), scan, SBOM, sign.
6. Push to registry; deploy to dev overlay by digest.
7. Migration Job, then rollout; smoke tests.
8. Manual promotion to pilot with release tag.

Rollback: redeploy previous digest; migrations are expand-and-contract so the previous version still runs.
