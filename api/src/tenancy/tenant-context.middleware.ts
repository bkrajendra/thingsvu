import { Injectable, NestMiddleware, NotFoundException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MembershipsService } from '../memberships/memberships.service';
import { TenantContext } from './tenant-context';
import { TenantSelectorService } from './tenant-selector.service';

/**
 * Selector -> tenant status -> (if logged in) membership -> TenantContext.
 * Runs as middleware because AsyncLocalStorage needs to wrap next().
 * Authorization is enforced by TenantMemberGuard + RolesGuard on routes.
 */
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  constructor(
    private readonly selector: TenantSelectorService,
    private readonly memberships: MembershipsService,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const tenant = await this.selector.select(
      req.hostname,
      req.headers['x-tenant-slug'],
    );
    if (!tenant) {
      next();
      return;
    }
    if (tenant.status !== 'active') {
      // Same answer as an unknown tenant: do not reveal that it exists.
      throw new NotFoundException('Tenant not found');
    }

    const userId = req.session?.user?.userId;
    const membership = userId
      ? await this.memberships.findActive(tenant.id, userId)
      : null;

    TenantContext.run(
      {
        tenantId: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
        ...(userId && membership
          ? {
              userId,
              membershipId: membership.membershipId,
              roles: membership.roles,
              membershipVersion: membership.version,
            }
          : {}),
      },
      () => next(),
    );
  }
}
