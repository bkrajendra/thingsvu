import type { Sequelize } from 'sequelize';
import { IngestionService } from './ingestion.service';
import type { TenantDb } from '../database/tenant-db.service';
import { appTestDb, createTestTenant } from '../testing/db';

describe('IngestionService', () => {
  let sequelize: Sequelize;
  let tenantDb: TenantDb;
  let service: IngestionService;
  let tenantId: string;
  let otherTenant: string;
  let deviceId: string;

  const select = <T>(tenant: string, sql: string) =>
    tenantDb.runAs(tenant, async (transaction) => {
      const [rows] = await tenantDb.query(sql, { transaction });
      return rows as T[];
    });

  beforeAll(async () => {
    const db = appTestDb();
    sequelize = db.sequelize;
    tenantDb = db.tenantDb;
    service = new IngestionService(tenantDb);
    tenantId = await createTestTenant(sequelize);
    otherTenant = await createTestTenant(sequelize);
    deviceId = await tenantDb.runAs(tenantId, async (transaction) => {
      const [rows] = await tenantDb.query(
        `INSERT INTO app.devices (tenant_id, name) VALUES ($1, 'Sensor') RETURNING id`,
        { bind: [tenantId], transaction },
      );
      return (rows as { id: string }[])[0].id;
    });
  });

  afterAll(() => sequelize.close());

  it('writes a telemetry row, upserts telemetry_latest, and updates last_seen_at', async () => {
    await service.ingest(
      { tenantId, deviceId },
      { ts: 1735689600000, values: { temp: 22.5, online: true, label: 'ok' } },
    );

    const temp = await select<{ value_num: number }>(
      tenantId,
      `SELECT value_num FROM app.telemetry WHERE key = 'temp'`,
    );
    expect(temp[0].value_num).toBe(22.5);

    const latest = await select(
      tenantId,
      `SELECT key FROM app.telemetry_latest ORDER BY key`,
    );
    expect(latest).toHaveLength(3);

    const dev = await select<{ last_seen_at: Date | null }>(
      tenantId,
      `SELECT last_seen_at FROM app.devices`,
    );
    expect(dev[0].last_seen_at).not.toBeNull();
  });

  it('does not regress telemetry_latest when an older-timestamped point arrives late', async () => {
    await service.ingest(
      { tenantId, deviceId },
      { ts: 1735689500000, values: { temp: 99 } },
    );
    const rows = await select<{ value_num: number }>(
      tenantId,
      `SELECT value_num FROM app.telemetry_latest WHERE key = 'temp'`,
    );
    expect(rows[0].value_num).toBe(22.5);
  });

  it('keeps ingested telemetry invisible to other tenants', async () => {
    expect(
      await select(otherTenant, 'SELECT 1 FROM app.telemetry'),
    ).toHaveLength(0);
    expect(
      await select(otherTenant, 'SELECT 1 FROM app.telemetry_latest'),
    ).toHaveLength(0);
  });
});
