import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/sequelize';
import type Redis from 'ioredis';
import { QueryTypes, type Sequelize } from 'sequelize';
import { REDIS_CLIENT } from '../redis/redis.module';

export interface SelectedTenant {
  id: string;
  slug: string;
  name: string;
  status: string;
}

const HOST_RE =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;
const SLUG_RE = /^[a-z][a-z0-9_]{1,30}$/;
export const TENANT_CACHE_TTL_SECONDS = 60;

/**
 * Turns an untrusted selector (host, or X-Tenant-Slug on a platform API host)
 * into a tenant record. Selecting a tenant grants nothing; membership is
 * checked afterwards. The host must come from req.hostname, which Express
 * only derives from X-Forwarded-Host when the peer matches TRUSTED_PROXIES.
 */
@Injectable()
export class TenantSelectorService {
  private readonly platformHosts: Set<string>;

  constructor(
    config: ConfigService,
    @Inject(getConnectionToken()) private readonly sequelize: Sequelize,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    this.platformHosts = new Set(
      (config.get<string>('PLATFORM_API_HOSTS') ?? '')
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
    );
  }

  static canonicalHost(hostname: string | undefined): string | null {
    if (!hostname) return null;
    const host = hostname.trim().toLowerCase().replace(/\.$/, '');
    return HOST_RE.test(host) ? host : null;
  }

  isPlatformHost(host: string): boolean {
    return this.platformHosts.has(host);
  }

  async select(
    hostname: string | undefined,
    slugHeader: string | string[] | undefined,
  ): Promise<SelectedTenant | null> {
    const host = TenantSelectorService.canonicalHost(hostname);
    if (!host) return null;
    if (this.isPlatformHost(host)) {
      if (typeof slugHeader !== 'string' || !SLUG_RE.test(slugHeader))
        return null;
      return this.cached(`tenant:slug:${slugHeader}`, () =>
        this.one(
          'SELECT id, slug, name, status FROM app.tenants WHERE slug = :v',
          slugHeader,
        ),
      );
    }
    return this.cached(`tenant:domain:${host}`, () =>
      this.one(
        `SELECT t.id, t.slug, t.name, t.status FROM app.tenant_domains d
         JOIN app.tenants t ON t.id = d.tenant_id
         WHERE d.domain = :v AND d.status = 'active'`,
        host,
      ),
    );
  }

  /** Drop cached lookups for a tenant (status change, domain change). */
  async invalidate(slug: string, domains: string[] = []): Promise<void> {
    await this.redis.del(
      `tenant:slug:${slug}`,
      ...domains.map((d) => `tenant:domain:${d}`),
    );
  }

  private async one(sql: string, v: string): Promise<SelectedTenant | null> {
    const rows = await this.sequelize.query<SelectedTenant>(sql, {
      replacements: { v },
      type: QueryTypes.SELECT,
    });
    return rows[0] ?? null;
  }

  private async cached(
    key: string,
    load: () => Promise<SelectedTenant | null>,
  ): Promise<SelectedTenant | null> {
    const hit = await this.redis.get(key).catch(() => null);
    if (hit) return JSON.parse(hit) as SelectedTenant;
    const value = await load();
    if (value)
      await this.redis
        .set(key, JSON.stringify(value), 'EX', TENANT_CACHE_TTL_SECONDS)
        .catch(() => undefined);
    return value;
  }
}
