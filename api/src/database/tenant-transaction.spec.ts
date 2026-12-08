import { randomUUID } from 'node:crypto';
import type { Sequelize } from 'sequelize';
import { appSequelize, createTestTenant } from '../testing/db';
import { withTenantTransaction } from './tenant-transaction';

// Test IDs map to docs/05-features/tenancy-rls-migration/test-cases.md
describe('RLS tenant isolation (tenancy-rls-migration)', () => {
  let db: Sequelize;
  let tenantA: string;
  let tenantB: string;
  let deviceB: string;

  const insertDevice = (tenantId: string, name: string) =>
    withTenantTransaction(db, tenantId, async (transaction) => {
      const id = randomUUID();
      await db.query(
        'INSERT INTO app.devices (tenant_id, id, name) VALUES (:tenantId, :id, :name)',
        { replacements: { tenantId, id, name }, transaction },
      );
      return id;
    });

  beforeAll(async () => {
    db = appSequelize({ pool: { max: 1 } });
    tenantA = await createTestTenant(db);
    tenantB = await createTestTenant(db);
    await insertDevice(tenantA, 'a-1');
    deviceB = await insertDevice(tenantB, 'b-1');
    await withTenantTransaction(db, tenantA, (transaction) =>
      db.query(
        `INSERT INTO app.telemetry (tenant_id, device_id, ts, key, value_num)
         VALUES (:tenantA, gen_random_uuid(), now(), 'temp', 1)`,
        { replacements: { tenantA }, transaction },
      ),
    );
    await withTenantTransaction(db, tenantB, (transaction) =>
      db.query(
        `INSERT INTO app.telemetry (tenant_id, device_id, ts, key, value_num)
         VALUES (:tenantB, :deviceB, now(), 'temp', 2)`,
        { replacements: { tenantB, deviceB }, transaction },
      ),
    );
  });

  afterAll(() => db.close());

  it('TC-1 returns no rows from tenant tables when no tenant is set', async () => {
    const [rows] = await db.query('SELECT id FROM app.devices');
    expect(rows).toHaveLength(0);
  });

  it('TC-2 rejects inserts when no tenant is set', async () => {
    await expect(
      db.query(
        'INSERT INTO app.devices (tenant_id, name) VALUES (:tenantA, :name)',
        { replacements: { tenantA, name: 'x' } },
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('TC-3 cannot read, update or delete another tenant rows', async () => {
    await withTenantTransaction(db, tenantA, async (transaction) => {
      const [sel] = await db.query(
        'SELECT id FROM app.devices WHERE id = :deviceB',
        {
          replacements: { deviceB },
          transaction,
        },
      );
      expect(sel).toHaveLength(0);
      const [, upd] = await db.query(
        "UPDATE app.devices SET name = 'hacked' WHERE id = :deviceB",
        {
          replacements: { deviceB },
          transaction,
        },
      );
      expect((upd as { rowCount: number }).rowCount).toBe(0);
      const [, del] = await db.query(
        'DELETE FROM app.devices WHERE id = :deviceB',
        {
          replacements: { deviceB },
          transaction,
        },
      );
      expect((del as { rowCount: number }).rowCount).toBe(0);
    });
    const name = await withTenantTransaction(
      db,
      tenantB,
      async (transaction) => {
        const [rows] = await db.query(
          'SELECT name FROM app.devices WHERE id = :deviceB',
          {
            replacements: { deviceB },
            transaction,
          },
        );
        return (rows as { name: string }[])[0].name;
      },
    );
    expect(name).toBe('b-1');
  });

  it('TC-4 rejects writing a row for another tenant', async () => {
    await expect(
      withTenantTransaction(db, tenantA, (transaction) =>
        db.query(
          'INSERT INTO app.devices (tenant_id, name) VALUES (:tenantB, :name)',
          {
            replacements: { tenantB, name: 'x' },
            transaction,
          },
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('TC-5 does not leak the tenant setting to the next use of a pooled connection', async () => {
    await withTenantTransaction(db, tenantA, (transaction) =>
      db.query('SELECT 1', { transaction }),
    );
    const [[setting]] = (await db.query(
      "SELECT current_setting('app.current_tenant_id', true) AS v",
    )) as [{ v: string | null }[], unknown];
    expect(setting.v ?? '').toBe('');
    const [rows] = await db.query('SELECT id FROM app.devices');
    expect(rows).toHaveLength(0);
  });

  it('TC-10 composite foreign keys block cross-tenant references', async () => {
    await expect(
      withTenantTransaction(db, tenantA, (transaction) =>
        db.query(
          `INSERT INTO app.device_credentials (tenant_id, device_id, credential_type)
           VALUES (:tenantA, :deviceB, 'access_token')`,
          { replacements: { tenantA, deviceB }, transaction },
        ),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it('TC-11 telemetry hypertable is filtered by tenant', async () => {
    const values = await withTenantTransaction(
      db,
      tenantA,
      async (transaction) => {
        const [rows] = await db.query('SELECT value_num FROM app.telemetry', {
          transaction,
        });
        return (rows as { value_num: number }[]).map((r) =>
          Number(r.value_num),
        );
      },
    );
    expect(values).toEqual([1]);
  });

  it('rejects a non-UUID tenant id before touching the database', async () => {
    await expect(
      withTenantTransaction(
        db,
        "x'; DROP TABLE app.devices; --",
        () => Promise.resolve(1),
      ),
    ).rejects.toThrow(/must be a UUID/);
  });
});
