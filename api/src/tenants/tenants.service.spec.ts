import type { Sequelize } from 'sequelize';
import Redis from 'ioredis';
import { TenantsService } from './tenants.service';
import { TenantProvisioningService } from '../tenancy/tenant-provisioning.service';
import { ControlTenant } from '../database/models/control/tenant.model';
import { appTestDb } from '../testing/db';

describe('TenantsService', () => {
  let sequelize: Sequelize;
  let redis: Redis;
  let service: TenantsService;
  const slug = `cache_${Date.now().toString(36)}`;

  beforeAll(() => {
    sequelize = appTestDb().sequelize;
    redis = new Redis({
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
    service = new TenantsService({} as TenantProvisioningService, redis);
  });

  afterAll(async () => {
    await redis.del(`tenant:${slug}`);
    await sequelize.close();
    redis.disconnect();
  });

  it('evicts the tenant-resolution cache entry when a tenant is updated', async () => {
    const tenant = await ControlTenant.create({
      slug,
      name: 'Cache Test',
      status: 'active',
    });
    await redis.set(
      `tenant:${slug}`,
      JSON.stringify({ id: tenant.id, status: 'active' }),
      'EX',
      60,
    );

    await service.update(tenant.id, { status: 'suspended' });

    expect(await redis.get(`tenant:${slug}`)).toBeNull();
    expect((await ControlTenant.findByPk(tenant.id))?.status).toBe('suspended');
  });
});
