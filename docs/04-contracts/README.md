# Contracts

Status: Accepted (v1 drafts) · Last reviewed: 2026-12-07

Everything that crosses a process or trust boundary is defined here. Code must match these contracts; change the contract first (with a version bump if breaking), then the code.

| Folder | Contents | Source of truth after implementation |
|---|---|---|
| [`device-protocols/`](device-protocols/) | MQTT topics, ACL matrix, HTTP device API, JSON Schemas for device messages | `packages/contracts/device-protocol` (schemas copied here on release) |
| [`events/`](events/) | NATS subjects, streams, consumers, event envelope | `packages/contracts/events` |
| [`api/`](api/) | REST surface and OpenAPI snapshot | Generated OpenAPI |
| [`database/`](database/) | Table inventory and RLS policy template | Migrations in `packages/database` |

Compatibility rules: [versioning-and-release](../02-engineering/versioning-and-release.md).
