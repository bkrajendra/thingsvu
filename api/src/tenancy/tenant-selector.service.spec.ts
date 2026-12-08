import Redis from 'ioredis';
import type { Sequelize } from 'sequelize';
import { TenantProvisioningService } from './tenant-provisioning.service';
import { TenantSelectorService } from './tenant-selector.service';
import { appTestDb } from '../testing/db';
import { testConfig, testRedisOptions } from '../testing/config';

// tenant-access-control test cases TC-1, TC-2.
describe('TenantSelectorService', () => {
  let sequelize: Sequelize;
  let redis: Redis;
  let selector: TenantSelectorService;
  const slug = `sel${Date.now().toString(36)}`;
  let tenantId: string;

  beforeAll(async () => {
    sequelize = appTestDb().sequelize;
    redis = new Redis(testRedisOptions());
    const config = testConfig();
    selector = new TenantSelectorService(config, sequelize, redis);
    tenantId = (
      await new TenantProvisioningService(sequelize, config).provision({
        slug,
        name: 'Sel',
      })
    ).id;
  });

  afterAll(async () => {
    await selector.invalidate(slug, [`${slug}.iotcloud.test`]);
    redis.disconnect();
    await sequelize.close();
  });

  it('TC-1 resolves an exact registered domain, case and port normalised', async () => {
    expect(
      (await selector.select(`${slug.toUpperCase()}.IOTCLOUD.TEST`, undefined))
        ?.id,
    ).toBe(tenantId);
    expect(
      (await selector.select(`${slug}.iotcloud.test.`, undefined))?.id,
    ).toBe(tenantId);
  });

  it.each([
    (s: string) => `evil.${s}.iotcloud.test`,
    (s: string) => `${s}.iotcloud.test.evil.net`,
    (s: string) => `${s}..iotcloud.test`,
    (s: string) => `${s}.iotcloud.test/`,
    () => '127.0.0.1',
    () => '',
  ])('TC-2 does not resolve look-alike or malformed host %#', async (host) => {
    expect(await selector.select(host(slug), undefined)).toBeNull();
  });

  it('uses X-Tenant-Slug only on a platform API host', async () => {
    expect((await selector.select('api.iotcloud.test', slug))?.id).toBe(
      tenantId,
    );
    expect(await selector.select('api.iotcloud.test', 'Bad Slug')).toBeNull();
    expect(await selector.select('other.iotcloud.test', slug)).toBeNull();
  });
});
