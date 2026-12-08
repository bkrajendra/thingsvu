import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/sequelize';
import { QueryTypes, type Sequelize } from 'sequelize';
import { assertValidSlug } from '../common/slug.util';

export interface ProvisionTenantInput {
  slug: string;
  name: string;
}

export interface ProvisionedTenant {
  id: string;
  slug: string;
  name: string;
  status: string;
  primaryDomain: string;
}

/**
 * Pooled tenancy (ADR-002): a tenant is a row in app.tenants plus its
 * primary domain `<slug>.<TENANT_BASE_DOMAIN>` in app.tenant_domains.
 */
@Injectable()
export class TenantProvisioningService {
  constructor(
    @Inject(getConnectionToken()) private readonly sequelize: Sequelize,
    private readonly config: ConfigService,
  ) {}

  async provision(input: ProvisionTenantInput): Promise<ProvisionedTenant> {
    assertValidSlug(input.slug);
    const baseDomain = (
      this.config.get<string>('TENANT_BASE_DOMAIN') ?? 'localhost'
    ).toLowerCase();
    // Hostnames cannot contain underscores.
    const primaryDomain = `${input.slug.replace(/_/g, '-')}.${baseDomain}`;

    return this.sequelize.transaction(async (transaction) => {
      const clash = await this.sequelize.query(
        `SELECT 1 FROM app.tenants WHERE slug = :slug
         UNION ALL SELECT 1 FROM app.tenant_domains WHERE domain = :domain`,
        {
          replacements: { slug: input.slug, domain: primaryDomain },
          type: QueryTypes.SELECT,
          transaction,
        },
      );
      if (clash.length) {
        throw new ConflictException(
          `Tenant slug "${input.slug}" already exists`,
        );
      }
      const [tenant] = await this.sequelize.query<{
        id: string;
        slug: string;
        name: string;
        status: string;
      }>(
        `INSERT INTO app.tenants (slug, name, status) VALUES (:slug, :name, 'active')
         RETURNING id, slug, name, status`,
        {
          replacements: { slug: input.slug, name: input.name },
          type: QueryTypes.SELECT,
          transaction,
        },
      );
      await this.sequelize.query(
        `INSERT INTO app.tenant_domains (domain, tenant_id, status, is_primary, verified_at)
         VALUES (:domain, :tenantId, 'active', true, now())`,
        {
          replacements: { domain: primaryDomain, tenantId: tenant.id },
          transaction,
        },
      );
      return { ...tenant, primaryDomain };
    });
  }
}
