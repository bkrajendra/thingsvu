import {
  APP_ROLE,
  CURRENT_TENANT,
  tenantRls,
  type SqlMigration,
} from './types';

export const migration0003: SqlMigration = {
  name: '0003-telemetry',
  up: `
    -- TimescaleDB columnstore (compression) refuses tables with row security,
    -- so the hypertable is isolated by a tenant-filtered view instead (ADR-013).
    -- The runtime role has no privileges on telemetry_data; it reads and
    -- writes only through app.telemetry, which filters on the same setting as
    -- the RLS policies and rejects rows for another tenant (CHECK OPTION).
    CREATE TABLE app.telemetry_data (
      tenant_id uuid NOT NULL,
      device_id uuid NOT NULL,
      ts timestamptz NOT NULL,
      key text NOT NULL,
      value_num double precision,
      value_str text,
      value_bool boolean,
      value_json jsonb,
      event_id uuid,
      sequence_no bigint,
      schema_version smallint NOT NULL DEFAULT 1,
      received_at timestamptz NOT NULL DEFAULT now(),
      quality text NOT NULL DEFAULT 'good',
      ownership_epoch integer NOT NULL DEFAULT 1
    );
    SELECT create_hypertable('app.telemetry_data', 'ts', chunk_time_interval => INTERVAL '1 day');
    CREATE INDEX telemetry_data_tenant_device_key_ts_idx
      ON app.telemetry_data (tenant_id, device_id, key, ts DESC);
    ALTER TABLE app.telemetry_data SET (
      timescaledb.compress,
      timescaledb.compress_segmentby = 'tenant_id, device_id, key',
      timescaledb.compress_orderby = 'ts DESC'
    );
    SELECT add_compression_policy('app.telemetry_data', INTERVAL '7 days');
    SELECT add_retention_policy('app.telemetry_data', INTERVAL '1 year');
    REVOKE ALL ON app.telemetry_data FROM ${APP_ROLE};

    CREATE VIEW app.telemetry WITH (security_barrier) AS
      SELECT * FROM app.telemetry_data
      WHERE tenant_id = ${CURRENT_TENANT}
      WITH CASCADED CHECK OPTION;
    REVOKE ALL ON app.telemetry FROM ${APP_ROLE};
    GRANT SELECT, INSERT ON app.telemetry TO ${APP_ROLE};

    CREATE TABLE app.telemetry_latest (
      tenant_id uuid NOT NULL,
      device_id uuid NOT NULL,
      key text NOT NULL,
      ts timestamptz NOT NULL,
      value_num double precision,
      value_str text,
      value_bool boolean,
      value_json jsonb,
      PRIMARY KEY (tenant_id, device_id, key),
      FOREIGN KEY (tenant_id, device_id)
        REFERENCES app.devices (tenant_id, id) ON DELETE CASCADE
    );
    ${tenantRls('telemetry_latest')}

    -- Consumer idempotency ledger (event-driven-design.md). Written in the
    -- same transaction as the hypertable insert.
    CREATE TABLE app.telemetry_ingest_dedupe (
      tenant_id uuid NOT NULL,
      event_id uuid NOT NULL,
      received_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, event_id)
    );
    ${tenantRls('telemetry_ingest_dedupe')}
  `,
};
