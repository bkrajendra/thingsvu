-- Apply to every tenant-owned table in the same migration that creates it.
-- Replace <table>.
ALTER TABLE app.<table> ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.<table> FORCE ROW LEVEL SECURITY;

CREATE POLICY <table>_tenant_isolation ON app.<table>
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON app.<table> TO thingsvu_app;

-- Runtime roles (created once):
-- CREATE ROLE thingsvu_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
-- Tables are owned by thingsvu_migrator, never by runtime roles.
