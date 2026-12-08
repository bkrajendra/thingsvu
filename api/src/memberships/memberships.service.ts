import { Inject, Injectable, Logger } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/sequelize';
import type Redis from 'ioredis';
import { QueryTypes, type Sequelize, type Transaction } from 'sequelize';
import type { TenantRole } from '../common/roles';
import { TenantDb } from '../database/tenant-db.service';
import { REDIS_CLIENT } from '../redis/redis.module';

export interface ActiveMembership {
  membershipId: string;
  roles: TenantRole[];
  version: number;
}

export interface MembershipSummary {
  tenantId: string;
  slug: string;
  name: string;
  roles: TenantRole[];
}

/** Bounded by spec: membership changes take effect within 60 s at most. */
export const MEMBERSHIP_CACHE_TTL_SECONDS = 60;
const cacheKey = (tenantId: string, userId: string) =>
  `membership:${tenantId}:${userId}`;

@Injectable()
export class MembershipsService {
  private readonly logger = new Logger(MembershipsService.name);

  constructor(
    private readonly db: TenantDb,
    @Inject(getConnectionToken()) private readonly sequelize: Sequelize,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  /**
   * Active membership of userId in tenantId, or null. The lookup runs inside
   * a transaction scoped to tenantId: that scopes the query, it does not
   * grant anything; the membership row is still required.
   */
  async findActive(
    tenantId: string,
    userId: string,
  ): Promise<ActiveMembership | null> {
    const key = cacheKey(tenantId, userId);
    const cached = await this.safeGet(key);
    if (cached !== undefined) return cached;

    const membership = await this.db.runAs(tenantId, (transaction) =>
      this.loadActive(userId, transaction),
    );
    await this.safeSet(key, membership);
    return membership;
  }

  async loadActive(
    userId: string,
    transaction: Transaction,
  ): Promise<ActiveMembership | null> {
    const rows = await this.sequelize.query<{
      id: string;
      membership_version: number;
      roles: TenantRole[];
    }>(
      `SELECT m.id, m.membership_version,
              COALESCE(array_agg(r.role) FILTER (WHERE r.role IS NOT NULL), '{}') AS roles
       FROM app.tenant_memberships m
       LEFT JOIN app.membership_role_assignments r ON r.tenant_id = m.tenant_id AND r.membership_id = m.id
       WHERE m.user_id = :userId AND m.status = 'active'
       GROUP BY m.tenant_id, m.id, m.membership_version`,
      { replacements: { userId }, type: QueryTypes.SELECT, transaction },
    );
    const row = rows[0];
    return row
      ? {
          membershipId: row.id,
          roles: row.roles,
          version: row.membership_version,
        }
      : null;
  }

  /** Tenants this user can switch to (tenant picker). */
  listForUser(userId: string): Promise<MembershipSummary[]> {
    return this.sequelize
      .query<{
        tenant_id: string;
        slug: string;
        name: string;
        roles: TenantRole[];
      }>(
        'SELECT tenant_id, slug, name, roles FROM app.user_active_memberships(:userId)',
        { replacements: { userId }, type: QueryTypes.SELECT },
      )
      .then((rows) =>
        rows.map((r) => ({
          tenantId: r.tenant_id,
          slug: r.slug,
          name: r.name,
          roles: r.roles,
        })),
      );
  }

  async invalidate(tenantId: string, userId: string): Promise<void> {
    try {
      await this.redis.del(cacheKey(tenantId, userId));
    } catch (err) {
      this.logger.warn(
        `membership cache invalidation failed: ${(err as Error).message}`,
      );
    }
  }

  private async safeGet(
    key: string,
  ): Promise<ActiveMembership | null | undefined> {
    try {
      const raw = await this.redis.get(key);
      if (raw === null) return undefined;
      return JSON.parse(raw) as ActiveMembership | null;
    } catch (err) {
      this.logger.warn(
        `membership cache read failed, using database: ${(err as Error).message}`,
      );
      return undefined;
    }
  }

  private async safeSet(
    key: string,
    value: ActiveMembership | null,
  ): Promise<void> {
    try {
      await this.redis.set(
        key,
        JSON.stringify(value),
        'EX',
        MEMBERSHIP_CACHE_TTL_SECONDS,
      );
    } catch (err) {
      this.logger.warn(
        `membership cache write failed: ${(err as Error).message}`,
      );
    }
  }
}
