import type { TokenSet } from 'openid-client';
import { AuthService } from './auth.service';
import type { IdentityService } from '../identity/identity.service';

// tenant-access-control TC-8: tenant access never comes from token claims.
describe('AuthService.toSessionUser', () => {
  const identity = {
    resolveUser: jest
      .fn()
      .mockResolvedValue({ userId: 'user-1', status: 'active' }),
  };
  const service = new AuthService(identity as unknown as IdentityService);
  const tokenSet = (claims: Record<string, unknown>) =>
    ({ claims: () => claims }) as unknown as TokenSet;

  it('TC-8 ignores a tenant_id claim and keeps only platform realm roles', async () => {
    const user = await service.toSessionUser(
      tokenSet({
        iss: 'http://kc/realms/thingsvu',
        sub: 'sub-1',
        email: 'a@b.test',
        tenant_id: 'some-tenant',
        realm_access: {
          roles: ['platform_admin', 'tenant_admin', 'offline_access'],
        },
      }),
    );
    expect(user).toEqual({
      userId: 'user-1',
      iss: 'http://kc/realms/thingsvu',
      sub: 'sub-1',
      email: 'a@b.test',
      platformRoles: ['platform_admin'],
    });
    expect(identity.resolveUser).toHaveBeenCalledWith(
      expect.objectContaining({
        issuer: 'http://kc/realms/thingsvu',
        subject: 'sub-1',
      }),
    );
  });

  it('rejects a disabled user', async () => {
    identity.resolveUser.mockResolvedValueOnce({
      userId: 'u',
      status: 'disabled',
    });
    await expect(
      service.toSessionUser(tokenSet({ iss: 'i', sub: 's', email: 'e' })),
    ).rejects.toThrow(/disabled/);
  });
});
