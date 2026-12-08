import type { Sequelize } from 'sequelize';
import { ConflictException } from '@nestjs/common';
import { TenantProvisioningService } from './tenant-provisioning.service';
import { appTestDb } from '../testing/db';

describe('TenantProvisioningService', () => {
  let sequelize: Sequelize;
  const service = new TenantProvisioningService();
  const slug = `prov_${Date.now().toString(36)}`;

  beforeAll(() => {
    sequelize = appTestDb().sequelize;
  });

  afterAll(() => sequelize.close());

  it('creates an active tenant row and no per-tenant schema', async () => {
    const result = await service.provision({ slug, name: 'Prov Test' });
    expect(result.status).toBe('active');

    const [rows] = await sequelize.query(
      `SELECT count(*)::int AS count FROM pg_namespace WHERE nspname LIKE 'tenant\\_%'`,
    );
    expect((rows as Array<{ count: number }>)[0].count).toBe(0);
  });

  it('rejects a duplicate slug', async () => {
    await expect(service.provision({ slug, name: 'Again' })).rejects.toThrow(
      ConflictException,
    );
    const [rows] = await sequelize.query(
      `SELECT count(*)::int AS count FROM app.tenants WHERE slug = :slug`,
      { replacements: { slug } },
    );
    expect((rows as Array<{ count: number }>)[0].count).toBe(1);
  });

  it('rejects an invalid slug', async () => {
    await expect(
      service.provision({ slug: 'Bad-Slug', name: 'x' }),
    ).rejects.toThrow();
  });
});
