import { tenantRls, type SqlMigration } from './types';

export const migration0002: SqlMigration = {
  name: '0002-tenant-tables',
  up: `
    CREATE TABLE app.user_profiles (
      tenant_id uuid NOT NULL REFERENCES app.tenants(id),
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      keycloak_sub text NOT NULL,
      email text NOT NULL,
      display_name text,
      role text NOT NULL DEFAULT 'tenant_user',
      status text NOT NULL DEFAULT 'active',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, id),
      UNIQUE (tenant_id, keycloak_sub)
    );
    ${tenantRls('user_profiles')}

    CREATE TABLE app.device_profiles (
      tenant_id uuid NOT NULL REFERENCES app.tenants(id),
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      name text NOT NULL,
      transport text NOT NULL DEFAULT 'http',
      provision_type text NOT NULL DEFAULT 'access_token',
      telemetry_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
      default_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, id)
    );
    ${tenantRls('device_profiles')}

    CREATE TABLE app.devices (
      tenant_id uuid NOT NULL REFERENCES app.tenants(id),
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      name text NOT NULL,
      device_profile_id uuid,
      label text,
      status text NOT NULL DEFAULT 'active',
      last_seen_at timestamptz,
      firmware_version text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, id),
      FOREIGN KEY (tenant_id, device_profile_id)
        REFERENCES app.device_profiles (tenant_id, id)
    );
    ${tenantRls('devices')}

    CREATE TABLE app.device_credentials (
      tenant_id uuid NOT NULL,
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      device_id uuid NOT NULL,
      credential_type text NOT NULL,
      token_hash text UNIQUE,
      mqtt_username text,
      mqtt_password_hash text,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, id),
      UNIQUE (tenant_id, device_id),
      FOREIGN KEY (tenant_id, device_id)
        REFERENCES app.devices (tenant_id, id) ON DELETE CASCADE
    );
    ${tenantRls('device_credentials')}

    CREATE TABLE app.device_tags (
      tenant_id uuid NOT NULL REFERENCES app.tenants(id),
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      name text NOT NULL,
      PRIMARY KEY (tenant_id, id),
      UNIQUE (tenant_id, name)
    );
    ${tenantRls('device_tags')}

    CREATE TABLE app.device_tag_map (
      tenant_id uuid NOT NULL,
      device_id uuid NOT NULL,
      tag_id uuid NOT NULL,
      PRIMARY KEY (tenant_id, device_id, tag_id),
      FOREIGN KEY (tenant_id, device_id)
        REFERENCES app.devices (tenant_id, id) ON DELETE CASCADE,
      FOREIGN KEY (tenant_id, tag_id)
        REFERENCES app.device_tags (tenant_id, id) ON DELETE CASCADE
    );
    ${tenantRls('device_tag_map')}

    CREATE TABLE app.device_attributes (
      tenant_id uuid NOT NULL,
      device_id uuid NOT NULL,
      scope text NOT NULL,
      key text NOT NULL,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, device_id, scope, key),
      FOREIGN KEY (tenant_id, device_id)
        REFERENCES app.devices (tenant_id, id) ON DELETE CASCADE
    );
    ${tenantRls('device_attributes')}
  `,
};
