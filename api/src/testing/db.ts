import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { registerModels } from '../database/models';
import { TenantDb } from '../database/tenant-db.service';

export const TEST_DB_NAME = process.env.TEST_DB_NAME ?? 'thingsvu_test';

/** Connection as the runtime role (NOSUPERUSER, NOBYPASSRLS), like production. */
export function appSequelize(
  options: { pool?: { max: number } } = {},
): Sequelize {
  return new Sequelize(
    process.env.TEST_DATABASE_URL ??
      `postgres://thingsvu_app:${process.env.DB_PASSWORD_TEST ?? 'thingsvu_app_dev'}@localhost:5432/${TEST_DB_NAME}`,
    { logging: false, ...options },
  );
}

/** Platform table insert; app.tenants has no RLS. */
export async function createTestTenant(
  sequelize: Sequelize,
  slug?: string,
): Promise<string> {
  const id = randomUUID();
  await sequelize.query(
    `INSERT INTO app.tenants (id, slug, name, status) VALUES (:id, :slug, :name, 'active')`,
    {
      replacements: {
        id,
        slug: slug ?? `t-${id.slice(0, 8)}`,
        name: 'Test tenant',
      },
    },
  );
  return id;
}

/** Runtime-role connection with all models bound, plus a TenantDb for services. */
export function appTestDb(): { sequelize: Sequelize; tenantDb: TenantDb } {
  const sequelize = appSequelize();
  registerModels(sequelize);
  return { sequelize, tenantDb: new TenantDb(sequelize) };
}
