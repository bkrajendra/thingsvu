import { ConfigService } from '@nestjs/config';
import type { Sequelize } from 'sequelize';
import { DeviceCredentialsService } from './device-credentials.service';
import { DevicesService } from './devices.service';
import { ControlDeviceTokenIndex } from '../database/models/control/device-token-index.model';
import { hashDeviceToken } from '../common/device-token.util';
import { TenantContext } from '../tenancy/tenant-context';
import { appTestDb, createTestTenant } from '../testing/db';

describe('DeviceCredentialsService', () => {
  const secret = 'cred-test-secret';
  let sequelize: Sequelize;
  let service: DeviceCredentialsService;
  let devices: DevicesService;
  let tenantId: string;
  let otherTenant: string;
  let deviceId: string;

  const asTenant = <T>(id: string, fn: () => Promise<T>) =>
    TenantContext.run({ tenantId: id, slug: 'test', name: 'Test' }, fn);

  beforeAll(async () => {
    const db = appTestDb();
    sequelize = db.sequelize;
    devices = new DevicesService(db.tenantDb);
    service = new DeviceCredentialsService(
      { get: () => secret } as unknown as ConfigService,
      devices,
      db.tenantDb,
    );
    tenantId = await createTestTenant(sequelize);
    otherTenant = await createTestTenant(sequelize);
    deviceId = (
      await asTenant(tenantId, () => devices.create({ name: 'cred device' }))
    ).id;
  });

  afterAll(() => sequelize.close());

  it('issues a token, stores only its hash, and indexes it for device auth', async () => {
    const { token, credential } = await asTenant(tenantId, () =>
      service.issueAccessToken(deviceId),
    );

    expect(credential.tokenHash).toBe(hashDeviceToken(token, secret));
    expect(credential.tokenHash).not.toBe(token);

    const indexRow = await ControlDeviceTokenIndex.findByPk(
      hashDeviceToken(token, secret),
    );
    expect(indexRow?.deviceId).toBe(deviceId);
    expect(indexRow?.tenantId).toBe(tenantId);
  });

  it('rotating the token removes the old index entry', async () => {
    const first = await asTenant(tenantId, () =>
      service.issueAccessToken(deviceId),
    );
    const second = await asTenant(tenantId, () =>
      service.issueAccessToken(deviceId),
    );

    expect(
      await ControlDeviceTokenIndex.findByPk(
        hashDeviceToken(first.token, secret),
      ),
    ).toBeNull();
    expect(
      (
        await ControlDeviceTokenIndex.findByPk(
          hashDeviceToken(second.token, secret),
        )
      )?.deviceId,
    ).toBe(deviceId);
    const meta = await asTenant(tenantId, () => service.getMetadata(deviceId));
    expect(meta?.credentialType).toBe('access_token');
  });

  it("cannot issue a token for another tenant's device", async () => {
    await expect(
      asTenant(otherTenant, () => service.issueAccessToken(deviceId)),
    ).rejects.toThrow(/not found/);
    expect(
      await asTenant(otherTenant, () => service.getMetadata(deviceId)),
    ).toBeNull();
  });
});
