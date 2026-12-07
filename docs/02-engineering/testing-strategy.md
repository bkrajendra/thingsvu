# Testing strategy

Status: Accepted · Source: spec v2.2 §22, §25 · Last reviewed: 2026-12-07

## Layers

| Layer | Tool | What | Runs |
|---|---|---|---|
| Unit | Jest (backend), Vitest (frontend) | Pure logic: validation, mapping, state machines, policies | Every commit |
| Integration | Jest + Testcontainers (PostgreSQL/Timescale, NATS, Mosquitto, Valkey) | Repositories, RLS, transactions, consumers, adapters against real services | Every PR |
| Contract | JSON Schema validation of `packages/contracts` against producer and consumer fixtures; OpenAPI diff | Device protocol, events, REST compatibility | Every PR |
| Isolation suite | Integration tests | Cross-tenant read/write/delete, unset context fails closed, pooled connection reuse, MQTT ACL cross-device, WebSocket room access, object path access | Every PR touching data or auth |
| End-to-end | Playwright (console), device simulator | User flows; device spool + ACK, duplicates, restarts | Nightly and before release |
| Resilience | Scripted scenarios | Kill adapter, restart PostgreSQL/NATS/broker, mass reconnect, poison message | Before each phase exit |
| Load | Simulator + k6 for HTTP | Sustained forecast peak, 2x soak, burst, reconnect storm, noisy tenant | Before phase exits and capacity changes |

## Expectations

- New domain logic ships with unit tests; new repositories, consumers and endpoints ship with integration tests.
- Every endpoint has authorization tests (unauthenticated, wrong tenant, missing role, out of scope).
- Every consumer has a duplicate-delivery test and a crash-after-commit-before-ACK test.
- Bug fixes start with a failing test.
- Coverage is a signal, not a target: aim for ≥ 80% lines on domain modules; no gate on generated code or UI glue.

## Mocking policy

- Do not mock PostgreSQL, NATS or the broker in integration tests; use Testcontainers. SQL, RLS and delivery semantics cannot be verified against mocks.
- Mock only external providers (email, SMS, push, Keycloak admin API in unit tests) behind interfaces.
- Use an injectable clock; never sleep in tests to wait for time.

## Test data

- Factories in `packages/test-utils`; each test creates its own tenant(s) with random ids and cleans up.
- Never share mutable fixtures between tests. Tests must pass with `--runInBand` and in parallel.

## Device simulator

`packages/test-utils/device-simulator`: N virtual devices with spool, ingest ACK handling, `boot_id`/`sequence_no`, command dedupe, MQTT and HTTP modes, fault injection (drop ACK, duplicate publish, clock skew). Used by integration, E2E and load tests.

## Definition of done for a task

Code + tests pass locally and in CI, docs updated where behaviour or contracts changed, `tasks.md` updated with what was verified and how.
