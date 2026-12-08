import type { Sequelize } from 'sequelize';
import { APP_ROLE, APP_SCHEMA } from './migrations/types';

export const MIGRATOR_ROLE = 'thingsvu_migrator';

export interface BootstrapOptions {
  database: string;
  appPassword: string;
  migratorPassword: string;
}

/**
 * One-time, idempotent cluster/database setup. Needs a superuser (or the
 * managed-database admin) because it creates roles and the timescaledb
 * extension. Runtime code never runs this.
 */
export async function bootstrapDatabase(
  admin: Sequelize,
  opts: BootstrapOptions,
): Promise<void> {
  const q = (sql: string) => admin.query(sql);
  const lit = (v: string) => admin.escape(v);

  await q(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${MIGRATOR_ROLE}') THEN
        CREATE ROLE ${MIGRATOR_ROLE} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
        CREATE ROLE ${APP_ROLE} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
      END IF;
    END $$;
  `);
  await q(
    `ALTER ROLE ${MIGRATOR_ROLE} WITH PASSWORD ${lit(opts.migratorPassword)}`,
  );
  await q(`ALTER ROLE ${APP_ROLE} WITH PASSWORD ${lit(opts.appPassword)}`);

  await q('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  await q('CREATE EXTENSION IF NOT EXISTS timescaledb');

  await q(`REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
  await q(
    `CREATE SCHEMA IF NOT EXISTS ${APP_SCHEMA} AUTHORIZATION ${MIGRATOR_ROLE}`,
  );
  await q(
    `GRANT CONNECT ON DATABASE "${opts.database}" TO ${APP_ROLE}, ${MIGRATOR_ROLE}`,
  );
  await q(`GRANT USAGE ON SCHEMA ${APP_SCHEMA} TO ${APP_ROLE}`);
  await q(`
    ALTER DEFAULT PRIVILEGES FOR ROLE ${MIGRATOR_ROLE} IN SCHEMA ${APP_SCHEMA}
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_ROLE};
    ALTER DEFAULT PRIVILEGES FOR ROLE ${MIGRATOR_ROLE} IN SCHEMA ${APP_SCHEMA}
      GRANT USAGE, SELECT ON SEQUENCES TO ${APP_ROLE};
  `);
}
