# Backup and recovery

Status: Target · Source: spec v2.2 §19 · Last reviewed: 2026-12-07

## Scope
PostgreSQL/TimescaleDB, Keycloak DB and realm export, Mosquitto config (Dynamic Security is rebuilt by `broker-sync`), NATS config and JetStream data, firmware artifacts and manifests, CA material and keys, cluster manifests, audit data.

## Policy
- PostgreSQL: base backup + continuous WAL archiving (pgBackRest or WAL-G) to S3-compatible storage outside the VPS provider account.
- Encrypted in transit and at rest; recovery keys documented and stored separately from the backups.
- Retention: 7 daily, 4 weekly, 6 monthly (adjust per contract).
- Alert on backup job failure and WAL archive lag above 5 minutes.

## Targets (pilot, not SLAs until a timed restore proves them)
| Data | RPO | RTO |
|---|---|---|
| Tenants, identity, memberships, devices, config, commands, audit | ≤ 15 min (needs WAL archiving) | ≤ 4 h |
| Telemetry in JetStream R1 | Not protected against loss of the node disk; device spool is the safety net | ≤ 4 h |
| Signed firmware releases | 0 after second verified copy | ≤ 4 h |

With daily dumps only, the real RPO is 24 h. State the achieved RPO here after each restore test.

## Restore drill (monthly)
1. Provision a clean k3s node.
2. Restore PostgreSQL to a chosen point in time; record restore point.
3. Restore Keycloak, secrets, CA material.
4. Deploy the release that matches the restore point.
5. Start Mosquitto; let `broker-sync` reconcile; confirm a test device reconnects and gets ACKs.
6. Expire stale commands; reconcile desired and reported state before dispatch resumes.
7. Record elapsed time, data missing, fixes needed.

| Date | Restore point | RTO achieved | Data lost | Notes |
|---|---|---|---|---|
| | | | | |
