import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Sequelize } from 'sequelize';
import { DeviceTokenGuard } from './device-token.guard';
import { ControlDeviceTokenIndex } from '../database/models/control/device-token-index.model';
import { hashDeviceToken } from '../common/device-token.util';
import { appTestDb, createTestTenant } from '../testing/db';

function contextWithToken(token?: string): ExecutionContext {
  const req: { headers: Record<string, string>; deviceAuth?: unknown } = {
    headers: token ? { 'x-device-token': token } : {},
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('DeviceTokenGuard', () => {
  let sequelize: Sequelize;
  const secret = 'guard-test-secret';
  const config = { get: () => secret } as unknown as ConfigService;
  const guard = new DeviceTokenGuard(config);
  let tenantId: string;
  let deviceId: string;
  let validToken: string;

  beforeAll(async () => {
    sequelize = appTestDb().sequelize;
    tenantId = await createTestTenant(sequelize);
    deviceId = '11111111-1111-1111-1111-111111111111';
    validToken = 'plaintext-device-token';
    await ControlDeviceTokenIndex.create({
      tokenHash: hashDeviceToken(validToken, secret),
      tenantId,
      deviceId,
      credentialType: 'access_token',
    });
  });

  afterAll(() => sequelize.close());

  it('rejects a request with no token header', async () => {
    await expect(guard.canActivate(contextWithToken())).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects an unknown token', async () => {
    await expect(
      guard.canActivate(contextWithToken('not-a-real-token')),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('accepts a valid token and attaches deviceAuth to the request', async () => {
    const ctx = contextWithToken(validToken);
    const req = ctx.switchToHttp().getRequest<{ deviceAuth?: unknown }>();
    const allowed = await guard.canActivate(ctx);
    expect(allowed).toBe(true);
    expect(req.deviceAuth).toEqual({ tenantId, deviceId });
  });

  it('rejects a valid token whose tenant is suspended', async () => {
    await sequelize.query(
      `UPDATE app.tenants SET status = 'suspended' WHERE id = :tenantId`,
      { replacements: { tenantId } },
    );
    await expect(
      guard.canActivate(contextWithToken(validToken)),
    ).rejects.toThrow(UnauthorizedException);
    await sequelize.query(
      `UPDATE app.tenants SET status = 'active' WHERE id = :tenantId`,
      { replacements: { tenantId } },
    );
  });
});
