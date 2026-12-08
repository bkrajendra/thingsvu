import { SetMetadata } from '@nestjs/common';
import type { TenantRole } from './roles';

export const ROLES_KEY = 'roles';
/** Tenant roles, checked by RolesGuard against the current membership. */
export const Roles = (...roles: TenantRole[]) => SetMetadata(ROLES_KEY, roles);

export const PLATFORM_ROLES_KEY = 'platformRoles';
/** Platform roles (Keycloak realm roles), checked by PlatformRolesGuard. */
export const PlatformRoles = (...roles: string[]) =>
  SetMetadata(PLATFORM_ROLES_KEY, roles);
