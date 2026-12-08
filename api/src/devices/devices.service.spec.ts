import type { Sequelize } from 'sequelize';
import { DevicesService } from './devices.service';
import { TenantContext } from '../tenancy/tenant-context';
import { appTestDb, createTestTenant } from '../testing/db';

describe('DevicesService', () => {
  let sequelize: Sequelize;
  let service: DevicesService;
  let tenantA: string;
  let tenantB: string;

  beforeAll(async () => {
    const db = appTestDb();
    sequelize = db.sequelize;
    service = new DevicesService(db.tenantDb);
    tenantA = await createTestTenant(sequelize);
    tenantB = await createTestTenant(sequelize);
  });

  afterAll(() => sequelize.close());

  const asTenant = <T>(tenantId: string, fn: () => Promise<T>) =>
    TenantContext.run({ tenantId, slug: 'test', name: 'Test' }, fn);

  it('creates a device for the current tenant and finds it again', async () => {
    const device = await asTenant(tenantA, () =>
      service.create({ name: 'Sensor 1' }),
    );
    expect(device.name).toBe('Sensor 1');
    expect(device.status).toBe('active');
    expect(device.tenantId).toBe(tenantA);

    const found = await asTenant(tenantA, () => service.findOne(device.id));
    expect(found.id).toBe(device.id);
  });

  it("does not expose one tenant's device to another tenant", async () => {
    const device = await asTenant(tenantA, () =>
      service.create({ name: 'Private' }),
    );
    await expect(
      asTenant(tenantB, () => service.findOne(device.id)),
    ).rejects.toThrow(/not found/);
    const list = await asTenant(tenantB, () => service.findAll());
    expect(list.map((d) => d.id)).not.toContain(device.id);
    await expect(
      asTenant(tenantB, () => service.remove(device.id)),
    ).rejects.toThrow(/not found/);
  });

  it('removes a device', async () => {
    const device = await asTenant(tenantA, () =>
      service.create({ name: 'To delete' }),
    );
    await asTenant(tenantA, () => service.remove(device.id));
    await expect(
      asTenant(tenantA, () => service.findOne(device.id)),
    ).rejects.toThrow(/not found/);
  });
});
