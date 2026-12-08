import type { Sequelize } from 'sequelize';
import { appSequelize } from '../testing/db';

// Platform registry tables: carry tenant_id but are looked up across tenants
// by the tenancy and device-auth modules only (data-architecture.md).
const PLATFORM_TABLES = ['device_token_index', 'tenant_domains'];

// Tables isolated by a tenant-filtered view instead of RLS (ADR-013).
const VIEW_PROTECTED = ['telemetry_data'];

// TC-6 and TC-8: runtime role privileges and RLS coverage of the migrated schema.
describe('Database security invariants', () => {
  let db: Sequelize;
  beforeAll(() => {
    db = appSequelize();
  });
  afterAll(() => db.close());

  it('TC-6 runtime role is not superuser and cannot bypass RLS', async () => {
    const [[role]] = (await db.query(
      'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
    )) as [{ rolsuper: boolean; rolbypassrls: boolean }[], unknown];
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('TC-6 runtime role owns no tables in the app schema', async () => {
    const [rows] = await db.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND pg_get_userbyid(c.relowner) = current_user`,
    );
    expect(rows).toEqual([]);
  });

  it('TC-8 every app table with tenant_id has forced RLS and a policy', async () => {
    const [rows] = await db.query(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity,
             EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid) AS has_policy
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
      WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p')
        AND c.relname NOT IN (${PLATFORM_TABLES.map((t) => `'${t}'`).join(', ')}, ${VIEW_PROTECTED.map((t) => `'${t}'`).join(', ')})
    `);
    const unprotected = (
      rows as {
        relname: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
        has_policy: boolean;
      }[]
    )
      .filter(
        (r) => !(r.relrowsecurity && r.relforcerowsecurity && r.has_policy),
      )
      .map((r) => r.relname);
    expect(rows.length).toBeGreaterThan(5);
    expect(unprotected).toEqual([]);
  });

  it('TC-8 view-protected tables are not directly accessible to the runtime role', async () => {
    for (const table of VIEW_PROTECTED) {
      const [[priv]] = (await db.query(
        `SELECT has_table_privilege(current_user, 'app.' || :table, 'SELECT,INSERT,UPDATE,DELETE') AS any`,
        { replacements: { table } },
      )) as [{ any: boolean }[], unknown];
      expect({ table, any: priv.any }).toEqual({ table, any: false });
    }
  });
});
