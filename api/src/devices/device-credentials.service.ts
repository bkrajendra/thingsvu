import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { hashDeviceToken } from '../common/device-token.util';
import { DeviceCredential } from '../database/models/tenant/device-credential.model';
import { ControlDeviceTokenIndex } from '../database/models/control/device-token-index.model';
import { TenantDb } from '../database/tenant-db.service';
import { DevicesService } from './devices.service';

@Injectable()
export class DeviceCredentialsService {
  constructor(
    private readonly config: ConfigService,
    private readonly devicesService: DevicesService,
    private readonly db: TenantDb,
  ) {}

  async issueAccessToken(
    deviceId: string,
  ): Promise<{ token: string; credential: DeviceCredential }> {
    const token = randomBytes(24).toString('base64url');
    const tokenHash = hashDeviceToken(
      token,
      this.config.get<string>('DEVICE_TOKEN_HASH_SECRET')!,
    );

    const credential = await this.db.run(async (transaction, tenantId) => {
      await this.devicesService.findOneIn(deviceId, transaction);
      const existing = await DeviceCredential.findOne({
        where: { deviceId },
        transaction,
      });
      if (existing) {
        await ControlDeviceTokenIndex.destroy({
          where: { tokenHash: existing.tokenHash as string },
          transaction,
        });
        await existing.destroy({ transaction });
      }

      const created = await DeviceCredential.create(
        { tenantId, deviceId, credentialType: 'access_token', tokenHash },
        { transaction },
      );
      await ControlDeviceTokenIndex.create(
        { tokenHash, tenantId, deviceId, credentialType: 'access_token' },
        { transaction },
      );
      return created;
    });

    return { token, credential };
  }

  getMetadata(
    deviceId: string,
  ): Promise<{ credentialType: string; createdAt: Date } | null> {
    return this.db.run(async (transaction) => {
      const credential = await DeviceCredential.findOne({
        where: { deviceId },
        transaction,
      });
      if (!credential) return null;
      return {
        credentialType: credential.credentialType,
        createdAt: credential.get('createdAt') as Date,
      };
    });
  }
}
