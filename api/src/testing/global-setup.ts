import { Sequelize } from 'sequelize';
import { bootstrapDatabase } from '../database/bootstrap';
import { createMigrator } from '../database/migrator';
import { TEST_DB_NAME } from './db';

/**
 * Recreates the test database from the real bootstrap + migrations, so every
 * integration test runs against the production schema and RLS policies.
 */
export default async function globalSetup(): Promise<void> {
  const host = process.env.TEST_DB_HOST ?? 'localhost';
  const adminUser = process.env.TEST_DB_ADMIN_USER ?? 'postgres';
  const adminPassword = process.env.TEST_DB_ADMIN_PASSWORD ?? 'postgres';
  const appPassword = process.env.DB_PASSWORD_TEST ?? 'thingsvu_app_dev';
  const migratorPassword =
    process.env.DB_MIGRATOR_PASSWORD_TEST ?? 'thingsvu_migrator_dev';

  const server = new Sequelize({
    dialect: 'postgres',
    host,
    username: adminUser,
    password: adminPassword,
    database: 'postgres',
    logging: false,
  });
  await server.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE)`);
  await server.query(`CREATE DATABASE "${TEST_DB_NAME}"`);
  await server.close();

  const admin = new Sequelize({
    dialect: 'postgres',
    host,
    username: adminUser,
    password: adminPassword,
    database: TEST_DB_NAME,
    logging: false,
  });
  await bootstrapDatabase(admin, {
    database: TEST_DB_NAME,
    appPassword,
    migratorPassword,
  });
  await admin.close();

  const migrator = new Sequelize({
    dialect: 'postgres',
    host,
    username: 'thingsvu_migrator',
    password: migratorPassword,
    database: TEST_DB_NAME,
    logging: false,
  });
  await createMigrator(migrator, false).up();
  await migrator.close();
}
