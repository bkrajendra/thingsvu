import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import type { TenantRole } from './roles';
import { TenantContext } from '../tenancy/tenant-context';

describe('RolesGuard', () => {
  const ctx = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({}) }),
  } as unknown as ExecutionContext;
  const guardRequiring = (required: TenantRole[] | undefined) =>
    new RolesGuard({
      getAllAndOverride: () => required,
    } as unknown as Reflector);
  const withRoles = <T>(roles: TenantRole[] | undefined, fn: () => T) =>
    TenantContext.run({ tenantId: 't', slug: 's', name: 'n', roles }, fn);

  it('allows when no roles are required', () => {
    expect(
      withRoles([], () => guardRequiring(undefined).canActivate(ctx)),
    ).toBe(true);
  });

  it('allows when the membership has one of the required roles', () => {
    expect(
      withRoles(['operator'], () =>
        guardRequiring(['tenant_admin', 'operator']).canActivate(ctx),
      ),
    ).toBe(true);
  });

  it('forbids when the membership lacks the role', () => {
    expect(() =>
      withRoles(['viewer'], () =>
        guardRequiring(['tenant_admin']).canActivate(ctx),
      ),
    ).toThrow(ForbiddenException);
  });

  it('forbids when there is no membership', () => {
    expect(() =>
      withRoles(undefined, () => guardRequiring(['viewer']).canActivate(ctx)),
    ).toThrow(ForbiddenException);
  });
});
