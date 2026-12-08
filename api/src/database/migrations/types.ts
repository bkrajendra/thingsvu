export interface SqlMigration {
  name: string;
  up: string;
}

export const APP_SCHEMA = 'app';
export const APP_ROLE = 'thingsvu_app';

export const CURRENT_TENANT = `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`;

/**
 * RLS for a tenant-owned table, per docs/04-contracts/database/rls-policy-template.sql.
 * Every migration that creates a table with a tenant_id column must call this.
 */
export function tenantRls(table: string): string {
  return `
    ALTER TABLE app.${table} ENABLE ROW LEVEL SECURITY;
    ALTER TABLE app.${table} FORCE ROW LEVEL SECURITY;
    CREATE POLICY ${table}_tenant_isolation ON app.${table}
      USING (tenant_id = ${CURRENT_TENANT})
      WITH CHECK (tenant_id = ${CURRENT_TENANT});
  `;
}
