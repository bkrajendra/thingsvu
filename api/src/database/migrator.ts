import type { Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';
import { migrations } from './migrations';
import { APP_SCHEMA } from './migrations/types';

/**
 * Single linear migration history in app.migrations. Must run as the
 * migrator role (table owner), never as the runtime app role.
 */
export function createMigrator(sequelize: Sequelize, log = true) {
  return new Umzug({
    migrations: migrations.map((m) => ({
      name: m.name,
      up: async () => {
        await sequelize.transaction(async (transaction) => {
          await sequelize.query(m.up, { transaction });
        });
      },
    })),
    storage: new SequelizeStorage({
      sequelize,
      schema: APP_SCHEMA,
      tableName: 'migrations',
    }),
    logger: log ? console : undefined,
  });
}
