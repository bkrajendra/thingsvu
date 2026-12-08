import type { SqlMigration } from './types';

// Platform-level registry tables. No RLS: reachable only through the
// tenancy and device-auth modules (ADR-002, data-architecture.md).
export const migration0001: SqlMigration = {
  name: '0001-platform',
  up: `
    CREATE TABLE app.tenants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      slug text UNIQUE NOT NULL,
      name text NOT NULL,
      status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('provisioning', 'active', 'suspended')),
      keycloak_group_id text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE app.platform_admins (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      keycloak_sub text UNIQUE NOT NULL,
      email text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    -- Phase 1.1 legacy (tier C) token lookup. Replaced by the global
    -- device_credentials registry in the device-provisioning feature.
    CREATE TABLE app.device_token_index (
      token_hash text PRIMARY KEY,
      tenant_id uuid NOT NULL REFERENCES app.tenants(id),
      device_id uuid NOT NULL,
      credential_type text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `,
};
