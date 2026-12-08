import Redis from 'ioredis';
import type { Sequelize } from 'sequelize';
import { TenantsService } from './tenants.service';
import { TenantProvisioningService } from '../tenancy/tenant-provisioning.service';
import { TenantSelectorService } from '../tenancy/tenant-selector.service';
import { appTestDb } from '../testing/db';
import { testConfig, testRedisOptions } from '../testing/config';

describe('TenantsService', () => {
  let sequelize: Sequelize;
  let redis: Redis;
  let selector: TenantSelectorService;
  let service: TenantsService;
  const slug = `cache${Date.now().toString(36)}`;

  beforeAll(() => {
    sequelize = appTestDb().sequelize;
    redis = new Redis(testRedisOptions());
    const config = testConfig();
    selector = new TenantSelectorService(config, sequelize, redis);
    service = new TenantsService(
      new TenantProvisioningService(sequelize, config),
      selector,
    );
  });

  afterAll(async () => {
    redis.disconnect();
    await sequelize.close();
  });

  it('a suspended tenant stops resolving at once, even if it was cached', async () => {
    const tenant = await service.create({ slug, name: 'Cache Test' });
    const host = `${slug}.iotcloud.test`;
    expect((await selector.select(host, undefined))?.status).toBe('active'); // cached now

    await service.update(tenant.id, { status: 'suspended' });

    expect((await selector.select(host, undefined))?.status).toBe('suspended');
  });
});
