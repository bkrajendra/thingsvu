import { TENANT_ROLES } from '../database/migrations/0004-identity';

export type TenantRole = (typeof TENANT_ROLES)[number];
export { TENANT_ROLES };

/** Roles that may change tenant configuration, devices and users. */
export const ADMIN_ROLES: TenantRole[] = ['tenant_owner', 'tenant_admin'];
/** Roles that may read operational data. */
export const READ_ROLES: TenantRole[] = [
  'tenant_owner',
  'tenant_admin',
  'site_admin',
  'operator',
  'viewer',
];
