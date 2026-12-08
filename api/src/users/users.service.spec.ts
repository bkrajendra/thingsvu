import Redis from 'ioredis';
import type { Sequelize } from 'sequelize';
import { UsersService } from './users.service';
import { IdentityService } from '../identity/identity.service';
import type { KeycloakAdminService } from '../keycloak/keycloak-admin.service';
import { MembershipsService } from '../memberships/memberships.service';
import { TenantContext } from '../tenancy/tenant-context';
import { appTestDb, createTestTenant } from '../testing/db';
import { testConfig, testRedisOptions } from '../testing/config';

describe('UsersService (tenant members)', () => {
  let sequelize: Sequelize;
  let redis: Redis;
  let service: UsersService;
  let memberships: MembershipsService;
  let tenantA: string;
  let tenantB: string;
  const n = Date.now().toString(36);
  let kcSeq = 0;
  const keycloakAdmin = {
    findUserByEmail: jest.fn().mockResolvedValue(null),
    createUser: jest
      .fn()
      .mockImplementation(() => Promise.resolve({ id: `kc-${n}-${++kcSeq}` })),
    setUserEnabled: jest.fn(),
  };
  const as = <T>(tenantId: string, fn: () => Promise<T>) =>
    TenantContext.run({ tenantId, slug: 't', name: 'T' }, fn);

  beforeAll(async () => {
    const db = appTestDb();
    sequelize = db.sequelize;
    redis = new Redis(testRedisOptions());
    memberships = new MembershipsService(db.tenantDb, sequelize, redis);
    service = new UsersService(
      keycloakAdmin as unknown as KeycloakAdminService,
      new IdentityService(sequelize),
      memberships,
      db.tenantDb,
      testConfig(),
    );
    tenantA = await createTestTenant(sequelize);
    tenantB = await createTestTenant(sequelize);
  });

  afterEach(() => jest.clearAllMocks());
  afterAll(async () => {
    redis.disconnect();
    await sequelize.close();
  });

  it('creates an account when the email is new and adds a membership with the role', async () => {
    const { member, temporaryPassword } = await as(tenantA, () =>
      service.create({ email: `new-${n}@x.test`, role: 'tenant_admin' }),
    );
    expect(member.roles).toEqual(['tenant_admin']);
    expect(member.status).toBe('active');
    expect(temporaryPassword?.length).toBeGreaterThanOrEqual(12);
    expect(keycloakAdmin.createUser).toHaveBeenCalledWith(
      expect.not.objectContaining({ tenantId: expect.anything() as unknown }),
    );
  });

  it('TC-6 adds an existing account to a second tenant without a new password', async () => {
    const email = `multi-${n}@x.test`;
    const first = await as(tenantA, () =>
      service.create({ email, role: 'operator' }),
    );
    keycloakAdmin.findUserByEmail.mockResolvedValueOnce({
      id: `kc-${n}-${kcSeq}`,
    });
    const second = await as(tenantB, () =>
      service.create({ email, role: 'viewer' }),
    );
    expect(second.temporaryPassword).toBeUndefined();
    expect(second.member.userId).toBe(first.member.userId);

    const list = await memberships.listForUser(first.member.userId);
    expect(list.map((m) => m.tenantId).sort()).toEqual(
      [tenantA, tenantB].sort(),
    );
  });

  it('rejects adding the same person twice to one tenant', async () => {
    const email = `dup-${n}@x.test`;
    await as(tenantA, () => service.create({ email, role: 'viewer' }));
    keycloakAdmin.findUserByEmail.mockResolvedValueOnce({
      id: `kc-${n}-${kcSeq}`,
    });
    await expect(
      as(tenantA, () => service.create({ email, role: 'viewer' })),
    ).rejects.toThrow(/already a member/);
  });

  it('TC-5 suspending a membership takes effect at once and never disables the account', async () => {
    const { member } = await as(tenantA, () =>
      service.create({ email: `susp-${n}@x.test`, role: 'operator' }),
    );
    expect(await memberships.findActive(tenantA, member.userId)).not.toBeNull(); // now cached
    await as(tenantA, () => service.remove(member.userId));
    expect(await memberships.findActive(tenantA, member.userId)).toBeNull();
    expect(keycloakAdmin.setUserEnabled).not.toHaveBeenCalled();
  });

  it('changes the role and bumps the membership version', async () => {
    const { member } = await as(tenantA, () =>
      service.create({ email: `role-${n}@x.test`, role: 'viewer' }),
    );
    const before = await memberships.findActive(tenantA, member.userId);
    const updated = await as(tenantA, () =>
      service.update(member.userId, { role: 'site_admin' }),
    );
    expect(updated.roles).toEqual(['site_admin']);
    const after = await memberships.findActive(tenantA, member.userId);
    expect(after!.version).toBe(before!.version + 1);
    expect(after!.roles).toEqual(['site_admin']);
  });

  it("TC-10 does not list or modify another tenant's members", async () => {
    const { member } = await as(tenantA, () =>
      service.create({ email: `iso-${n}@x.test`, role: 'viewer' }),
    );
    const listB = await as(tenantB, () => service.findAll());
    expect(listB.map((m) => m.userId)).not.toContain(member.userId);
    await expect(
      as(tenantB, () =>
        service.update(member.userId, { role: 'tenant_owner' }),
      ),
    ).rejects.toThrow(/not found/);
  });
});
