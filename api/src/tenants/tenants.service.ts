import { Injectable, NotFoundException } from '@nestjs/common';
import { ControlTenant } from '../database/models/control/tenant.model';
import { TenantProvisioningService } from '../tenancy/tenant-provisioning.service';
import { TenantSelectorService } from '../tenancy/tenant-selector.service';
import { TenantDomain } from '../database/models/control/tenant-domain.model';
import type { CreateTenantDto } from './dto/create-tenant.dto';
import type { UpdateTenantDto } from './dto/update-tenant.dto';

@Injectable()
export class TenantsService {
  constructor(
    private readonly provisioning: TenantProvisioningService,
    private readonly selector: TenantSelectorService,
  ) {}

  create(dto: CreateTenantDto) {
    return this.provisioning.provision(dto);
  }

  findAll() {
    return ControlTenant.findAll({ order: [['createdAt', 'ASC']] });
  }

  async findOne(id: string): Promise<ControlTenant> {
    const tenant = await ControlTenant.findByPk(id);
    if (!tenant) throw new NotFoundException(`Tenant ${id} not found`);
    return tenant;
  }

  async update(id: string, dto: UpdateTenantDto): Promise<ControlTenant> {
    const tenant = await this.findOne(id);
    if (dto.name !== undefined) tenant.name = dto.name;
    if (dto.status !== undefined) tenant.status = dto.status;
    await tenant.save();
    // TenantSelectorService caches lookups for 60 s; without invalidating,
    // a suspended tenant stays reachable for up to a minute.
    const domains = await TenantDomain.findAll({
      where: { tenantId: tenant.id },
    });
    await this.selector.invalidate(
      tenant.slug,
      domains.map((d) => d.domain),
    );
    return tenant;
  }
}
