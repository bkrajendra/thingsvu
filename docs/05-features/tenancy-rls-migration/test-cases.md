# Test cases: Tenancy RLS migration

Spec: [spec.md](spec.md) · Last reviewed: 2026-12-07

Integration tests run against real PostgreSQL + TimescaleDB, connected as `thingsvu_app`. Name each test with its ID.

| ID | AC | Level | Given | When | Then |
|---|---|---|---|---|---|
| TC-1 | AC1 | integration | Rows for tenants A and B; no context set | SELECT from each tenant table | 0 rows |
| TC-2 | AC1 | integration | No context set | INSERT into `devices` | Fails with RLS violation |
| TC-3 | AC2 | integration | Context = A | SELECT/UPDATE/DELETE B's device by id | 0 rows returned/affected |
| TC-4 | AC2 | integration | Context = A | INSERT row with `tenant_id = B` | Fails `WITH CHECK` |
| TC-5 | AC3 | integration | Pool size 1; transaction with context A committed | New query on the same connection without helper | `current_setting('app.current_tenant_id', true)` is empty; 0 rows |
| TC-6 | AC4 | integration | API started with dev compose | Query `rolsuper, rolbypassrls` for `current_user` | false, false |
| TC-7 | AC6 | CI | Source file using `Device.schema('x')` | Lint | Build fails |
| TC-8 | AC6 | CI | Migration adds table with `tenant_id` and no policy | Policy check | Build fails |
| TC-9 | AC5 | e2e | Seeded demo tenant | Existing e2e suites (`auth`, app) and module specs | Pass |
| TC-10 | AC2 | integration | Composite FK | Insert `device_credentials` for A referencing B's device id | Fails FK |
| TC-11 | AC1 | integration | Telemetry rows for A and B | Range query on `app.telemetry` with context A | Only A's rows |
