import 'dotenv/config';
import { Sequelize } from 'sequelize';
import { createMigrator } from '../migrator';

// Runs as the migrator role (table owner). Never as the runtime app role.
async function main() {
  const sequelize = new Sequelize({
    dialect: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_MIGRATOR_USER ?? 'thingsvu_migrator',
    password: process.env.DB_MIGRATOR_PASSWORD,
    database: process.env.DB_NAME,
    logging: false,
  });
  const applied = await createMigrator(sequelize).up();
  console.log(
    `Applied ${applied.length} migration(s):`,
    applied.map((m) => m.name),
  );
  await sequelize.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
