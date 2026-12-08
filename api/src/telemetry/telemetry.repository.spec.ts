import type { Sequelize } from 'sequelize';
import { TelemetryRepository } from './telemetry.repository';
import type { TenantDb } from '../database/tenant-db.service';
import { TenantContext } from '../tenancy/tenant-context';
import { appTestDb, createTestTenant } from '../testing/db';

describe('TelemetryRepository', () => {
  let sequelize: Sequelize;
  let tenantDb: TenantDb;
  let repo: TelemetryRepository;
  let tenantId: string;
  let otherTenant: string;
  let deviceId: string;

  const asTenant = <T>(id: string, fn: () => Promise<T>) =>
    TenantContext.run({ tenantId: id, slug: 'test', name: 'Test' }, fn);

  beforeAll(async () => {
    const db = appTestDb();
    sequelize = db.sequelize;
    tenantDb = db.tenantDb;
    repo = new TelemetryRepository(tenantDb);
    tenantId = await createTestTenant(sequelize);
    otherTenant = await createTestTenant(sequelize);
    deviceId = await tenantDb.runAs(tenantId, async (transaction) => {
      const [rows] = await tenantDb.query(
        `INSERT INTO app.devices (tenant_id, name) VALUES ($1, 'Sensor') RETURNING id`,
        { bind: [tenantId], transaction },
      );
      const id = (rows as { id: string }[])[0].id;
      await tenantDb.query(
        `INSERT INTO app.telemetry_latest (tenant_id, device_id, key, ts, value_num) VALUES
           ($1, $2, 'temp', now(), 21.0), ($1, $2, 'humidity', now(), 55.0)`,
        { bind: [tenantId, id], transaction },
      );
      await tenantDb.query(
        `INSERT INTO app.telemetry (tenant_id, device_id, ts, key, value_num) VALUES
           ($1, $2, now() - interval '2 hours', 'temp', 20.0),
           ($1, $2, now() - interval '1 hour', 'temp', 20.5),
           ($1, $2, now(), 'temp', 21.0)`,
        { bind: [tenantId, id], transaction },
      );
      return id;
    });
  });

  afterAll(() => sequelize.close());

  it('returns latest values filtered by device and key', async () => {
    const rows = await asTenant(tenantId, () =>
      repo.latest([deviceId], ['temp']),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe('temp');
    expect(Number(rows[0].value_num)).toBe(21.0);
  });

  it('returns all keys for a device when no key filter is given', async () => {
    const rows = await asTenant(tenantId, () => repo.latest([deviceId]));
    expect(rows.map((r) => r.key).sort()).toEqual(['humidity', 'temp']);
  });

  it('returns an ascending time series within the requested window', async () => {
    const rows = await asTenant(tenantId, () =>
      repo.series({
        deviceId,
        key: 'temp',
        from: new Date(Date.now() - 3 * 3600 * 1000),
        to: new Date(),
      }),
    );
    expect(rows).toHaveLength(3);
    expect(Number(rows[0].value_num)).toBe(20.0);
    expect(Number(rows[2].value_num)).toBe(21.0);
  });

  it('returns nothing for another tenant even with the device id', async () => {
    expect(
      await asTenant(otherTenant, () => repo.latest([deviceId])),
    ).toHaveLength(0);
    const series = await asTenant(otherTenant, () =>
      repo.series({ deviceId, key: 'temp', from: new Date(0), to: new Date() }),
    );
    expect(series).toHaveLength(0);
  });
});
