import type { Sequelize } from 'sequelize';
import { ConflictException } from '@nestjs/common';
import { TenantProvisioningService } from './tenant-provisioning.service';
import { appTestDb } from '../testing/db';
import { testConfig } from '../testing/config';

describe('TenantProvisioningService', () => {
  let sequelize: Sequelize;
  let service: TenantProvisioningService;
  const slug = `prov_${Date.now().toString(36)}`;

  beforeAll(() => {
    sequelize = appTestDb().sequelize;
    service = new TenantProvisioningService(sequelize, testConfig());
  });

  afterAll(() => sequelize.close());

  it('creates an active tenant with its primary domain and no per-tenant schema', async () => {
    const result = await service.provision({ slug, name: 'Prov Test' });
    expect(result.status).toBe('active');
    expect(result.primaryDomain).toBe(
      `${slug.replace(/_/g, '-')}.iotcloud.test`,
    );

    const [domains] = await sequelize.query(
      `SELECT domain, is_primary FROM app.tenant_domains WHERE tenant_id = :id`,
      { replacements: { id: result.id } },
    );
    expect(domains).toEqual([
      { domain: result.primaryDomain, is_primary: true },
    ]);

    const [rows] = await sequelize.query(
      `SELECT count(*)::int AS count FROM pg_namespace WHERE nspname LIKE 'tenant\\_%'`,
    );
    expect((rows as Array<{ count: number }>)[0].count).toBe(0);
  });

  it('rejects a duplicate slug', async () => {
    await expect(service.provision({ slug, name: 'Again' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejects an invalid slug', async () => {
    await expect(
      service.provision({ slug: 'Bad-Slug', name: 'x' }),
    ).rejects.toThrow();
  });
});
