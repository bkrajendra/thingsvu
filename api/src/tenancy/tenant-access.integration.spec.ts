import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/sequelize';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Sequelize } from 'sequelize';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { MembershipsService } from '../memberships/memberships.service';
import { TenantDb } from '../database/tenant-db.service';
import { REDIS_CLIENT } from '../redis/redis.module';
import { IdentityService } from '../identity/identity.service';
import { TenantBootstrapController } from './bootstrap.controller';
import { TenantContext } from './tenant-context';
import { TenantContextMiddleware } from './tenant-context.middleware';
import { TenantMemberGuard } from './tenant-member.guard';
import { TenantProvisioningService } from './tenant-provisioning.service';
import { TenantSelectorService } from './tenant-selector.service';
import { appTestDb } from '../testing/db';
import { testConfig, testRedisOptions } from '../testing/config';

@Controller('probe')
@UseGuards(TenantMemberGuard, RolesGuard)
class ProbeController {
  @Get()
  @Roles('viewer', 'tenant_admin')
  read() {
    return TenantContext.getOrThrow();
  }

  @Post()
  @Roles('tenant_admin')
  write(@Body() body: { tenant_id?: string }) {
    return {
      tenantId: TenantContext.getOrThrow().tenantId,
      ignored: body.tenant_id,
    };
  }
}

/**
 * tenant-access-control TC-3..TC-7, TC-9 through real HTTP, middleware,
 * guards, Postgres (as thingsvu_app) and Redis. The test session is set from
 * an x-test-user header in place of the Redis session store.
 */
describe('Tenant access chain (HTTP)', () => {
  let app: INestApplication;
  let sequelize: Sequelize;
  let redis: Redis;
  let memberships: MembershipsService;
  let tenantDb: TenantDb;
  const n = Date.now().toString(36);
  const hostA = `a${n}.iotcloud.test`;
  const hostB = `b${n}.iotcloud.test`;
  let tenantA: string;
  let tenantB: string;
  let alice: string; // admin in A, viewer in B
  let bob: string; // member of A only, as viewer

  const addMember = (tenantId: string, userId: string, role: string) =>
    tenantDb.runAs(tenantId, async (transaction) => {
      const [m] = await tenantDb.select<{ id: string }>(
        `INSERT INTO app.tenant_memberships (tenant_id, user_id) VALUES (:tenantId, :userId) RETURNING id`,
        { replacements: { tenantId, userId }, transaction },
      );
      await tenantDb.query(
        `INSERT INTO app.membership_role_assignments (tenant_id, membership_id, role) VALUES (:tenantId, :id, :role)`,
        { replacements: { tenantId, id: m.id, role }, transaction },
      );
      return m.id;
    });

  beforeAll(async () => {
    const db = appTestDb();
    sequelize = db.sequelize;
    tenantDb = db.tenantDb;
    redis = new Redis(testRedisOptions());
    const config = testConfig();

    const prov = new TenantProvisioningService(sequelize, config);
    tenantA = (await prov.provision({ slug: `a${n}`, name: 'Tenant A' })).id;
    tenantB = (await prov.provision({ slug: `b${n}`, name: 'Tenant B' })).id;
    const identity = new IdentityService(sequelize);
    alice = (
      await identity.resolveUser({
        issuer: 'i',
        subject: `alice-${n}`,
        email: 'alice@x.test',
      })
    ).userId;
    bob = (
      await identity.resolveUser({
        issuer: 'i',
        subject: `bob-${n}`,
        email: 'bob@x.test',
      })
    ).userId;
    await addMember(tenantA, alice, 'tenant_admin');
    await addMember(tenantB, alice, 'viewer');
    await addMember(tenantA, bob, 'viewer');

    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController, TenantBootstrapController],
      providers: [
        TenantSelectorService,
        MembershipsService,
        TenantContextMiddleware,
        TenantMemberGuard,
        { provide: TenantDb, useValue: tenantDb },
        { provide: getConnectionToken(), useValue: sequelize },
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    memberships = moduleRef.get(MembershipsService);

    app = moduleRef.createNestApplication();
    app.use(
      (
        req: { headers: Record<string, string>; session?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        const userId = req.headers['x-test-user'];
        req.session = userId ? { user: { userId } } : {};
        next();
      },
    );
    const mw = moduleRef.get(TenantContextMiddleware);
    app.use((req: never, res: never, next: (err?: unknown) => void) => {
      mw.use(req, res, next).catch(next);
    });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    redis.disconnect();
    await sequelize.close();
  });

  const get = (host: string, user?: string) => {
    const r = request(app.getHttpServer() as App)
      .get('/probe')
      .set('Host', host);
    return user ? r.set('x-test-user', user) : r;
  };

  it('allows a member with a permitted role, scoped to the host tenant', async () => {
    const res = await get(hostA, alice).expect(200);
    expect(res.body).toMatchObject({
      tenantId: tenantA,
      roles: ['tenant_admin'],
    });
  });

  it('TC-4 returns 403 for a logged-in user without membership in the host tenant', async () => {
    await get(hostB, bob).expect(403);
  });

  it('returns 401 without a session and 404 for an unknown host', async () => {
    await get(hostA).expect(401);
    await get(`zz${n}.iotcloud.test`, alice).expect(404);
  });

  it('TC-6 one user works in both tenants with that tenant role each', async () => {
    expect(
      ((await get(hostA, alice).expect(200)).body as { tenantId: string })
        .tenantId,
    ).toBe(tenantA);
    const b = await get(hostB, alice).expect(200);
    expect(b.body).toMatchObject({ tenantId: tenantB, roles: ['viewer'] });
    await request(app.getHttpServer() as App)
      .post('/probe')
      .set('Host', hostB)
      .set('x-test-user', alice)
      .expect(403);
  });

  it('TC-7 a tenant_id in the body never changes the tenant', async () => {
    const res = await request(app.getHttpServer() as App)
      .post('/probe')
      .set('Host', hostA)
      .set('x-test-user', alice)
      .send({ tenant_id: tenantB })
      .expect(201);
    expect((res.body as { tenantId: string }).tenantId).toBe(tenantA);
  });

  it('TC-3 X-Forwarded-Host from an untrusted peer is ignored', async () => {
    const res = await get(hostA, alice)
      .set('X-Forwarded-Host', hostB)
      .expect(200);
    expect((res.body as { tenantId: string }).tenantId).toBe(tenantA);
  });

  it('TC-5 a suspended membership is refused on the next request', async () => {
    await get(hostA, bob).expect(200);
    await tenantDb.runAs(tenantA, (transaction) =>
      tenantDb.query(
        `UPDATE app.tenant_memberships SET status = 'suspended' WHERE user_id = :bob`,
        {
          replacements: { bob },
          transaction,
        },
      ),
    );
    await memberships.invalidate(tenantA, bob);
    await get(hostA, bob).expect(403);
  });

  it('TC-9 bootstrap returns only public tenant metadata', async () => {
    const res = await request(app.getHttpServer() as App)
      .get('/public/tenant-bootstrap')
      .set('Host', hostA)
      .expect(200);
    expect(res.body).toEqual({
      slug: `a${n}`,
      name: 'Tenant A',
      loginMethods: ['password'],
    });
  });
});
