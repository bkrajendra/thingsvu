import {
  CanActivate,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { TenantContext } from './tenant-context';

/** Requires a selected tenant, a logged-in user and an active membership. */
@Injectable()
export class TenantMemberGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const tenant = TenantContext.get();
    if (!tenant) throw new NotFoundException('Tenant not found');
    if (!req.session?.user) throw new UnauthorizedException();
    if (!tenant.membershipId || tenant.userId !== req.session.user.userId) {
      throw new ForbiddenException('No active membership in this tenant');
    }
    return true;
  }
}
