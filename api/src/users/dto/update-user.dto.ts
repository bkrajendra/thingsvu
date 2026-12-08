import { IsIn, IsOptional } from 'class-validator';
import { TENANT_ROLES, type TenantRole } from '../../common/roles';

/** Changes a membership in the current tenant, never the global account. */
export class UpdateUserDto {
  @IsOptional()
  @IsIn(TENANT_ROLES)
  role?: TenantRole;

  @IsOptional()
  @IsIn(['active', 'suspended'])
  status?: 'active' | 'suspended';
}
