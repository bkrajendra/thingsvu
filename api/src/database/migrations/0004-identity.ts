/* eslint-disable no-restricted-syntax -- pins search_path on a SECURITY DEFINER function (required hardening), not a session switch */
import { APP_ROLE, tenantRls, type SqlMigration } from './types';

export const TENANT_ROLES = [
  'tenant_owner',
  'tenant_admin',
  'site_admin',
  'operator',
  'viewer',
  'integrator',
] as const;

const roleList = TENANT_ROLES.map((r) => `'${r}'`).join(', ');

/**
 * tenant-access-control: app-owned identity and membership (ADR-007).
 * users, user_identities and tenant_domains are platform tables; memberships
 * and role assignments are tenant-owned with RLS. Phase 1.1 user_profiles
 * rows are backfilled, then the table is dropped. Backfilled identities use
 * issuer 'legacy:keycloak' and are re-keyed to the real issuer on first login.
 */
export const migration0004: SqlMigration = {
  name: '0004-identity',

  up: `
    CREATE TABLE app.users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL,
      display_name text,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE app.user_identities (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
      issuer text NOT NULL,
      subject text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (issuer, subject)
    );

    CREATE TABLE app.tenant_domains (
      domain text PRIMARY KEY CHECK (domain = lower(domain) AND domain !~ '[^a-z0-9.-]'),
      tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'disabled')),
      is_primary boolean NOT NULL DEFAULT false,
      verified_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX tenant_domains_one_primary ON app.tenant_domains (tenant_id) WHERE is_primary;

    CREATE TABLE app.tenant_memberships (
      tenant_id uuid NOT NULL REFERENCES app.tenants(id),
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES app.users(id),
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      membership_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, id),
      UNIQUE (tenant_id, user_id)
    );
    ${tenantRls('tenant_memberships')}

    CREATE TABLE app.membership_role_assignments (
      tenant_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      role text NOT NULL CHECK (role IN (${roleList})),
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, membership_id, role),
      FOREIGN KEY (tenant_id, membership_id)
        REFERENCES app.tenant_memberships (tenant_id, id) ON DELETE CASCADE
    );
    ${tenantRls('membership_role_assignments')}

    CREATE TABLE app.resource_memberships (
      tenant_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      resource_type text NOT NULL CHECK (resource_type IN ('site', 'zone', 'gateway', 'device')),
      resource_id uuid NOT NULL,
      role text NOT NULL CHECK (role IN (${roleList})),
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, membership_id, resource_type, resource_id),
      FOREIGN KEY (tenant_id, membership_id)
        REFERENCES app.tenant_memberships (tenant_id, id) ON DELETE CASCADE
    );
    ${tenantRls('resource_memberships')}

    -- Backfill from Phase 1.1 user_profiles, one tenant at a time so FORCE
    -- RLS lets the migrator see each tenant's rows.
    DO $$
    DECLARE t record;
    BEGIN
      FOR t IN SELECT id FROM app.tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        INSERT INTO app.users (email, display_name, status)
          SELECT p.email, p.display_name, 'active' FROM app.user_profiles p
          WHERE NOT EXISTS (SELECT 1 FROM app.user_identities i
                            WHERE i.issuer = 'legacy:keycloak' AND i.subject = p.keycloak_sub);
        INSERT INTO app.user_identities (user_id, issuer, subject)
          SELECT u.id, 'legacy:keycloak', p.keycloak_sub FROM app.user_profiles p
          JOIN LATERAL (SELECT id FROM app.users WHERE email = p.email ORDER BY created_at DESC LIMIT 1) u ON true
          ON CONFLICT (issuer, subject) DO NOTHING;
        INSERT INTO app.tenant_memberships (tenant_id, user_id, status)
          SELECT p.tenant_id, i.user_id,
                 CASE WHEN p.status = 'active' THEN 'active' ELSE 'suspended' END
          FROM app.user_profiles p
          JOIN app.user_identities i ON i.issuer = 'legacy:keycloak' AND i.subject = p.keycloak_sub;
        INSERT INTO app.membership_role_assignments (tenant_id, membership_id, role)
          SELECT m.tenant_id, m.id,
                 CASE WHEN p.role = 'tenant_admin' THEN 'tenant_admin' ELSE 'operator' END
          FROM app.user_profiles p
          JOIN app.user_identities i ON i.issuer = 'legacy:keycloak' AND i.subject = p.keycloak_sub
          JOIN app.tenant_memberships m ON m.tenant_id = p.tenant_id AND m.user_id = i.user_id;
      END LOOP;
      PERFORM set_config('app.current_tenant_id', '', true);
    END $$;
    DROP TABLE app.user_profiles;

    -- The one sanctioned cross-tenant read: a user's own active memberships,
    -- for the tenant picker. Runs as the BYPASSRLS reader role.
    CREATE FUNCTION app.user_active_memberships(p_user_id uuid)
      RETURNS TABLE (tenant_id uuid, slug text, name text, roles text[])
      LANGUAGE sql STABLE SECURITY DEFINER
      SET search_path = pg_catalog, pg_temp
    AS $fn$
      SELECT t.id, t.slug, t.name,
             COALESCE(array_agg(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL), '{}')
      FROM app.tenant_memberships m
      JOIN app.tenants t ON t.id = m.tenant_id AND t.status = 'active'
      LEFT JOIN app.membership_role_assignments r
        ON r.tenant_id = m.tenant_id AND r.membership_id = m.id
      WHERE m.user_id = p_user_id AND m.status = 'active'
      GROUP BY t.id, t.slug, t.name
      ORDER BY t.name
    $fn$;
    GRANT SELECT ON app.tenant_memberships, app.membership_role_assignments, app.tenants
      TO thingsvu_rls_reader;
    -- A new owner needs CREATE on the schema at the moment of the change only.
    GRANT CREATE ON SCHEMA app TO thingsvu_rls_reader;
    ALTER FUNCTION app.user_active_memberships(uuid) OWNER TO thingsvu_rls_reader;
    REVOKE CREATE ON SCHEMA app FROM thingsvu_rls_reader;
    REVOKE ALL ON FUNCTION app.user_active_memberships(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app.user_active_memberships(uuid) TO ${APP_ROLE};
  `,
};
