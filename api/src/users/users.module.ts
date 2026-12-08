import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { KeycloakModule } from '../keycloak/keycloak.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [KeycloakModule, TenancyModule, IdentityModule, MembershipsModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
