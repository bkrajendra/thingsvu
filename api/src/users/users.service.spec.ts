import type { Sequelize } from 'sequelize';
import { UsersService } from './users.service';
import { KeycloakAdminService } from '../keycloak/keycloak-admin.service';
import { TenantContext } from '../tenancy/tenant-context';
import { appTestDb, createTestTenant } from '../testing/db';

describe('UsersService', () => {
  let sequelize: Sequelize;
  let service: UsersService;
  let tenantId: string;
  const keycloakAdmin = {
    createUser: jest.fn(),
    assignRealmRole: jest.fn(),
    setUserEnabled: jest.fn(),
  };

  beforeAll(async () => {
    const db = appTestDb();
    sequelize = db.sequelize;
    tenantId = await createTestTenant(sequelize);
    service = new UsersService(
      keycloakAdmin as unknown as KeycloakAdminService,
      db.tenantDb,
    );
  });

  afterEach(() => jest.clearAllMocks());

  afterAll(() => sequelize.close());

  it('creates a Keycloak user, assigns the role, and mirrors a user_profile row', async () => {
    keycloakAdmin.createUser.mockResolvedValue({ id: 'kc-sub-1' });
    keycloakAdmin.assignRealmRole.mockResolvedValue(undefined);

    const result = await TenantContext.run({ tenantId, slug: 'demo' }, () =>
      service.create({ email: 'admin@demo.test', role: 'tenant_admin' }),
    );

    expect(keycloakAdmin.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'admin@demo.test',
        tenantId,
      }),
    );
    expect(keycloakAdmin.assignRealmRole).toHaveBeenCalledWith(
      'kc-sub-1',
      'tenant_admin',
    );
    expect(result.profile.email).toBe('admin@demo.test');
    expect(result.profile.keycloakSub).toBe('kc-sub-1');
    expect(typeof result.temporaryPassword).toBe('string');
    expect(result.temporaryPassword.length).toBeGreaterThanOrEqual(12);
  });

  it('remove() disables the user in Keycloak, not just the local profile row', async () => {
    keycloakAdmin.createUser.mockResolvedValue({ id: 'kc-sub-2' });
    keycloakAdmin.assignRealmRole.mockResolvedValue(undefined);
    keycloakAdmin.setUserEnabled.mockResolvedValue(undefined);

    const profile = await TenantContext.run(
      { tenantId, slug: 'demo' },
      async () => {
        const created = await service.create({
          email: 'to-remove@demo.test',
          role: 'tenant_user',
        });
        await service.remove(created.profile.id);
        return service.findOne(created.profile.id);
      },
    );

    expect(keycloakAdmin.setUserEnabled).toHaveBeenCalledWith(
      'kc-sub-2',
      false,
    );
    expect(profile.status).toBe('disabled');
  });

  it('update() re-enables the user in Keycloak when status flips back to active', async () => {
    keycloakAdmin.createUser.mockResolvedValue({ id: 'kc-sub-3' });
    keycloakAdmin.assignRealmRole.mockResolvedValue(undefined);
    keycloakAdmin.setUserEnabled.mockResolvedValue(undefined);

    await TenantContext.run({ tenantId, slug: 'demo' }, async () => {
      const created = await service.create({
        email: 're-enable@demo.test',
        role: 'tenant_user',
      });
      await service.update(created.profile.id, { status: 'disabled' });
      await service.update(created.profile.id, { status: 'active' });
    });

    expect(keycloakAdmin.setUserEnabled).toHaveBeenNthCalledWith(
      1,
      'kc-sub-3',
      false,
    );
    expect(keycloakAdmin.setUserEnabled).toHaveBeenNthCalledWith(
      2,
      'kc-sub-3',
      true,
    );
  });
});
