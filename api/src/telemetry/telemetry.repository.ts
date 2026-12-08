import { Injectable } from '@nestjs/common';
import { TenantDb } from '../database/tenant-db.service';

export interface TelemetryPoint {
  device_id: string;
  key: string;
  ts: Date;
  value_num: number | null;
  value_str: string | null;
  value_bool: boolean | null;
  value_json: unknown;
}

const COLUMNS =
  'device_id, key, ts, value_num, value_str, value_bool, value_json';

/** Reads for the current request tenant; RLS / the telemetry view scope rows. */
@Injectable()
export class TelemetryRepository {
  constructor(private readonly db: TenantDb) {}

  latest(deviceIds: string[], keys?: string[]): Promise<TelemetryPoint[]> {
    const conditions = ['device_id = ANY($1)'];
    const bind: unknown[] = [deviceIds];
    if (keys && keys.length > 0) {
      conditions.push('key = ANY($2)');
      bind.push(keys);
    }
    return this.db.run(async (transaction) => {
      const [rows] = await this.db.query(
        `SELECT ${COLUMNS} FROM app.telemetry_latest
         WHERE ${conditions.join(' AND ')}
         ORDER BY device_id, key`,
        { bind, transaction },
      );
      return rows as TelemetryPoint[];
    });
  }

  series(params: {
    deviceId: string;
    key: string;
    from: Date;
    to: Date;
  }): Promise<TelemetryPoint[]> {
    return this.db.run(async (transaction) => {
      const [rows] = await this.db.query(
        `SELECT ${COLUMNS} FROM app.telemetry
         WHERE device_id = $1 AND key = $2 AND ts BETWEEN $3 AND $4
         ORDER BY ts ASC
         LIMIT 1000`,
        {
          bind: [params.deviceId, params.key, params.from, params.to],
          transaction,
        },
      );
      return rows as TelemetryPoint[];
    });
  }
}
