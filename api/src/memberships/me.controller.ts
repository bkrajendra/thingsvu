import { Controller, Get, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import {
  MembershipsService,
  type MembershipSummary,
} from './memberships.service';

@Controller({ path: 'me', version: '1' })
export class MeController {
  constructor(private readonly memberships: MembershipsService) {}

  /** Tenants the logged-in user can open (tenant picker). */
  @Get('memberships')
  async memberships_(
    @Req() req: Request,
  ): Promise<{ memberships: MembershipSummary[] }> {
    const user = req.session?.user;
    if (!user) throw new UnauthorizedException();
    return { memberships: await this.memberships.listForUser(user.userId) };
  }
}
