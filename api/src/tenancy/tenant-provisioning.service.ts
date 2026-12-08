import { ConflictException, Injectable } from '@nestjs/common';
import { assertValidSlug } from '../common/slug.util';
import { ControlTenant } from '../database/models/control/tenant.model';

export interface ProvisionTenantInput {
  slug: string;
  name: string;
}

export interface ProvisionedTenant {
  id: string;
  slug: string;
  name: string;
  status: string;
}

/**
 * Pooled tenancy (ADR-002): a tenant is one row in app.tenants. No schema
 * or per-tenant migration is created.
 */
@Injectable()
export class TenantProvisioningService {
  async provision(input: ProvisionTenantInput): Promise<ProvisionedTenant> {
    assertValidSlug(input.slug);

    const existing = await ControlTenant.findOne({
      where: { slug: input.slug },
    });
    if (existing) {
      throw new ConflictException(`Tenant slug "${input.slug}" already exists`);
    }

    const tenant = await ControlTenant.create({
      slug: input.slug,
      name: input.name,
      status: 'active',
    });

    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      status: tenant.status,
    };
  }
}
