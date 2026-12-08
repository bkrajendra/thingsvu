import { Injectable } from '@nestjs/common';
import { TenantDb } from '../database/tenant-db.service';
import type { DeviceAuthContext } from './device-token.guard';
import type { TelemetryPayloadDto } from './dto/telemetry-payload.dto';

interface TelemetryRow {
  ts: Date;
  key: string;
  valueNum: number | null;
  valueStr: string | null;
  valueBool: boolean | null;
  valueJson: unknown;
}

/**
 * Phase 1.1 HTTP ingest (legacy tier C). The tenant comes from the device
 * credential lookup in DeviceTokenGuard, never from the request.
 */
@Injectable()
export class IngestionService {
  constructor(private readonly db: TenantDb) {}

  async ingest(
    deviceAuth: DeviceAuthContext,
    payload: TelemetryPayloadDto,
  ): Promise<void> {
    const ts = payload.ts ? new Date(payload.ts) : new Date();
    const rows = Object.entries(payload.values).map(([key, value]) =>
      this.toRow(ts, key, value),
    );
    const { deviceId } = deviceAuth;

    await this.db.runAs(deviceAuth.tenantId, async (transaction, tenantId) => {
      for (const row of rows) {
        const bind = [
          tenantId,
          deviceId,
          row.ts,
          row.key,
          row.valueNum,
          row.valueStr,
          row.valueBool,
          row.valueJson,
        ];
        await this.db.query(
          `INSERT INTO app.telemetry (tenant_id, device_id, ts, key, value_num, value_str, value_bool, value_json)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          { bind, transaction },
        );
        await this.db.query(
          `INSERT INTO app.telemetry_latest (tenant_id, device_id, ts, key, value_num, value_str, value_bool, value_json)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (tenant_id, device_id, key) DO UPDATE SET
             ts = EXCLUDED.ts, value_num = EXCLUDED.value_num, value_str = EXCLUDED.value_str,
             value_bool = EXCLUDED.value_bool, value_json = EXCLUDED.value_json
           WHERE app.telemetry_latest.ts <= EXCLUDED.ts`,
          { bind, transaction },
        );
      }
      await this.db.query(
        `UPDATE app.devices SET last_seen_at = $1 WHERE id = $2`,
        {
          bind: [ts, deviceId],
          transaction,
        },
      );
    });
  }

  private toRow(ts: Date, key: string, value: unknown): TelemetryRow {
    const base: TelemetryRow = {
      ts,
      key,
      valueNum: null,
      valueStr: null,
      valueBool: null,
      valueJson: null,
    };
    if (typeof value === 'number') return { ...base, valueNum: value };
    if (typeof value === 'boolean') return { ...base, valueBool: value };
    if (typeof value === 'string') return { ...base, valueStr: value };
    return { ...base, valueJson: value };
  }
}
