import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PLATFORM_ROLES_KEY } from './roles.decorator';

/**
 * Platform staff roles (for example platform_admin) are Keycloak realm roles
 * captured at login. Support access workflow replaces this in Phase 2.
 */
@Injectable()
export class PlatformRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      PLATFORM_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const user = req.session?.user;
    if (!user) throw new UnauthorizedException();
    if (!user.platformRoles.some((r) => required.includes(r))) {
      throw new ForbiddenException(
        `Requires one of platform roles: ${required.join(', ')}`,
      );
    }
    return true;
  }
}
