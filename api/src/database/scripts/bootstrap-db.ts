import 'dotenv/config';
import { Sequelize } from 'sequelize';
import { bootstrapDatabase } from '../bootstrap';

// Dev and first-install only. Needs a superuser: DB_ADMIN_USER/DB_ADMIN_PASSWORD.
async function main() {
  const required = [
    'DB_ADMIN_USER',
    'DB_ADMIN_PASSWORD',
    'DB_PASSWORD',
    'DB_MIGRATOR_PASSWORD',
    'DB_NAME',
  ];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing env: ${missing.join(', ')}`);

  const admin = new Sequelize({
    dialect: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_ADMIN_USER,
    password: process.env.DB_ADMIN_PASSWORD,
    database: process.env.DB_NAME,
    logging: false,
  });
  await bootstrapDatabase(admin, {
    database: process.env.DB_NAME!,
    appPassword: process.env.DB_PASSWORD!,
    migratorPassword: process.env.DB_MIGRATOR_PASSWORD!,
  });
  await admin.close();
  console.log(
    `Bootstrapped roles, extensions and schema in ${process.env.DB_NAME}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
