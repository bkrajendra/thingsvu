import { Module } from '@nestjs/common';
import { MembershipsModule } from '../memberships/memberships.module';
import { RedisModule } from '../redis/redis.module';
import { TenantBootstrapController } from './bootstrap.controller';
import { TenantContextMiddleware } from './tenant-context.middleware';
import { TenantMemberGuard } from './tenant-member.guard';
import { TenantProvisioningService } from './tenant-provisioning.service';
import { TenantSelectorService } from './tenant-selector.service';

@Module({
  imports: [RedisModule, MembershipsModule],
  controllers: [TenantBootstrapController],
  providers: [
    TenantProvisioningService,
    TenantSelectorService,
    TenantContextMiddleware,
    TenantMemberGuard,
  ],
  exports: [
    TenantProvisioningService,
    TenantSelectorService,
    TenantContextMiddleware,
    TenantMemberGuard,
  ],
})
export class TenancyModule {}
