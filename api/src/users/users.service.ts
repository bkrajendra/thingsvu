import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Transaction } from 'sequelize';
import { KeycloakAdminService } from '../keycloak/keycloak-admin.service';
import { UserProfile } from '../database/models/tenant/user-profile.model';
import { TenantDb } from '../database/tenant-db.service';
import { TenantContext } from '../tenancy/tenant-context';
import type { CreateUserDto } from './dto/create-user.dto';
import type { UpdateUserDto } from './dto/update-user.dto';

function generateTemporaryPassword(): string {
  return randomBytes(12).toString('base64url');
}

@Injectable()
export class UsersService {
  constructor(
    private readonly keycloakAdmin: KeycloakAdminService,
    private readonly db: TenantDb,
  ) {}

  async create(
    dto: CreateUserDto,
  ): Promise<{ profile: UserProfile; temporaryPassword: string }> {
    const { tenantId } = TenantContext.getOrThrow();
    const temporaryPassword = generateTemporaryPassword();

    // Keycloak calls stay outside the DB transaction (no network I/O while
    // holding a transaction open).
    const kcUser = await this.keycloakAdmin.createUser({
      email: dto.email,
      tenantId,
      temporaryPassword,
    });
    await this.keycloakAdmin.assignRealmRole(kcUser.id, dto.role);

    const profile = await this.db.run((transaction) =>
      UserProfile.create(
        {
          tenantId,
          keycloakSub: kcUser.id,
          email: dto.email,
          displayName: dto.displayName ?? null,
          role: dto.role,
          status: 'active',
        },
        { transaction },
      ),
    );

    return { profile, temporaryPassword };
  }

  findAll(): Promise<UserProfile[]> {
    return this.db.run((transaction) =>
      UserProfile.findAll({ order: [['createdAt', 'ASC']], transaction }),
    );
  }

  findOne(id: string): Promise<UserProfile> {
    return this.db.run((transaction) => this.findOneIn(id, transaction));
  }

  private async findOneIn(
    id: string,
    transaction: Transaction,
  ): Promise<UserProfile> {
    const profile = await UserProfile.findByPk(id, { transaction });
    if (!profile) throw new NotFoundException(`User ${id} not found`);
    return profile;
  }

  async update(id: string, dto: UpdateUserDto): Promise<UserProfile> {
    const current = await this.findOne(id);
    if (dto.status !== undefined) {
      // A disabled UserProfile row alone doesn't stop the person from
      // logging in -- their Keycloak account has to be disabled too, since
      // that's what auth actually checks.
      await this.keycloakAdmin.setUserEnabled(
        current.keycloakSub,
        dto.status === 'active',
      );
    }
    return this.db.run(async (transaction) => {
      const profile = await this.findOneIn(id, transaction);
      if (dto.displayName !== undefined) profile.displayName = dto.displayName;
      if (dto.role !== undefined) profile.role = dto.role;
      if (dto.status !== undefined) profile.status = dto.status;
      await profile.save({ transaction });
      return profile;
    });
  }

  async remove(id: string): Promise<void> {
    const current = await this.findOne(id);
    await this.keycloakAdmin.setUserEnabled(current.keycloakSub, false);
    await this.db.run(async (transaction) => {
      const profile = await this.findOneIn(id, transaction);
      profile.status = 'disabled';
      await profile.save({ transaction });
    });
  }
}
