import { Controller, Get, NotFoundException } from '@nestjs/common';
import { TenantContext } from './tenant-context';

export interface TenantBootstrap {
  slug: string;
  name: string;
  loginMethods: string[];
}

/**
 * Public, unauthenticated. Only what the login page needs; no ids, users,
 * scopes or identity-provider configuration (TAC-R6).
 */
@Controller({ path: 'public', version: '1' })
export class TenantBootstrapController {
  @Get('tenant-bootstrap')
  bootstrap(): TenantBootstrap {
    const tenant = TenantContext.get();
    if (!tenant) throw new NotFoundException('Tenant not found');
    return { slug: tenant.slug, name: tenant.name, loginMethods: ['password'] };
  }
}
